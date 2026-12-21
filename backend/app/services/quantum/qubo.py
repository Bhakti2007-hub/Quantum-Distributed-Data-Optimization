"""Exact QUBO and Ising Hamiltonian formulation for distributed data placement.

Binary decision variables:
    x_{d,n} in {0, 1}   flattened as i = d * N + n

QUBO objective:
    E_QUBO(x) = offset + x^T Q x

Composed of:
1. Linear placement cost:
       sum_{d,n} c_{d,n} * x_{d,n}
2. Exact quadratic assignment penalty (one-hot / replication_factor r_d):
       lambda_assign * sum_d (sum_n x_{d,n} - r_d)^2
   Expanded:
       + lambda_assign * sum_d r_d^2                          (constant offset)
       + lambda_assign * (1 - 2*r_d) * x_{d,n}                (diagonal)
       + 2 * lambda_assign * x_{d,n} * x_{d,n'}   (n < n')    (off-diagonal)
3. Pure-quadratic pairwise capacity conflict penalty (zero slack qubits):
       For every node n and distinct dataset pair (d1, d2) with
       size(d1) + size(d2) > capacity(n):
           add lambda_cap * x_{d1,n} * x_{d2,n}
   Note: Offline nodes receive an additional large diagonal penalty.
   Three-or-more-dataset cumulative overflows that do not trigger a pair overflow
   are checked explicitly during candidate evaluation and disclosed transparently.

Ising conversion via x_i = (1 - z_i) / 2, z_i in {-1, +1}:
    E_Ising(z) = ising_offset + sum_i h_i z_i + sum_{i<j} J_{ij} z_i z_j
"""

from __future__ import annotations

from dataclasses import dataclass
import numpy as np

from app.core.config import settings
from app.schemas.domain import DatasetItem, NetworkNode, ObjectiveWeights, QuboModelResponse, QuboVariable, Scenario
from app.services.placement.objective import build_cost_matrix


@dataclass
class QuboInstance:
    datasets: list[DatasetItem]
    storage_nodes: list[NetworkNode]
    cost_matrix: np.ndarray
    Q: np.ndarray  # Upper-triangular QUBO matrix (N_var x N_var)
    constant_offset: float
    h: np.ndarray  # Ising linear biases
    J: np.ndarray  # Ising upper-triangular couplings
    ising_offset: float
    penalty_assignment: float
    penalty_capacity: float

    @property
    def num_vars(self) -> int:
        return self.Q.shape[0]

    def evaluate_qubo(self, x: np.ndarray) -> float:
        return float(self.constant_offset + x @ self.Q @ x)

    def decode_assignment(self, x: np.ndarray) -> dict[str, list[str]]:
        N = len(self.storage_nodes)
        result: dict[str, list[str]] = {}
        for d_idx, ds in enumerate(self.datasets):
            placed = []
            for n_idx, node in enumerate(self.storage_nodes):
                if int(round(x[d_idx * N + n_idx])) == 1:
                    placed.append(node.id)
            result[ds.id] = placed
        return result


def build_qubo(
    scenario: Scenario,
    weights: ObjectiveWeights,
    penalty_assignment: float = 180.0,
    penalty_capacity: float = 220.0,
) -> QuboInstance:
    """Build upper-triangular QUBO matrix and equivalent Ising Hamiltonian."""
    datasets, storage_nodes, C = build_cost_matrix(scenario, weights)
    D = len(datasets)
    N = len(storage_nodes)
    n_var = D * N

    Q = np.zeros((n_var, n_var), dtype=float)
    offset = 0.0

    # 1. Linear cost terms (diagonal)
    for d in range(D):
        for n in range(N):
            idx = d * N + n
            Q[idx, idx] += C[d, n]
            if not storage_nodes[n].online:
                Q[idx, idx] += penalty_assignment * 4.0

    # 2. Assignment constraint: lambda_assign * (sum_n x_{d,n} - r_d)^2
    for d in range(D):
        r_d = float(datasets[d].replication_factor)
        offset += penalty_assignment * (r_d ** 2)
        for n in range(N):
            i = d * N + n
            Q[i, i] += penalty_assignment * (1.0 - 2.0 * r_d)
            for n2 in range(n + 1, N):
                j = d * N + n2
                Q[i, j] += 2.0 * penalty_assignment

    # 3. Pairwise capacity conflict penalty (zero extra slack qubits)
    for n in range(N):
        cap = storage_nodes[n].storage_capacity_tb
        for d1 in range(D):
            for d2 in range(d1 + 1, D):
                if datasets[d1].size_tb + datasets[d2].size_tb > cap + 1e-6:
                    i = d1 * N + n
                    j = d2 * N + n
                    if i > j:
                        i, j = j, i
                    Q[i, j] += penalty_capacity

    # Exact QUBO -> Ising mapping using x_i = (1 - z_i) / 2
    h = np.zeros(n_var, dtype=float)
    J = np.zeros((n_var, n_var), dtype=float)
    ising_offset = offset

    for i in range(n_var):
        q_ii = Q[i, i]
        ising_offset += 0.5 * q_ii
        h[i] += -0.5 * q_ii

    for i in range(n_var):
        for j in range(i + 1, n_var):
            q_ij = Q[i, j]
            if abs(q_ij) > 1e-12:
                ising_offset += 0.25 * q_ij
                h[i] += -0.25 * q_ij
                h[j] += -0.25 * q_ij
                J[i, j] += 0.25 * q_ij

    return QuboInstance(
        datasets=datasets,
        storage_nodes=storage_nodes,
        cost_matrix=C,
        Q=Q,
        constant_offset=float(offset),
        h=h,
        J=J,
        ising_offset=float(ising_offset),
        penalty_assignment=penalty_assignment,
        penalty_capacity=penalty_capacity,
    )


def qubo_to_schema(inst: QuboInstance) -> QuboModelResponse:
    N = len(inst.storage_nodes)
    variables = [
        QuboVariable(
            index=d * N + n,
            label=f"x[{ds.id},{node.id}]",
            dataset_id=ds.id,
            node_id=node.id,
            linear_bias=round(float(inst.Q[d * N + n, d * N + n]), 4),
        )
        for d, ds in enumerate(inst.datasets)
        for n, node in enumerate(inst.storage_nodes)
    ]
    return QuboModelResponse(
        num_variables=inst.num_vars,
        dataset_ids=[ds.id for ds in inst.datasets],
        storage_node_ids=[n.id for n in inst.storage_nodes],
        variables=variables,
        qubo_matrix=[[round(float(v), 3) for v in row] for row in inst.Q],
        ising_h=[round(float(v), 4) for v in inst.h],
        ising_j=[[round(float(v), 4) for v in row] for row in inst.J],
        ising_offset=round(inst.ising_offset, 4),
        constant_offset=round(inst.constant_offset, 4),
        penalty_assignment=inst.penalty_assignment,
        penalty_capacity=inst.penalty_capacity,
        qaoa_feasible_locally=inst.num_vars <= settings.max_qaoa_qubits,
        qaoa_limit_qubits=settings.max_qaoa_qubits,
        capacity_handling_note=(
            "Assignment constraints use exact quadratic penalties (sum_n x_{d,n} - r_d)^2. "
            "Capacity conflicts use pure-quadratic pairwise exclusion penalties whenever "
            "size(d1) + size(d2) > capacity(n) to avoid binary slack-qubit blowup. "
            "Exact cumulative multi-dataset capacity is verified on every returned candidate."
        ),
        mathematical_formulation=(
            "H(x) = sum_{d,n} c_{d,n} x_{d,n} + λ_assign sum_d (sum_n x_{d,n} - r_d)^2 "
            "+ λ_cap sum_{n, d1<d2: s_{d1}+s_{d2}>C_n} x_{d1,n} x_{d2,n}"
        ),
    )
