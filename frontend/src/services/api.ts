import type {
  ComparisonResponse,
  ExperimentListItem,
  HealthStatus,
  MovementAnalysisResponse,
  ObjectiveWeights,
  OptimizationResult,
  PlacementEvaluation,
  QuboModelResponse,
  QuantumExecutionResponse,
  Scenario,
  SchedulingResult,
  ScientificJob,
} from '../types/api';

const BASE_URL = (import.meta.env.VITE_API_URL as string | undefined) || '/api/v1';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
    ...init,
  });
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const errBody = await res.json();
      detail = errBody.detail || errBody.message || detail;
    } catch {
      const text = await res.text();
      if (text) detail = text.slice(0, 240);
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () => request<HealthStatus>('/health'),
  listScenarios: () => request<Scenario[]>('/scenarios'),
  getScenario: (id: string) => request<Scenario>(`/scenarios/${encodeURIComponent(id)}`),

  evaluatePlacement: (payload: {
    scenario: Scenario;
    weights: ObjectiveWeights;
    assignment: Record<string, string[]>;
  }) =>
    request<{ evaluation: PlacementEvaluation; movement: MovementAnalysisResponse }>(
      '/placement/evaluate',
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  analyzeMovement: (payload: {
    scenario: Scenario;
    target_assignment: Record<string, string[]>;
    source_assignment?: Record<string, string[]>;
  }) =>
    request<MovementAnalysisResponse>('/movement/analyze', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  runClassical: (payload: {
    scenario: Scenario;
    weights: ObjectiveWeights;
    method: 'greedy' | 'simulated_annealing' | 'milp';
    seed: number;
    sa_iterations?: number;
    sa_initial_temp?: number;
    sa_cooling_rate?: number;
    penalty_capacity?: number;
    save_experiment?: boolean;
    experiment_name?: string;
  }) =>
    request<OptimizationResult>('/optimize/classical', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  buildQubo: (payload: {
    scenario: Scenario;
    weights: ObjectiveWeights;
    penalty_assignment: number;
    penalty_capacity: number;
  }) =>
    request<QuboModelResponse>('/quantum/qubo', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  runQuantum: (payload: {
    scenario: Scenario;
    weights: ObjectiveWeights;
    method: 'sqa' | 'qaoa';
    seed: number;
    penalty_assignment: number;
    penalty_capacity: number;
    sqa_trotter_slices?: number;
    sqa_sweeps?: number;
    sqa_beta?: number;
    sqa_gamma_start?: number;
    sqa_gamma_end?: number;
    qaoa_layers?: number;
    qaoa_maxiter?: number;
    save_experiment?: boolean;
    experiment_name?: string;
  }) =>
    request<QuantumExecutionResponse>('/quantum/run', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  runScheduler: (payload: {
    scenario: Scenario;
    strategy: 'fifo' | 'priority' | 'locality_aware' | 'load_balanced';
    placement_override?: Record<string, string[]>;
    extra_jobs?: ScientificJob[];
  }) =>
    request<SchedulingResult>('/scheduler/run', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  compareMethods: (payload: {
    scenario: Scenario;
    weights: ObjectiveWeights;
    seed: number;
    include_qaoa: boolean;
    penalty_assignment: number;
    penalty_capacity: number;
    sa_iterations?: number;
    sqa_trotter_slices?: number;
    sqa_sweeps?: number;
    qaoa_layers?: number;
    qaoa_maxiter?: number;
    save_experiment?: boolean;
    experiment_name?: string;
  }) =>
    request<ComparisonResponse>('/compare', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listExperiments: () => request<ExperimentListItem[]>('/experiments'),
  getExperiment: (id: string) =>
    request<Record<string, unknown>>(`/experiments/${encodeURIComponent(id)}`),
  deleteExperiment: (id: string) =>
    request<{ deleted: string }>(`/experiments/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  exportCsvUrl: (id: string) => `${BASE_URL}/experiments/${encodeURIComponent(id)}/export/csv`,
  exportPdfUrl: (id: string) => `${BASE_URL}/experiments/${encodeURIComponent(id)}/export/pdf`,
};
