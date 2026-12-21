"""Classical optimization baselines for scientific data placement.

Implemented algorithms (all classical):
1. Greedy placement heuristic (deterministic capacity-aware constructive pass).
2. Exact Integer Linear Programming (scipy.optimize.milp / HiGHS backend).
3. Simulated Annealing (Metropolis-Hastings with relocation and swap moves).
"""

from __future__ import annotations

import math
import time
import numpy as np
from scipy.optimize import Bounds, LinearConstraint, milp
from scipy.sparse import csc_matrix

from app.schemas.domain import ConvergencePoint, ObjectiveWeights, Scenario
from app.services.placement.objective import build_cost_matrix, evaluate_placement


def solve_greedy(
    scenario: Scenario,
    weights: ObjectiveWeights,
) -> tuple[dict[str, list[str]], list[ConvergencePoint], float, dict]:
    """Deterministic greedy placement prioritizing highest access_frequency * size_tb."""
    t0 = time.perf_counter()
    datasets, storage_nodes, C = build_cost_matrix(scenario, weights)

    remaining_cap = {n.id: n.storage_capacity_tb for n in storage_nodes}
    assignment: dict[str, list[str]] = {ds.id: [] for ds in datasets}

    # Process highest-impact datasets first
    order = sorted(
        range(len(datasets)),
        key=lambda i: datasets[i].access_frequency * datasets[i].size_tb,
        reverse=True,
    )

    convergence: list[ConvergencePoint] = []
    running_cost = 0.0
    for step, d_idx in enumerate(order, start=1):
        ds = datasets[d_idx]
        candidates = [
            (C[d_idx, n_idx], n_idx, storage_nodes[n_idx])
            for n_idx in range(len(storage_nodes))
            if storage_nodes[n_idx].online
        ]
        candidates.sort(key=lambda item: item[0])

        chosen: list[str] = []
        # First pass: strictly satisfy remaining capacity
        for cost, _, node in candidates:
            if len(chosen) >= ds.replication_factor:
                break
            if remaining_cap[node.id] + 1e-6 >= ds.size_tb:
                chosen.append(node.id)
                remaining_cap[node.id] -= ds.size_tb
                running_cost += cost

        # Fallback only if insufficient capacity exists across all online nodes
        if len(chosen) < ds.replication_factor:
            for cost, _, node in candidates:
                if len(chosen) >= ds.replication_factor:
                    break
                if node.id not in chosen:
                    chosen.append(node.id)
                    remaining_cap[node.id] -= ds.size_tb
                    running_cost += cost

        assignment[ds.id] = chosen
        convergence.append(
            ConvergencePoint(step=step, energy=round(running_cost, 4), best_energy=round(running_cost, 4))
        )

    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    return assignment, convergence, round(elapsed_ms, 3), {"algorithm": "greedy_weighted_first"}


def solve_milp(
    scenario: Scenario,
    weights: ObjectiveWeights,
) -> tuple[dict[str, list[str]], list[ConvergencePoint], float, dict]:
    """Exact Integer Linear Program using scipy.optimize.milp (HiGHS solver).

    Variables: x_{d,n} in {0, 1} flattened as idx = d * N + n.
    Objective: min sum_{d,n} c_{d,n} x_{d,n}
    Constraints:
      sum_n x_{d,n} == r_d                 for each dataset d
      sum_d s_d x_{d,n} <= cap_n           for each storage node n
      x_{d,n} == 0                         if node n is offline
    """
    t0 = time.perf_counter()
    datasets, storage_nodes, C = build_cost_matrix(scenario, weights)
    D = len(datasets)
    N = len(storage_nodes)
    num_vars = D * N

    if num_vars == 0:
        return {ds.id: [] for ds in datasets}, [], 0.0, {"status": "empty"}

    c_vec = C.reshape(num_vars)
    integrality = np.ones(num_vars, dtype=int)
    lb = np.zeros(num_vars, dtype=float)
    ub = np.ones(num_vars, dtype=float)
    for d in range(D):
        for n in range(N):
            if not storage_nodes[n].online:
                ub[d * N + n] = 0.0

    rows: list[int] = []
    cols: list[int] = []
    vals: list[float] = []
    con_lb: list[float] = []
    con_ub: list[float] = []

    # 1. Exact replication assignment constraints
    r_idx = 0
    for d in range(D):
        for n in range(N):
            rows.append(r_idx)
            cols.append(d * N + n)
            vals.append(1.0)
        con_lb.append(float(datasets[d].replication_factor))
        con_ub.append(float(datasets[d].replication_factor))
        r_idx += 1

    # 2. Storage capacity constraints
    for n in range(N):
        for d in range(D):
            rows.append(r_idx)
            cols.append(d * N + n)
            vals.append(float(datasets[d].size_tb))
        con_lb.append(0.0)
        con_ub.append(float(storage_nodes[n].storage_capacity_tb))
        r_idx += 1

    A = csc_matrix((vals, (rows, cols)), shape=(r_idx, num_vars))
    constraint = LinearConstraint(A, con_lb, con_ub)
    res = milp(c=c_vec, integrality=integrality, bounds=Bounds(lb, ub), constraints=constraint)

    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    assignment: dict[str, list[str]] = {ds.id: [] for ds in datasets}
    convergence: list[ConvergencePoint] = []
    meta = {
        "solver": "scipy.optimize.milp (HiGHS)",
        "status_code": int(res.status),
        "status_message": str(res.message),
        "proven_optimal": bool(res.success and res.status == 0),
    }

    if res.x is not None:
        sol = np.rint(res.x).astype(int)
        for d in range(D):
            for n in range(N):
                if sol[d * N + n] == 1:
                    assignment[datasets[d].id].append(storage_nodes[n].id)
        obj_val = float(res.fun) if res.fun is not None else 0.0
        convergence.append(ConvergencePoint(step=1, energy=round(obj_val, 4), best_energy=round(obj_val, 4)))
        if hasattr(res, "mip_gap") and res.mip_gap is not None:
            meta["mip_gap"] = float(res.mip_gap)
    else:
        # Infeasible instance: fallback empty with clear metadata
        meta["infeasible_instance"] = True

    return assignment, convergence, round(elapsed_ms, 3), meta


def solve_simulated_annealing(
    scenario: Scenario,
    weights: ObjectiveWeights,
    seed: int = 42,
    iterations: int = 1200,
    initial_temp: float = 40.0,
    cooling_rate: float = 0.992,
    penalty_capacity: float = 220.0,
) -> tuple[dict[str, list[str]], list[ConvergencePoint], float, dict]:
    """Classical Metropolis-Hastings Simulated Annealing over valid-cardinality placements."""
    t0 = time.perf_counter()
    rng = np.random.default_rng(seed)
    datasets, storage_nodes, C = build_cost_matrix(scenario, weights)
    D = len(datasets)
    N = len(storage_nodes)
    online_indices = [i for i, n in enumerate(storage_nodes) if n.online]

    if D == 0 or not online_indices:
        return {ds.id: [] for ds in datasets}, [], 0.0, {"error": "No online storage nodes"}

    # Initialize state randomly among online nodes matching replication_factor
    state: list[list[int]] = []
    for d in range(D):
        k = min(datasets[d].replication_factor, len(online_indices))
        chosen = list(rng.choice(online_indices, size=k, replace=False))
        state.append([int(x) for x in chosen])

    sizes = np.array([ds.size_tb for ds in datasets], dtype=float)
    caps = np.array([n.storage_capacity_tb for n in storage_nodes], dtype=float)

    def energy(st: list[list[int]]) -> float:
        used = np.zeros(N, dtype=float)
        cost = 0.0
        for d_idx, nodes_sel in enumerate(st):
            for n_idx in nodes_sel:
                cost += C[d_idx, n_idx]
                used[n_idx] += sizes[d_idx]
        overflow = np.maximum(0.0, used - caps)
        return float(cost + penalty_capacity * np.sum((overflow / np.maximum(caps, 1.0)) * 4.0 + (overflow > 1e-6) * 0.5))

    cur_e = energy(state)
    best_e = cur_e
    best_state = [list(x) for x in state]
    temp = initial_temp
    accepted = 0

    record_stride = max(1, iterations // 60)
    convergence: list[ConvergencePoint] = [
        ConvergencePoint(step=0, energy=round(cur_e, 4), best_energy=round(best_e, 4), temperature=round(temp, 4))
    ]

    for step in range(1, iterations + 1):
        candidate = [list(x) for x in state]
        if D >= 2 and rng.random() < 0.35:
            # Pairwise swap move
            d1, d2 = rng.choice(D, size=2, replace=False)
            i1 = int(rng.integers(0, len(candidate[d1])))
            i2 = int(rng.integers(0, len(candidate[d2])))
            n1, n2 = candidate[d1][i1], candidate[d2][i2]
            if n2 not in candidate[d1] and n1 not in candidate[d2]:
                candidate[d1][i1], candidate[d2][i2] = n2, n1
            else:
                continue
        else:
            # Single-replica relocation move
            d_idx = int(rng.integers(0, D))
            slot = int(rng.integers(0, len(candidate[d_idx])))
            pool = [n for n in online_indices if n not in candidate[d_idx]]
            if not pool:
                continue
            candidate[d_idx][slot] = int(rng.choice(pool))

        cand_e = energy(candidate)
        delta = cand_e - cur_e
        if delta <= 0 or rng.random() < math.exp(-delta / max(temp, 1e-6)):
            state = candidate
            cur_e = cand_e
            accepted += 1
            if cur_e < best_e:
                best_e = cur_e
                best_state = [list(x) for x in state]

        temp = max(0.05, temp * cooling_rate)
        if step % record_stride == 0 or step == iterations:
            convergence.append(
                ConvergencePoint(
                    step=step,
                    energy=round(cur_e, 4),
                    best_energy=round(best_e, 4),
                    temperature=round(temp, 4),
                )
            )

    assignment = {datasets[d].id: [storage_nodes[n].id for n in best_state[d]] for d in range(D)}
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    ev = evaluate_placement(scenario, assignment, weights)
    meta = {
        "iterations": iterations,
        "initial_temp": initial_temp,
        "cooling_rate": cooling_rate,
        "acceptance_rate": round(accepted / max(iterations, 1), 4),
        "best_penalized_energy": round(best_e, 4),
        "feasible": ev.feasible,
    }
    return assignment, convergence, round(elapsed_ms, 3), meta
