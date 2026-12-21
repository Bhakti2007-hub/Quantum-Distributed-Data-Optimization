import React, { useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Cpu, Loader2, Play, Save, CheckCircle2 } from 'lucide-react';
import { api } from '../services/api';
import { useApp } from '../context/AppContext';

export const ClassicalLab: React.FC = () => {
  const {
    activeScenario,
    weights,
    lastClassical,
    setLastClassical,
    applyAssignment,
    notify,
  } = useApp();

  const [method, setMethod] = useState<'greedy' | 'simulated_annealing' | 'milp'>('milp');
  const [seed, setSeed] = useState(42);
  const [saIterations, setSaIterations] = useState(1200);
  const [saTemp, setSaTemp] = useState(40);
  const [saCooling, setSaCooling] = useState(0.992);
  const [saveRun, setSaveRun] = useState(true);
  const [running, setRunning] = useState(false);

  if (!activeScenario) return null;

  const handleRun = async () => {
    setRunning(true);
    try {
      const res = await api.runClassical({
        scenario: activeScenario,
        weights,
        method,
        seed,
        sa_iterations: saIterations,
        sa_initial_temp: saTemp,
        sa_cooling_rate: saCooling,
        save_experiment: saveRun,
      });
      setLastClassical(res);
      notify(
        `${res.method_label} completed in ${res.execution_time_ms.toFixed(1)} ms` +
          (res.experiment_id ? ` · Saved ${res.experiment_id}` : ''),
        'info'
      );
    } catch (err) {
      notify(`Classical solver error: ${(err as Error).message}`, 'error');
    } finally {
      setRunning(false);
    }
  };

  return (
    <>
      <div className="grid-asymmetric-sm">
        <div className="panel">
          <div className="panel-header">
            <div className="panel-title">
              <Cpu size={14} color="#F2B544" /> Classical Solver Configuration
            </div>
            <span className="badge amber">Classical CPU</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
            <div className="field">
              <label>Algorithm</label>
              <select className="select" value={method} onChange={(e) => setMethod(e.target.value as typeof method)}>
                <option value="milp">Exact MILP — SciPy / HiGHS (Proven Optimum)</option>
                <option value="simulated_annealing">Simulated Annealing (Metropolis-Hastings)</option>
                <option value="greedy">Greedy Capacity-Aware Heuristic</option>
              </select>
            </div>

            <div className="field">
              <label>Reproducible Seed</label>
              <input className="input mono" type="number" value={seed} onChange={(e) => setSeed(Number(e.target.value))} />
            </div>

            {method === 'simulated_annealing' && (
              <>
                <div className="field">
                  <label>Iterations ({saIterations})</label>
                  <input type="range" min={100} max={5000} step={100} value={saIterations} onChange={(e) => setSaIterations(Number(e.target.value))} />
                </div>
                <div className="grid-2" style={{ gap: 8 }}>
                  <div className="field">
                    <label>Initial Temp T₀</label>
                    <input className="input mono" type="number" value={saTemp} onChange={(e) => setSaTemp(Number(e.target.value))} />
                  </div>
                  <div className="field">
                    <label>Cooling Rate</label>
                    <input className="input mono" type="number" step={0.001} min={0.85} max={0.999} value={saCooling} onChange={(e) => setSaCooling(Number(e.target.value))} />
                  </div>
                </div>
              </>
            )}

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, cursor: 'pointer' }}>
              <input type="checkbox" checked={saveRun} onChange={(e) => setSaveRun(e.target.checked)} />
              <span><Save size={12} style={{ verticalAlign: 'middle' }} /> Save run to Experiment Archive</span>
            </label>

            <button type="button" className="btn btn-amber" onClick={handleRun} disabled={running}>
              {running ? <Loader2 size={14} className="spin" /> : <Play size={14} />}
              {running ? 'Solving…' : `Execute ${method === 'milp' ? 'Exact MILP' : method === 'greedy' ? 'Greedy' : 'SA'}`}
            </button>

            <div className="notice">
              All classical baselines run strictly on CPU via Python/NumPy/SciPy. They optimize the exact same objective function used in the Quantum Laboratory.
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {!lastClassical ? (
            <div className="panel" style={{ padding: '48px 24px', textAlign: 'center' }}>
              <Cpu size={28} color="#8152A3" style={{ marginBottom: 10 }} />
              <h3>Ready to Execute Classical Baseline</h3>
              <p className="panel-subtitle" style={{ marginTop: 6 }}>
                Select Exact MILP, Simulated Annealing, or Greedy heuristic and click Execute to compute a reproducible placement baseline.
              </p>
            </div>
          ) : (
            <>
              <section className="metric-strip">
                <div className="metric-cell">
                  <span className="metric-label">Initial Objective</span>
                  <span className="metric-value">{lastClassical.initial_evaluation.total_objective.toFixed(2)}</span>
                </div>
                <div className="metric-cell">
                  <span className="metric-label">Optimized Objective</span>
                  <span className="metric-value lime">{lastClassical.optimized_evaluation.total_objective.toFixed(2)}</span>
                  <span className="metric-meta">
                    {lastClassical.improvement_pct >= 0 ? `↓ ${lastClassical.improvement_pct.toFixed(2)}%` : `↑ ${Math.abs(lastClassical.improvement_pct).toFixed(2)}%`}
                  </span>
                </div>
                <div className="metric-cell">
                  <span className="metric-label">Execution Time</span>
                  <span className="metric-value amber">{lastClassical.execution_time_ms.toFixed(2)} ms</span>
                </div>
                <div className="metric-cell">
                  <span className="metric-label">Constraints</span>
                  <span className={`metric-value ${lastClassical.optimized_evaluation.feasible ? 'lime' : ''}`}>
                    {lastClassical.optimized_evaluation.feasible ? 'FEASIBLE' : `${lastClassical.optimized_evaluation.violation_count} FAIL`}
                  </span>
                </div>
              </section>

              <div className="panel">
                <div className="panel-header">
                  <div>
                    <div className="panel-title">{lastClassical.method_label} — Convergence</div>
                    <div className="panel-subtitle mono">
                      Hash: {lastClassical.reproducibility_hash} · Seed: {lastClassical.seed}
                      {lastClassical.experiment_id ? ` · ${lastClassical.experiment_id}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm btn-quantum"
                    onClick={() => applyAssignment(lastClassical.optimized_evaluation.assignment, lastClassical.method_label)}
                  >
                    <CheckCircle2 size={13} /> Apply to Network
                  </button>
                </div>
                {lastClassical.convergence.length > 1 ? (
                  <div style={{ width: '100%', height: 220 }}>
                    <ResponsiveContainer>
                      <LineChart data={lastClassical.convergence}>
                        <CartesianGrid stroke="#33243B" strokeDasharray="3 3" />
                        <XAxis dataKey="step" stroke="#B7A7C1" fontSize={11} />
                        <YAxis stroke="#B7A7C1" fontSize={11} />
                        <Tooltip contentStyle={{ background: '#170F20', border: '1px solid #493553', fontSize: 11.5 }} />
                        <Line type="monotone" dataKey="energy" stroke="#8152A3" dot={false} strokeWidth={1.4} name="Current Energy" />
                        <Line type="monotone" dataKey="best_energy" stroke="#D6E34A" dot={false} strokeWidth={2} name="Best Energy" />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <div className="notice lime">
                    Exact branch-and-bound MILP solved directly to global optimality via HiGHS
                    ({String(lastClassical.metadata?.status_message || 'Optimal')}) in {lastClassical.execution_time_ms.toFixed(2)} ms.
                  </div>
                )}
              </div>

              <div className="panel">
                <div className="panel-header">
                  <div className="panel-title">Optimized Placement Comparison</div>
                  <span className="badge purple">Transfer: {lastClassical.movement.total_transfer_tb} TB</span>
                </div>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Dataset</th>
                        <th>Initial Node(s)</th>
                        <th>Optimized Node(s)</th>
                        <th>Changed</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.keys(lastClassical.optimized_evaluation.assignment).map((dsId) => {
                        const init = (lastClassical.initial_evaluation.assignment[dsId] ?? []).join(', ');
                        const opt = (lastClassical.optimized_evaluation.assignment[dsId] ?? []).join(', ');
                        const changed = init !== opt;
                        return (
                          <tr key={dsId}>
                            <td className="mono">{dsId}</td>
                            <td className="mono" style={{ color: 'var(--text-secondary)' }}>{init || '—'}</td>
                            <td className="mono" style={{ color: changed ? 'var(--quantum-lime)' : undefined }}>{opt || '—'}</td>
                            <td>
                              <span className={`badge ${changed ? 'amber' : ''}`}>{changed ? 'Migrated' : 'Retained'}</span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <p className="panel-subtitle" style={{ marginTop: 10 }}>
                  <strong>Limitations:</strong> {lastClassical.limitations}
                </p>
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
};
