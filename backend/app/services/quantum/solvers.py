"""Quantum-inspired (SQA/PIMC) and genuine Qiskit Statevector QAOA solvers.

HONEST EXECUTION CLASSIFICATION:
- `solve_sqa`: Quantum-inspired classical algorithm (Path-Integral Monte Carlo
  Simulated Quantum Annealing over M Trotter slices on the Ising Hamiltonian).
  Executes on standard CPU. NOT quantum hardware.
- `solve_qaoa`: Genuine Qiskit QuantumCircuit (H, RZ, RZZ, RX) executed on
  Qiskit's exact noiseless local Statevector simulator. Limited to <= 12 qubits
  due to exponential O(2^N) classical simulation memory. NOT physical quantum hardware.
"""

from __future__ import annotations

import math
import time
import numpy as np
from scipy.optimize import minimize

from app.core.config import settings
from app.schemas.domain import (
    CandidateSolution,
    ConvergencePoint,
    ObjectiveWeights,
    Scenario,
)
from app.services.placement.objective import evaluate_placement
from app.services.quantum.qubo import QuboInstance, build_qubo


def _ising_energy_vec(spins: np.ndarray, h: np.ndarray, J: np.ndarray, offset: float) -> float:
    return float(offset + np.dot(h, spins) + spins @ J @ spins)


def _spins_to_bits(spins: np.ndarray) -> np.ndarray:
    # z in {-1, +1} -> x = (1 - z) / 2 in {0, 1}
    return ((1.0 - spins) * 0.5).astype(int)


def solve_sqa(
    scenario: Scenario,
    weights: ObjectiveWeights,
    seed: int = 42,
    penalty_assignment: float = 180.0,
    penalty_capacity: float = 220.0,
    trotter_slices: int = 8,
    sweeps: int = 180,
    beta: float = 1.8,
    gamma_start: float = 2.8,
    gamma_end: float = 0.05,
) -> tuple[QuboInstance, CandidateSolution, list[CandidateSolution], list[ConvergencePoint], float]:
    """Quantum-inspired Path-Integral Monte Carlo Simulated Quantum Annealing (SQA)."""
    t0 = time.perf_counter()
    qubo = build_qubo(scenario, weights, penalty_assignment, penalty_capacity)
    rng = np.random.default_rng(seed)

    N = qubo.num_vars
    M = max(2, trotter_slices)
    if N == 0:
        empty = CandidateSolution(bitstring="", assignment={}, qubo_energy=0.0, objective_value=0.0, feasible=True)
        return qubo, empty, [empty], [], 0.0

    # Normalize Hamiltonian energy scale so transverse field schedule stays numerically effective
    scale = float(max(np.max(np.abs(qubo.h)), np.max(np.abs(qubo.J)), 1.0))
    h_s = qubo.h / scale
    J_s = qubo.J / scale
    J_sym = J_s + J_s.T  # symmetric coupling matrix for exact local field delta-E

    # Trotter slices initialized randomly with spins in {-1, +1}
    slices = rng.choice([-1.0, 1.0], size=(M, N))

    best_qubo_e = float("inf")
    best_bits = None
    observed_counts: dict[str, int] = {}

    record_stride = max(1, sweeps // 50)
    convergence: list[ConvergencePoint] = []

    for sweep in range(1, sweeps + 1):
        frac = (sweep - 1) / max(sweeps - 1, 1)
        gamma = gamma_start * (1.0 - frac) + gamma_end * frac
        # Exact Suzuki-Trotter inter-slice ferromagnetic coupling
        tanh_arg = min(max(beta * gamma / M, 1e-4), 10.0)
        j_perp = -0.5 / beta * math.log(math.tanh(tanh_arg))

        # 1. Single-spin Metropolis flips across all Trotter replicas
        order_sites = rng.permutation(N)
        for m in range(M):
            m_prev = (m - 1) % M
            m_next = (m + 1) % M
            s_m = slices[m]
            for i in order_sites:
                si = s_m[i]
                # Classical Ising energy change in slice m (scaled by 1/M)
                local_field = h_s[i] + float(np.dot(J_sym[i], s_m))
                dE_classical = (-2.0 * si * local_field) / M
                # Quantum kinetic coupling across adjacent Trotter slices
                dE_quantum = 2.0 * j_perp * si * (slices[m_prev, i] + slices[m_next, i])
                dE = dE_classical + dE_quantum
                if dE <= 0.0 or rng.random() < math.exp(-beta * dE):
                    s_m[i] = -si

        # 2. Global worldline (cluster) flip to tunnel between degenerate minima
        cluster_site = int(rng.integers(0, N))
        dE_cluster = 0.0
        for m in range(M):
            s_m = slices[m]
            local_field = h_s[cluster_site] + float(np.dot(J_sym[cluster_site], s_m))
            dE_cluster += (-2.0 * s_m[cluster_site] * local_field) / M
        if dE_cluster <= 0.0 or rng.random() < math.exp(-beta * dE_cluster):
            slices[:, cluster_site] *= -1.0

        # Track lowest-energy Trotter slice
        sweep_best_e = float("inf")
        sweep_best_bits = None
        for m in range(M):
            bits = _spins_to_bits(slices[m])
            qe = qubo.evaluate_qubo(bits)
            if qe < sweep_best_e:
                sweep_best_e = qe
                sweep_best_bits = bits
            if sweep > sweeps // 3:
                bs = "".join(str(int(b)) for b in bits)
                observed_counts[bs] = observed_counts.get(bs, 0) + 1

        if sweep_best_e < best_qubo_e and sweep_best_bits is not None:
            best_qubo_e = sweep_best_e
            best_bits = sweep_best_bits.copy()

        if sweep % record_stride == 0 or sweep == sweeps or sweep == 1:
            convergence.append(
                ConvergencePoint(
                    step=sweep,
                    energy=round(sweep_best_e, 3),
                    best_energy=round(best_qubo_e, 3),
                    transverse_field=round(gamma, 4),
                )
            )

    # Ensure best_bits is recorded in candidate map
    assert best_bits is not None
    best_bs = "".join(str(int(b)) for b in best_bits)
    observed_counts.setdefault(best_bs, 1)

    # Rank unique candidates by QUBO energy
    unique_candidates: list[CandidateSolution] = []
    # Keep top 80 most frequent + best to avoid scoring thousands unnecessarily
    top_keys = sorted(observed_counts.items(), key=lambda kv: kv[1], reverse=True)[:80]
    keys_set = {k for k, _ in top_keys}
    if best_bs not in keys_set:
        top_keys.append((best_bs, observed_counts[best_bs]))

    for bs, count in top_keys:
        x_vec = np.array([int(ch) for ch in bs], dtype=float)
        assign = qubo.decode_assignment(x_vec)
        ev = evaluate_placement(scenario, assign, weights)
        unique_candidates.append(
            CandidateSolution(
                bitstring=bs,
                assignment=assign,
                qubo_energy=round(qubo.evaluate_qubo(x_vec), 4),
                objective_value=ev.total_objective,
                feasible=ev.feasible,
                occurrences=count,
            )
        )

    # Sort primarily by feasibility then true objective value (then QUBO energy)
    unique_candidates.sort(key=lambda c: (0 if c.feasible else 1, c.qubo_energy))
    best_cand = unique_candidates[0]
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    return qubo, best_cand, unique_candidates[:10], convergence, round(elapsed_ms, 3)


def solve_qaoa(
    scenario: Scenario,
    weights: ObjectiveWeights,
    seed: int = 42,
    penalty_assignment: float = 180.0,
    penalty_capacity: float = 220.0,
    layers: int = 1,
    maxiter: int = 45,
) -> tuple[QuboInstance, CandidateSolution, list[CandidateSolution], list[ConvergencePoint], dict, float]:
    """Genuine Qiskit Statevector QAOA simulator execution.

    Constructs an actual parameterized Qiskit `QuantumCircuit` with:
      - Hadamard uniform superposition |+>^N
      - Cost unitary layers exp(-i * gamma_k * H_C) via RZ and RZZ gates
      - Mixer unitary layers exp(-i * beta_k * H_M) via RX(2*beta_k) gates
    Optimizes variational parameters (gamma, beta) with COBYLA using exact
    noiseless Statevector expectation values.
    """
    from qiskit import QuantumCircuit
    from qiskit.quantum_info import Statevector

    t0 = time.perf_counter()
    qubo = build_qubo(scenario, weights, penalty_assignment, penalty_capacity)
    N = qubo.num_vars

    if N > settings.max_qaoa_qubits:
        raise ValueError(
            f"QAOA Statevector simulator limit exceeded: problem requires {N} qubits, "
            f"maximum allowed locally is {settings.max_qaoa_qubits} qubits (2^{N} amplitudes)."
        )

    # Normalize Ising coefficients so typical QAOA angles gamma in [0, pi] act cleanly
    scale = float(max(np.max(np.abs(qubo.h)), np.max(np.abs(qubo.J)), 1.0))
    h_s = qubo.h / scale
    J_s = qubo.J / scale

    # Precompute exact diagonal energy vector E(z) in Qiskit's little-endian basis index ordering
    # For basis index k, qubit i has bit b_i = (k >> i) & 1, spin z_i = 1 - 2 * b_i.
    dim = 1 << N
    basis_indices = np.arange(dim, dtype=np.int64)
    # Build (N, dim) matrix of x_i bits in little-endian order
    bits_matrix = np.array([(basis_indices >> i) & 1 for i in range(N)], dtype=float)
    # Exact QUBO energy for every computational basis state
    qubo_energies = qubo.constant_offset + np.einsum("ij,ik,jk->k", qubo.Q, bits_matrix, bits_matrix)
    scaled_energies = (qubo_energies - qubo.constant_offset) / scale

    def build_circuit(gammas: np.ndarray, betas: np.ndarray) -> QuantumCircuit:
        qc = QuantumCircuit(N, name=f"QAOA_p{layers}")
        qc.h(range(N))
        for p in range(layers):
            g = float(gammas[p])
            b = float(betas[p])
            for i in range(N):
                if abs(h_s[i]) > 1e-9:
                    qc.rz(2.0 * g * float(h_s[i]), i)
            for i in range(N):
                for j in range(i + 1, N):
                    if abs(J_s[i, j]) > 1e-9:
                        qc.rzz(2.0 * g * float(J_s[i, j]), i, j)
            for i in range(N):
                qc.rx(2.0 * b, i)
        return qc

    convergence: list[ConvergencePoint] = []
    best_exp = float("inf")
    eval_counter = {"n": 0}

    def expectation_fn(params: np.ndarray) -> float:
        nonlocal best_exp
        gammas = params[:layers]
        betas = params[layers:]
        qc = build_circuit(gammas, betas)
        sv = Statevector.from_instruction(qc)
        probs = np.abs(sv.data) ** 2
        exp_val = float(np.dot(probs, qubo_energies))
        eval_counter["n"] += 1
        if exp_val < best_exp:
            best_exp = exp_val
        convergence.append(
            ConvergencePoint(
                step=eval_counter["n"],
                energy=round(exp_val, 3),
                best_energy=round(best_exp, 3),
            )
        )
        return float(np.dot(probs, scaled_energies))

    rng = np.random.default_rng(seed)
    init_params = np.concatenate([
        rng.uniform(0.15, 0.75, size=layers),
        rng.uniform(0.20, 0.65, size=layers),
    ])

    opt_res = minimize(
        expectation_fn,
        init_params,
        method="COBYLA",
        options={"maxiter": maxiter, "rhobeg": 0.35},
    )

    opt_gammas = opt_res.x[:layers]
    opt_betas = opt_res.x[layers:]
    final_qc = build_circuit(opt_gammas, opt_betas)
    final_sv = Statevector.from_instruction(final_qc)
    probs = np.abs(final_sv.data) ** 2

    # Inspect highest-probability basis states AND check if any top state is feasible
    top_indices = np.argsort(probs)[::-1][:40]
    candidates: list[CandidateSolution] = []
    for k in top_indices:
        # Map little-endian qubit i -> index i in x vector
        x_vec = np.array([(int(k) >> i) & 1 for i in range(N)], dtype=float)
        bs = "".join(str(int(b)) for b in x_vec)
        assign = qubo.decode_assignment(x_vec)
        ev = evaluate_placement(scenario, assign, weights)
        candidates.append(
            CandidateSolution(
                bitstring=bs,
                assignment=assign,
                qubo_energy=round(float(qubo_energies[k]), 4),
                objective_value=ev.total_objective,
                feasible=ev.feasible,
                probability=round(float(probs[k]), 6),
            )
        )

    # Also compute exact ground-state probability of QUBO minimum for diagnostic honesty
    min_energy = float(np.min(qubo_energies))
    ground_mask = np.abs(qubo_energies - min_energy) < 1e-4
    ground_prob = float(np.sum(probs[ground_mask]))

    # Select best among sampled high-probability states (feasible first, then lowest QUBO energy)
    ranked = sorted(candidates, key=lambda c: (0 if c.feasible else 1, c.qubo_energy, -(c.probability or 0.0)))
    best_cand = ranked[0]

    # Collect compact circuit gate summary & ASCII preview
    ops_count = {str(k): int(v) for k, v in final_qc.count_ops().items()}
    gate_layers = []
    gate_layers.append({"stage": "H^⊗N", "gates": ["H"] * N, "qubits": N})
    for p in range(layers):
        gate_layers.append({
            "stage": f"Cost U_C(γ_{p+1}={opt_gammas[p]:.3f})",
            "gates": [f"RZ×{sum(1 for x in h_s if abs(x) > 1e-9)}", f"RZZ×{int(np.sum(np.abs(J_s) > 1e-9))}"],
            "qubits": N,
        })
        gate_layers.append({
            "stage": f"Mixer U_M(β_{p+1}={opt_betas[p]:.3f})",
            "gates": [f"RX×{N}"],
            "qubits": N,
        })

    circuit_summary = {
        "backend": "qiskit.quantum_info.Statevector (noiseless exact simulator)",
        "num_qubits": N,
        "layers_p": layers,
        "circuit_depth": int(final_qc.depth()),
        "total_gates": int(sum(ops_count.values())),
        "gate_counts": ops_count,
        "optimal_gammas": [round(float(g), 4) for g in opt_gammas],
        "optimal_betas": [round(float(b), 4) for b in opt_betas],
        "optimizer_evaluations": int(eval_counter["n"]),
        "ground_state_probability": round(ground_prob, 6),
        "uniform_random_probability": round(1.0 / dim, 6),
        "amplification_factor": round(ground_prob / (1.0 / dim), 2),
        "expected_qubo_energy": round(float(np.dot(probs, qubo_energies)), 4),
        "exact_qubo_ground_energy": round(min_energy, 4),
        "gate_layers": gate_layers,
        "ascii_diagram": str(final_qc.draw(output="text", fold=100))[:2400],
    }

    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    return qubo, best_cand, candidates[:10], convergence, circuit_summary, round(elapsed_ms, 3)
