import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../services/api';
import type {
  ComparisonResponse,
  DatasetItem,
  HealthStatus,
  MovementAnalysisResponse,
  ObjectiveWeights,
  OptimizationResult,
  PlacementEvaluation,
  QuantumExecutionResponse,
  Scenario,
  SchedulingResult,
  ScientificJob,
} from '../types/api';

interface ToastMessage {
  id: number;
  kind: 'info' | 'warning' | 'error';
  text: string;
}

interface AppContextValue {
  health: HealthStatus | null;
  scenarios: Scenario[];
  activeScenario: Scenario | null;
  activeScenarioId: string;
  loading: boolean;
  weights: ObjectiveWeights;
  setWeights: (w: ObjectiveWeights) => void;
  activeAssignment: Record<string, string[]>;
  activePlacementSource: string;
  baselineEvaluation: PlacementEvaluation | null;
  activeEvaluation: PlacementEvaluation | null;
  activeMovement: MovementAnalysisResponse | null;
  lastClassical: OptimizationResult | null;
  setLastClassical: (r: OptimizationResult | null) => void;
  lastQuantum: QuantumExecutionResponse | null;
  setLastQuantum: (r: QuantumExecutionResponse | null) => void;
  lastComparison: ComparisonResponse | null;
  setLastComparison: (r: ComparisonResponse | null) => void;
  lastSchedule: SchedulingResult | null;
  setLastSchedule: (r: SchedulingResult | null) => void;
  selectedNodeId: string | null;
  setSelectedNodeId: (id: string | null) => void;
  selectScenario: (id: string) => void;
  resetActiveScenario: () => void;
  toggleNodeOnline: (nodeId: string) => void;
  toggleLinkActive: (linkId: string) => void;
  updateNodeCapacity: (nodeId: string, capacityTb: number) => void;
  addDataset: (ds: DatasetItem) => void;
  addJob: (job: ScientificJob) => void;
  applyAssignment: (assignment: Record<string, string[]>, label: string) => void;
  refreshEvaluation: (scenarioOverride?: Scenario, assignOverride?: Record<string, string[]>) => Promise<void>;
  notify: (text: string, kind?: 'info' | 'warning' | 'error') => void;
  toast: ToastMessage | null;
  dismissToast: () => void;
}

const DEFAULT_WEIGHTS: ObjectiveWeights = {
  alpha_access_latency: 1.0,
  beta_transfer_cost: 1.2,
  gamma_storage_cost: 0.4,
  delta_locality_bonus: 0.8,
};

const AppContext = createContext<AppContextValue | undefined>(undefined);

function cloneScenario(s: Scenario): Scenario {
  return JSON.parse(JSON.stringify(s)) as Scenario;
}

function assignmentFromScenario(s: Scenario): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const ds of s.datasets) {
    out[ds.id] = [...ds.current_nodes];
  }
  return out;
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [activeScenarioId, setActiveScenarioId] = useState<string>('');
  const [activeScenario, setActiveScenario] = useState<Scenario | null>(null);
  const [loading, setLoading] = useState(true);
  const [weights, setWeights] = useState<ObjectiveWeights>(DEFAULT_WEIGHTS);
  const [activeAssignment, setActiveAssignment] = useState<Record<string, string[]>>({});
  const [activePlacementSource, setActivePlacementSource] = useState<string>('Initial Baseline');
  const [baselineEvaluation, setBaselineEvaluation] = useState<PlacementEvaluation | null>(null);
  const [activeEvaluation, setActiveEvaluation] = useState<PlacementEvaluation | null>(null);
  const [activeMovement, setActiveMovement] = useState<MovementAnalysisResponse | null>(null);
  const [lastClassical, setLastClassical] = useState<OptimizationResult | null>(null);
  const [lastQuantum, setLastQuantum] = useState<QuantumExecutionResponse | null>(null);
  const [lastComparison, setLastComparison] = useState<ComparisonResponse | null>(null);
  const [lastSchedule, setLastSchedule] = useState<SchedulingResult | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const notify = useCallback((text: string, kind: 'info' | 'warning' | 'error' = 'info') => {
    const id = Date.now();
    setToast({ id, kind, text });
    window.setTimeout(() => {
      setToast((prev) => (prev && prev.id === id ? null : prev));
    }, 4500);
  }, []);

  const dismissToast = useCallback(() => setToast(null), []);

  const refreshEvaluation = useCallback(
    async (scenarioOverride?: Scenario, assignOverride?: Record<string, string[]>) => {
      const sc = scenarioOverride || activeScenario;
      if (!sc) return;
      const target = assignOverride || activeAssignment;
      try {
        const res = await api.evaluatePlacement({ scenario: sc, weights, assignment: target });
        setActiveEvaluation(res.evaluation);
        setActiveMovement(res.movement);
        const baseRes = await api.evaluatePlacement({
          scenario: sc,
          weights,
          assignment: assignmentFromScenario(sc),
        });
        setBaselineEvaluation(baseRes.evaluation);
      } catch (err) {
        notify(`Evaluation failed: ${(err as Error).message}`, 'error');
      }
    },
    [activeScenario, activeAssignment, weights, notify]
  );

  // Initial load from backend API
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [h, list] = await Promise.all([api.health(), api.listScenarios()]);
        if (!mounted) return;
        setHealth(h);
        setScenarios(list);
        if (list.length > 0) {
          const first = cloneScenario(list[0]);
          setActiveScenarioId(first.id);
          setActiveScenario(first);
          setSelectedNodeId(first.nodes[0]?.id ?? null);
          const initAssign = assignmentFromScenario(first);
          setActiveAssignment(initAssign);
          const ev = await api.evaluatePlacement({
            scenario: first,
            weights: DEFAULT_WEIGHTS,
            assignment: initAssign,
          });
          if (!mounted) return;
          setBaselineEvaluation(ev.evaluation);
          setActiveEvaluation(ev.evaluation);
          setActiveMovement(ev.movement);
        }
      } catch (err) {
        if (mounted) {
          notify(`Backend unreachable: ${(err as Error).message}. Start FastAPI on port 8010.`, 'error');
        }
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [notify]);

  // Re-evaluate when objective weights change
  useEffect(() => {
    if (activeScenario && Object.keys(activeAssignment).length > 0) {
      refreshEvaluation(activeScenario, activeAssignment);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weights]);

  const selectScenario = useCallback(
    (id: string) => {
      const found = scenarios.find((s) => s.id === id);
      if (!found) return;
      const cloned = cloneScenario(found);
      const initAssign = assignmentFromScenario(cloned);
      setActiveScenarioId(id);
      setActiveScenario(cloned);
      setSelectedNodeId(cloned.nodes[0]?.id ?? null);
      setActiveAssignment(initAssign);
      setActivePlacementSource('Initial Baseline');
      setLastClassical(null);
      setLastQuantum(null);
      setLastComparison(null);
      setLastSchedule(null);
      refreshEvaluation(cloned, initAssign);
      notify(`Loaded scenario: ${cloned.name}`, 'info');
    },
    [scenarios, refreshEvaluation, notify]
  );

  const resetActiveScenario = useCallback(() => {
    selectScenario(activeScenarioId);
  }, [selectScenario, activeScenarioId]);

  const toggleNodeOnline = useCallback(
    (nodeId: string) => {
      if (!activeScenario) return;
      const next = cloneScenario(activeScenario);
      const target = next.nodes.find((n) => n.id === nodeId);
      if (!target) return;
      target.online = !target.online;
      setActiveScenario(next);
      refreshEvaluation(next, activeAssignment);
      notify(
        `${target.id} is now ${target.online ? 'ONLINE' : 'OFFLINE'}. Routes recalculated.`,
        target.online ? 'info' : 'warning'
      );
    },
    [activeScenario, activeAssignment, refreshEvaluation, notify]
  );

  const toggleLinkActive = useCallback(
    (linkId: string) => {
      if (!activeScenario) return;
      const next = cloneScenario(activeScenario);
      const lnk = next.links.find((l) => l.id === linkId);
      if (!lnk) return;
      lnk.active = !lnk.active;
      setActiveScenario(next);
      refreshEvaluation(next, activeAssignment);
      notify(`Link ${lnk.id} ${lnk.active ? 'enabled' : 'disabled'}.`, lnk.active ? 'info' : 'warning');
    },
    [activeScenario, activeAssignment, refreshEvaluation, notify]
  );

  const updateNodeCapacity = useCallback(
    (nodeId: string, capacityTb: number) => {
      if (!activeScenario) return;
      const next = cloneScenario(activeScenario);
      const target = next.nodes.find((n) => n.id === nodeId);
      if (!target) return;
      target.storage_capacity_tb = Math.max(0, capacityTb);
      setActiveScenario(next);
      refreshEvaluation(next, activeAssignment);
    },
    [activeScenario, activeAssignment, refreshEvaluation]
  );

  const addDataset = useCallback(
    (ds: DatasetItem) => {
      if (!activeScenario) return;
      const next = cloneScenario(activeScenario);
      next.datasets.push(ds);
      const nextAssign = { ...activeAssignment, [ds.id]: [...ds.current_nodes] };
      setActiveScenario(next);
      setActiveAssignment(nextAssign);
      refreshEvaluation(next, nextAssign);
      notify(`Dataset ${ds.id} added to scenario.`, 'info');
    },
    [activeScenario, activeAssignment, refreshEvaluation, notify]
  );

  const addJob = useCallback(
    (job: ScientificJob) => {
      if (!activeScenario) return;
      const next = cloneScenario(activeScenario);
      next.jobs.push(job);
      setActiveScenario(next);
      notify(`Scientific job ${job.id} submitted to queue.`, 'info');
    },
    [activeScenario, notify]
  );

  const applyAssignment = useCallback(
    (assignment: Record<string, string[]>, label: string) => {
      setActiveAssignment(assignment);
      setActivePlacementSource(label);
      if (activeScenario) {
        refreshEvaluation(activeScenario, assignment);
      }
      notify(`Applied placement from ${label}. Network utilization updated.`, 'info');
    },
    [activeScenario, refreshEvaluation, notify]
  );

  return (
    <AppContext.Provider
      value={{
        health,
        scenarios,
        activeScenario,
        activeScenarioId,
        loading,
        weights,
        setWeights,
        activeAssignment,
        activePlacementSource,
        baselineEvaluation,
        activeEvaluation,
        activeMovement,
        lastClassical,
        setLastClassical,
        lastQuantum,
        setLastQuantum,
        lastComparison,
        setLastComparison,
        lastSchedule,
        setLastSchedule,
        selectedNodeId,
        setSelectedNodeId,
        selectScenario,
        resetActiveScenario,
        toggleNodeOnline,
        toggleLinkActive,
        updateNodeCapacity,
        addDataset,
        addJob,
        applyAssignment,
        refreshEvaluation,
        notify,
        toast,
        dismissToast,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
