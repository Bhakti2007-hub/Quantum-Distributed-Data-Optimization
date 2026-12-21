export type NodeRole = 'datacenter' | 'storage' | 'compute' | 'hybrid';
export type AccessPattern = 'hot' | 'warm' | 'cold';
export type SolverCategory = 'classical' | 'quantum_inspired' | 'quantum_simulator' | 'comparison';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface NetworkNode {
  id: string;
  name: string;
  region: string;
  tier: string;
  role: NodeRole;
  storage_capacity_tb: number;
  storage_used_tb: number;
  compute_cores: number;
  memory_gb: number;
  online: boolean;
  energy_per_tb_kwh: number;
  storage_cost_per_tb: number;
  position: Vec3;
}

export interface NetworkLink {
  id: string;
  source: string;
  target: string;
  bandwidth_gbps: number;
  latency_ms: number;
  cost_per_gb: number;
  utilization_pct: number;
  active: boolean;
}

export interface DatasetItem {
  id: string;
  name: string;
  domain: string;
  size_tb: number;
  access_frequency: number;
  replication_factor: number;
  preferred_region?: string | null;
  current_nodes: string[];
  priority: number;
  access_pattern: AccessPattern;
  access_profile: Record<string, number>;
}

export interface ScientificJob {
  id: string;
  name: string;
  dataset_ids: string[];
  compute_cores: number;
  memory_gb: number;
  priority: number;
  estimated_runtime_min: number;
  target_region?: string | null;
  arrival_time_min: number;
  deadline_min?: number | null;
}

export interface Scenario {
  id: string;
  name: string;
  description: string;
  synthetic_notice: string;
  nodes: NetworkNode[];
  links: NetworkLink[];
  datasets: DatasetItem[];
  jobs: ScientificJob[];
}

export interface ObjectiveWeights {
  alpha_access_latency: number;
  beta_transfer_cost: number;
  gamma_storage_cost: number;
  delta_locality_bonus: number;
}

export interface PlacementEvaluation {
  assignment: Record<string, string[]>;
  total_objective: number;
  access_latency_cost: number;
  transfer_cost: number;
  storage_energy_cost: number;
  locality_penalty: number;
  estimated_avg_latency_ms: number;
  total_transfer_tb: number;
  capacity_utilization_pct: Record<string, number>;
  mean_utilization_pct: number;
  feasible: boolean;
  constraint_violations: string[];
  violation_count: number;
}

export interface TransferLeg {
  dataset_id: string;
  dataset_name: string;
  source_node: string;
  target_node: string;
  path: string[];
  size_tb: number;
  estimated_duration_sec: number;
  transfer_cost: number;
  hop_count: number;
  bottleneck_bandwidth_gbps: number;
  path_latency_ms: number;
  locality_gain_ms: number;
}

export interface MovementAnalysisResponse {
  transfers: TransferLeg[];
  total_transfer_tb: number;
  total_transfer_cost: number;
  total_estimated_duration_sec: number;
  mean_hop_count: number;
  link_load_gbps: Record<string, number>;
  congested_links: string[];
  unreachable_transfers: string[];
}

export interface ConvergencePoint {
  step: number;
  energy: number;
  best_energy: number;
  temperature?: number | null;
  transverse_field?: number | null;
}

export interface OptimizationResult {
  experiment_id?: string | null;
  reproducibility_hash: string;
  method: string;
  method_label: string;
  category: SolverCategory;
  execution_mode: string;
  seed: number;
  execution_time_ms: number;
  initial_evaluation: PlacementEvaluation;
  optimized_evaluation: PlacementEvaluation;
  improvement_pct: number;
  convergence: ConvergencePoint[];
  movement: MovementAnalysisResponse;
  limitations: string;
  metadata: Record<string, unknown>;
}

export interface QuboVariable {
  index: number;
  label: string;
  dataset_id: string;
  node_id: string;
  linear_bias: number;
}

export interface QuboModelResponse {
  num_variables: number;
  dataset_ids: string[];
  storage_node_ids: string[];
  variables: QuboVariable[];
  qubo_matrix: number[][];
  ising_h: number[];
  ising_j: number[][];
  ising_offset: number;
  constant_offset: number;
  penalty_assignment: number;
  penalty_capacity: number;
  qaoa_feasible_locally: boolean;
  qaoa_limit_qubits: number;
  capacity_handling_note: string;
  mathematical_formulation: string;
}

export interface CandidateSolution {
  bitstring: string;
  assignment: Record<string, string[]>;
  qubo_energy: number;
  objective_value: number;
  feasible: boolean;
  probability?: number | null;
  occurrences?: number | null;
}

export interface CircuitSummary {
  backend: string;
  num_qubits: number;
  layers_p: number;
  circuit_depth: number;
  total_gates: number;
  gate_counts: Record<string, number>;
  optimal_gammas: number[];
  optimal_betas: number[];
  optimizer_evaluations: number;
  ground_state_probability: number;
  uniform_random_probability: number;
  amplification_factor: number;
  expected_qubo_energy: number;
  exact_qubo_ground_energy: number;
  gate_layers: { stage: string; gates: string[]; qubits: number }[];
  ascii_diagram: string;
}

export interface QuantumExecutionResponse {
  experiment_id?: string | null;
  reproducibility_hash: string;
  method: string;
  category: SolverCategory;
  execution_mode: string;
  seed: number;
  execution_time_ms: number;
  qubo: QuboModelResponse;
  best_solution: CandidateSolution;
  top_candidates: CandidateSolution[];
  optimized_evaluation: PlacementEvaluation;
  initial_evaluation: PlacementEvaluation;
  movement: MovementAnalysisResponse;
  convergence: ConvergencePoint[];
  circuit_summary?: CircuitSummary | null;
  limitations: string;
}

export interface ScheduledJobEntry {
  job_id: string;
  job_name: string;
  assigned_node: string | null;
  start_time_min: number;
  end_time_min: number;
  wait_time_min: number;
  estimated_runtime_min: number;
  data_transfer_penalty_min: number;
  priority: number;
  compute_cores: number;
  memory_gb: number;
  dataset_ids: string[];
  local_dataset_ratio: number;
  status: 'scheduled' | 'delayed' | 'unschedulable';
  conflict_reason?: string | null;
}

export interface SchedulingResult {
  strategy: string;
  strategy_label: string;
  entries: ScheduledJobEntry[];
  makespan_min: number;
  avg_wait_time_min: number;
  avg_locality_ratio: number;
  total_transfer_penalty_min: number;
  scheduled_count: number;
  delayed_count: number;
  unschedulable_count: number;
  node_core_utilization_pct: Record<string, number>;
  execution_time_ms: number;
}

export interface ComparisonEntry {
  method: string;
  method_label: string;
  category: SolverCategory;
  execution_mode: string;
  available: boolean;
  unavailable_reason?: string | null;
  objective_value?: number | null;
  access_latency_cost?: number | null;
  transfer_cost?: number | null;
  storage_energy_cost?: number | null;
  avg_latency_ms?: number | null;
  total_transfer_tb?: number | null;
  mean_utilization_pct?: number | null;
  execution_time_ms?: number | null;
  feasible?: boolean | null;
  violation_count?: number | null;
  improvement_vs_initial_pct?: number | null;
  assignment?: Record<string, string[]> | null;
  convergence: ConvergencePoint[];
  limitations: string;
}

export interface ComparisonResponse {
  experiment_id?: string | null;
  reproducibility_hash: string;
  scenario_id: string;
  seed: number;
  initial_evaluation: PlacementEvaluation;
  results: ComparisonEntry[];
  honesty_statement: string;
}

export interface ExperimentListItem {
  id: string;
  reproducibility_hash: string;
  name: string;
  method: string;
  category: string;
  scenario_id: string;
  seed: number;
  objective_value: number | null;
  execution_time_ms: number;
  feasible: boolean;
  constraint_violations: number;
  limitations: string;
  created_at: string | null;
}

export interface HealthStatus {
  status: string;
  app: string;
  version: string;
  qiskit_installed: boolean;
  qiskit_version: string | null;
  max_qaoa_qubits: number;
  quantum_hardware_connected: boolean;
  disclaimer: string;
}
