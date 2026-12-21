"""Mathematical data placement cost model and evaluator.

Objective function for placing dataset d onto storage node n (x_{d,n} in {0, 1}):

    Minimize  sum_d sum_n  c_{d,n} * x_{d,n}

where the linear unit placement cost c_{d,n} decomposes cleanly into four weighted terms:

    c_{d,n} = alpha * L_{d,n} + beta * T_{d,n} + gamma * S_{d,n} + delta * R_{d,n}

- L_{d,n}: Expected access-latency cost = access_frequency_d * (size_d / 50.0) * E_{u}[lat(u, n)] / 10.0
  where E_{u} is weighted by dataset d's normalized access_profile across consumer nodes u.
- T_{d,n}: Migration transfer cost from dataset d's closest current online replica:
  0 if n in current_nodes_d, else (size_d * 1024 GB * cost_per_gb(src, n)) / 100.0
- S_{d,n}: Storage & energy footprint cost = size_d * (storage_cost_per_tb_n + 15.0 * energy_per_tb_kwh_n) / 100.0
- R_{d,n}: Preferred-region locality penalty = 0 if region(n) == preferred_region(d), else 12.0 * (priority_d / 3.0)

Hard constraints:
1. Assignment: sum_n x_{d,n} == replication_factor_d  (for every dataset d)
2. Storage capacity: sum_d size_d * x_{d,n} <= storage_capacity_tb_n  (for every storage node n)
3. Availability: x_{d,n} == 0 if node n is offline or has zero storage capacity.

Because every term is exact and deterministic, all classical, quantum-inspired,
and quantum-simulator solvers optimize the EXACT SAME objective function.
"""

from __future__ import annotations

from dataclasses import dataclass
import numpy as np

from app.schemas.domain import (
    DatasetItem,
    NetworkNode,
    ObjectiveWeights,
    PlacementEvaluation,
    Scenario,
)
from app.services.network.topology import NetworkGraph

UNREACHABLE_PENALTY = 5000.0


@dataclass
class CostDecomposition:
    total: float
    access_latency: float
    transfer: float
    storage_energy: float
    locality_penalty: float
    avg_latency_ms: float
    transfer_tb: float


def compute_pair_cost(
    graph: NetworkGraph,
    dataset: DatasetItem,
    node: NetworkNode,
    weights: ObjectiveWeights,
) -> CostDecomposition:
    """Compute exact placement cost components for placing `dataset` on `node`."""
    if not node.online or node.storage_capacity_tb <= 0:
        return CostDecomposition(
            total=UNREACHABLE_PENALTY,
            access_latency=UNREACHABLE_PENALTY,
            transfer=0.0,
            storage_energy=0.0,
            locality_penalty=0.0,
            avg_latency_ms=1000.0,
            transfer_tb=0.0,
        )

    # 1. Expected access latency weighted by dataset demand profile
    if dataset.access_profile:
        valid_items = [(u, w) for u, w in dataset.access_profile.items() if u in graph.nodes and w > 0]
        total_w = sum(w for _, w in valid_items) or 1.0
        weighted_lat = 0.0
        for u, w in valid_items:
            pm = graph.shortest_path(u, node.id, metric="latency")
            weighted_lat += (w / total_w) * (pm.latency_ms if pm.reachable else 800.0)
    else:
        weighted_lat = 10.0

    # Scaled into comparable numerical order with transfer and storage costs
    access_latency = (dataset.access_frequency * max(0.4, dataset.size_tb / 50.0) * weighted_lat) / 15.0

    # 2. Data migration transfer cost from nearest current replica
    if node.id in dataset.current_nodes:
        transfer = 0.0
        transfer_tb = 0.0
    elif not dataset.current_nodes:
        transfer = 0.0
        transfer_tb = 0.0
    else:
        best_cost_per_gb = None
        for src in dataset.current_nodes:
            pm = graph.shortest_path(src, node.id, metric="cost")
            if pm.reachable:
                if best_cost_per_gb is None or pm.cost_per_gb < best_cost_per_gb:
                    best_cost_per_gb = pm.cost_per_gb
        if best_cost_per_gb is None:
            transfer = UNREACHABLE_PENALTY * 0.5
            transfer_tb = dataset.size_tb
        else:
            # size_tb * 1024 GB * $/GB, normalized by 50 so terms balance cleanly
            transfer = (dataset.size_tb * 1024.0 * best_cost_per_gb) / 50.0
            transfer_tb = dataset.size_tb

    # 3. Storage & energy operating cost (scaled consistently)
    storage_energy = (dataset.size_tb * (node.storage_cost_per_tb + 15.0 * node.energy_per_tb_kwh)) / 80.0

    # 4. Region locality preference penalty
    if dataset.preferred_region and node.region != dataset.preferred_region:
        locality_penalty = 12.0 * (dataset.priority / 3.0)
    else:
        locality_penalty = 0.0

    total = (
        weights.alpha_access_latency * access_latency
        + weights.beta_transfer_cost * transfer
        + weights.gamma_storage_cost * storage_energy
        + weights.delta_locality_bonus * locality_penalty
    )

    return CostDecomposition(
        total=float(total),
        access_latency=float(access_latency),
        transfer=float(transfer),
        storage_energy=float(storage_energy),
        locality_penalty=float(locality_penalty),
        avg_latency_ms=float(weighted_lat),
        transfer_tb=float(transfer_tb),
    )


def build_cost_matrix(
    scenario: Scenario,
    weights: ObjectiveWeights,
) -> tuple[list[DatasetItem], list[NetworkNode], np.ndarray]:
    """Return (datasets, storage_nodes, C) where C has shape (num_datasets, num_storage_nodes)."""
    graph = NetworkGraph(scenario)
    datasets = scenario.datasets
    storage_nodes = [n for n in scenario.nodes if n.storage_capacity_tb > 0]
    C = np.zeros((len(datasets), len(storage_nodes)), dtype=float)
    for d_idx, ds in enumerate(datasets):
        for n_idx, node in enumerate(storage_nodes):
            C[d_idx, n_idx] = compute_pair_cost(graph, ds, node, weights).total
    return datasets, storage_nodes, C


def initial_assignment_from_scenario(scenario: Scenario) -> dict[str, list[str]]:
    """Extract current dataset placement as baseline dictionary."""
    return {ds.id: list(ds.current_nodes) for ds in scenario.datasets}


def evaluate_placement(
    scenario: Scenario,
    assignment: dict[str, list[str]],
    weights: ObjectiveWeights,
) -> PlacementEvaluation:
    """Evaluate a complete placement assignment with full constraint verification."""
    graph = NetworkGraph(scenario)
    node_map = {n.id: n for n in scenario.nodes}
    storage_nodes = [n for n in scenario.nodes if n.storage_capacity_tb > 0]

    used_tb: dict[str, float] = {n.id: 0.0 for n in storage_nodes}
    violations: list[str] = []

    total_obj = 0.0
    total_access = 0.0
    total_transfer = 0.0
    total_storage = 0.0
    total_locality = 0.0
    total_transfer_tb = 0.0
    latencies: list[float] = []

    for ds in scenario.datasets:
        placed = list(dict.fromkeys(assignment.get(ds.id, [])))
        required = min(ds.replication_factor, max(1, len([n for n in storage_nodes if n.online])))

        if len(placed) != ds.replication_factor:
            violations.append(
                f"{ds.id}: expected {ds.replication_factor} replica(s), got {len(placed)}"
            )
        if not placed and required > 0:
            violations.append(f"{ds.id}: unassigned dataset")

        for nid in placed:
            node = node_map.get(nid)
            if node is None:
                violations.append(f"{ds.id}: unknown node {nid}")
                continue
            if not node.online:
                violations.append(f"{ds.id}: assigned to offline node {nid}")
            if node.storage_capacity_tb <= 0:
                violations.append(f"{ds.id}: assigned to compute-only node {nid}")
            else:
                used_tb[nid] = used_tb.get(nid, 0.0) + ds.size_tb

            comp = compute_pair_cost(graph, ds, node, weights)
            total_obj += comp.total
            total_access += weights.alpha_access_latency * comp.access_latency
            total_transfer += weights.beta_transfer_cost * comp.transfer
            total_storage += weights.gamma_storage_cost * comp.storage_energy
            total_locality += weights.delta_locality_bonus * comp.locality_penalty
            total_transfer_tb += comp.transfer_tb
            latencies.append(comp.avg_latency_ms)

    utilization_pct: dict[str, float] = {}
    for node in storage_nodes:
        cap = node.storage_capacity_tb
        used = used_tb.get(node.id, 0.0)
        util = (used / cap * 100.0) if cap > 0 else 0.0
        utilization_pct[node.id] = round(util, 2)
        if used > cap + 1e-6:
            violations.append(
                f"{node.id}: capacity exceeded ({used:.1f} TB / {cap:.1f} TB)"
            )

    mean_util = float(np.mean(list(utilization_pct.values()))) if utilization_pct else 0.0
    avg_lat = float(np.mean(latencies)) if latencies else 0.0

    return PlacementEvaluation(
        assignment={k: list(v) for k, v in assignment.items()},
        total_objective=round(total_obj, 4),
        access_latency_cost=round(total_access, 4),
        transfer_cost=round(total_transfer, 4),
        storage_energy_cost=round(total_storage, 4),
        locality_penalty=round(total_locality, 4),
        estimated_avg_latency_ms=round(avg_lat, 2),
        total_transfer_tb=round(total_transfer_tb, 2),
        capacity_utilization_pct=utilization_pct,
        mean_utilization_pct=round(mean_util, 2),
        feasible=len(violations) == 0,
        constraint_violations=violations,
        violation_count=len(violations),
    )
