"""Pydantic schemas defining the domain contracts for QGridOpt."""

from __future__ import annotations

from typing import Any, Literal
from pydantic import BaseModel, Field


NodeRole = Literal["datacenter", "storage", "compute", "hybrid"]
AccessPattern = Literal["hot", "warm", "cold"]
SolverCategory = Literal["classical", "quantum_inspired", "quantum_simulator", "comparison"]


class Vec3(BaseModel):
    x: float
    y: float
    z: float


class NetworkNode(BaseModel):
    id: str
    name: str
    region: str
    tier: str = "T1"
    role: NodeRole
    storage_capacity_tb: float = Field(ge=0)
    storage_used_tb: float = Field(ge=0, default=0.0)
    compute_cores: int = Field(ge=0, default=0)
    memory_gb: float = Field(ge=0, default=0.0)
    online: bool = True
    energy_per_tb_kwh: float = Field(ge=0, default=0.4)
    storage_cost_per_tb: float = Field(ge=0, default=12.0)
    position: Vec3


class NetworkLink(BaseModel):
    id: str
    source: str
    target: str
    bandwidth_gbps: float = Field(gt=0)
    latency_ms: float = Field(ge=0)
    cost_per_gb: float = Field(ge=0, default=0.02)
    utilization_pct: float = Field(ge=0, le=100, default=15.0)
    active: bool = True


class DatasetItem(BaseModel):
    id: str
    name: str
    domain: str = "Astrophysics"
    size_tb: float = Field(gt=0)
    access_frequency: float = Field(gt=0, description="Relative daily access rate (requests/hr)")
    replication_factor: int = Field(ge=1, le=3, default=1)
    preferred_region: str | None = None
    current_nodes: list[str] = Field(default_factory=list)
    priority: int = Field(ge=1, le=5, default=3)
    access_pattern: AccessPattern = "warm"
    # Demand weights keyed by compute/consumer node id (sums normalized when scoring).
    access_profile: dict[str, float] = Field(default_factory=dict)


class ScientificJob(BaseModel):
    id: str
    name: str
    dataset_ids: list[str]
    compute_cores: int = Field(gt=0)
    memory_gb: float = Field(gt=0)
    priority: int = Field(ge=1, le=5, default=3)
    estimated_runtime_min: float = Field(gt=0)
    target_region: str | None = None
    arrival_time_min: float = Field(ge=0, default=0.0)
    deadline_min: float | None = None


class Scenario(BaseModel):
    id: str
    name: str
    description: str
    synthetic_notice: str = (
        "Synthetic academic benchmark scenario generated for local optimization research. "
        "Not derived from CERN production telemetry or any external grid facility."
    )
    nodes: list[NetworkNode]
    links: list[NetworkLink]
    datasets: list[DatasetItem]
    jobs: list[ScientificJob]


class ObjectiveWeights(BaseModel):
    alpha_access_latency: float = Field(ge=0, default=1.0, description="Weight on access latency term")
    beta_transfer_cost: float = Field(ge=0, default=1.2, description="Weight on migration/transfer cost term")
    gamma_storage_cost: float = Field(ge=0, default=0.4, description="Weight on storage & energy cost term")
    delta_locality_bonus: float = Field(ge=0, default=0.8, description="Weight on preferred-region locality penalty")


class PlacementEvaluation(BaseModel):
    assignment: dict[str, list[str]]
    total_objective: float
    access_latency_cost: float
    transfer_cost: float
    storage_energy_cost: float
    locality_penalty: float
    estimated_avg_latency_ms: float
    total_transfer_tb: float
    capacity_utilization_pct: dict[str, float]
    mean_utilization_pct: float
    feasible: bool
    constraint_violations: list[str]
    violation_count: int


class TransferLeg(BaseModel):
    dataset_id: str
    dataset_name: str
    source_node: str
    target_node: str
    path: list[str]
    size_tb: float
    estimated_duration_sec: float
    transfer_cost: float
    hop_count: int
    bottleneck_bandwidth_gbps: float
    path_latency_ms: float
    locality_gain_ms: float


class MovementAnalysisResponse(BaseModel):
    transfers: list[TransferLeg]
    total_transfer_tb: float
    total_transfer_cost: float
    total_estimated_duration_sec: float
    mean_hop_count: float
    link_load_gbps: dict[str, float]
    congested_links: list[str]
    unreachable_transfers: list[str]


class ConvergencePoint(BaseModel):
    step: int
    energy: float
    best_energy: float
    temperature: float | None = None
    transverse_field: float | None = None


class OptimizationRequest(BaseModel):
    scenario_id: str | None = None
    scenario: Scenario | None = None
    weights: ObjectiveWeights = Field(default_factory=ObjectiveWeights)
    method: Literal["greedy", "simulated_annealing", "milp", "sqa", "qaoa"] = "greedy"
    seed: int = 42
    # Classical SA parameters
    sa_iterations: int = Field(ge=50, le=10000, default=1200)
    sa_initial_temp: float = Field(gt=0, default=40.0)
    sa_cooling_rate: float = Field(gt=0.5, lt=1.0, default=0.992)
    # QUBO penalties
    penalty_assignment: float = Field(gt=0, default=180.0)
    penalty_capacity: float = Field(gt=0, default=220.0)
    # SQA parameters
    sqa_trotter_slices: int = Field(ge=2, le=16, default=8)
    sqa_sweeps: int = Field(ge=20, le=1000, default=180)
    sqa_beta: float = Field(gt=0, default=1.8)
    sqa_gamma_start: float = Field(gt=0, default=2.8)
    sqa_gamma_end: float = Field(gt=0, default=0.05)
    # QAOA parameters
    qaoa_layers: int = Field(ge=1, le=3, default=2)
    qaoa_maxiter: int = Field(ge=10, le=150, default=60)
    # Optional custom placement override (for evaluation / movement)
    baseline_assignment: dict[str, list[str]] | None = None
    save_experiment: bool = False
    experiment_name: str | None = None


class OptimizationResult(BaseModel):
    experiment_id: str | None = None
    reproducibility_hash: str
    method: str
    method_label: str
    category: SolverCategory
    execution_mode: str
    seed: int
    execution_time_ms: float
    initial_evaluation: PlacementEvaluation
    optimized_evaluation: PlacementEvaluation
    improvement_pct: float
    convergence: list[ConvergencePoint] = Field(default_factory=list)
    movement: MovementAnalysisResponse
    limitations: str
    metadata: dict[str, Any] = Field(default_factory=dict)


class QuboBuildRequest(BaseModel):
    scenario_id: str | None = None
    scenario: Scenario | None = None
    weights: ObjectiveWeights = Field(default_factory=ObjectiveWeights)
    penalty_assignment: float = Field(gt=0, default=180.0)
    penalty_capacity: float = Field(gt=0, default=220.0)


class QuboVariable(BaseModel):
    index: int
    label: str
    dataset_id: str
    node_id: str
    linear_bias: float


class QuboModelResponse(BaseModel):
    num_variables: int
    dataset_ids: list[str]
    storage_node_ids: list[str]
    variables: list[QuboVariable]
    qubo_matrix: list[list[float]]
    ising_h: list[float]
    ising_j: list[list[float]]
    ising_offset: float
    constant_offset: float
    penalty_assignment: float
    penalty_capacity: float
    qaoa_feasible_locally: bool
    qaoa_limit_qubits: int
    capacity_handling_note: str
    mathematical_formulation: str


class CandidateSolution(BaseModel):
    bitstring: str
    assignment: dict[str, list[str]]
    qubo_energy: float
    objective_value: float
    feasible: bool
    probability: float | None = None
    occurrences: int | None = None


class QuantumExecutionResponse(BaseModel):
    experiment_id: str | None = None
    reproducibility_hash: str
    method: str
    category: SolverCategory
    execution_mode: str
    seed: int
    execution_time_ms: float
    qubo: QuboModelResponse
    best_solution: CandidateSolution
    top_candidates: list[CandidateSolution]
    optimized_evaluation: PlacementEvaluation
    initial_evaluation: PlacementEvaluation
    movement: MovementAnalysisResponse
    convergence: list[ConvergencePoint]
    circuit_summary: dict[str, Any] | None = None
    limitations: str


class SchedulingRequest(BaseModel):
    scenario_id: str | None = None
    scenario: Scenario | None = None
    strategy: Literal["fifo", "priority", "locality_aware", "load_balanced"] = "locality_aware"
    placement_override: dict[str, list[str]] | None = None
    extra_jobs: list[ScientificJob] = Field(default_factory=list)


class ScheduledJobEntry(BaseModel):
    job_id: str
    job_name: str
    assigned_node: str | None
    start_time_min: float
    end_time_min: float
    wait_time_min: float
    estimated_runtime_min: float
    data_transfer_penalty_min: float
    priority: int
    compute_cores: int
    memory_gb: float
    dataset_ids: list[str]
    local_dataset_ratio: float
    status: Literal["scheduled", "delayed", "unschedulable"]
    conflict_reason: str | None = None


class SchedulingResult(BaseModel):
    strategy: str
    strategy_label: str
    entries: list[ScheduledJobEntry]
    makespan_min: float
    avg_wait_time_min: float
    avg_locality_ratio: float
    total_transfer_penalty_min: float
    scheduled_count: int
    delayed_count: int
    unschedulable_count: int
    node_core_utilization_pct: dict[str, float]
    execution_time_ms: float


class ComparisonRequest(BaseModel):
    scenario_id: str | None = None
    scenario: Scenario | None = None
    weights: ObjectiveWeights = Field(default_factory=ObjectiveWeights)
    seed: int = 42
    include_qaoa: bool = True
    penalty_assignment: float = 180.0
    penalty_capacity: float = 220.0
    sa_iterations: int = 1000
    sqa_trotter_slices: int = 8
    sqa_sweeps: int = 160
    qaoa_layers: int = 1
    qaoa_maxiter: int = 40
    save_experiment: bool = False
    experiment_name: str | None = None


class ComparisonEntry(BaseModel):
    method: str
    method_label: str
    category: SolverCategory
    execution_mode: str
    available: bool
    unavailable_reason: str | None = None
    objective_value: float | None = None
    access_latency_cost: float | None = None
    transfer_cost: float | None = None
    storage_energy_cost: float | None = None
    avg_latency_ms: float | None = None
    total_transfer_tb: float | None = None
    mean_utilization_pct: float | None = None
    execution_time_ms: float | None = None
    feasible: bool | None = None
    violation_count: int | None = None
    improvement_vs_initial_pct: float | None = None
    assignment: dict[str, list[str]] | None = None
    convergence: list[ConvergencePoint] = Field(default_factory=list)
    limitations: str = ""


class ComparisonResponse(BaseModel):
    experiment_id: str | None = None
    reproducibility_hash: str
    scenario_id: str
    seed: int
    initial_evaluation: PlacementEvaluation
    results: list[ComparisonEntry]
    honesty_statement: str
