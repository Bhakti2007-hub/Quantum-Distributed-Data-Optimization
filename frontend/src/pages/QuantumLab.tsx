import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Atom, CheckCircle2, Loader2, Play, Save, ShieldAlert } from 'lucide-react';
import { api } from '../services/api';
import { useApp } from '../context/AppContext';
import type { QuboModelResponse } from '../types/api';

function matrixColor(v: number, maxAbs: number): string {
  if (Math.abs(v) < 1e-6) return '#181020';
  const intensity = Math.min(1, Math.abs(v) / Math.max(maxAbs, 1));
  if (v > 0) {
    return `rgba(242, 181, 68, ${0.18 + intensity * 0.65})`; // Amber = penalty/conflict
  }
  return `rgba(214, 227, 74, ${0.22 + intensity * 0.62})`; // Lime = favorable bias
}

export const QuantumLab: React.FC = () => {
  const {
    activeScenario,
    weights,
    health,
    lastQuantum,
    setLastQuantum,
    applyAssignment,
    notify,
  } = useApp();

  const [method, setMethod] = useState<'sqa' | 'qaoa'>('sqa');
  const [penaltyAssign, setPenaltyAssign] = useState(180);
  const [penaltyCap, setPenaltyCap] = useState(220);
  const [seed, setSeed] = useState(42);
  // SQA params
  const [trotterSlices, setTrotterSlices] = useState(8);
  const [sweeps, setSweeps] = useState(180);
  const [beta, setBeta] = useState(1.8);
  // QAOA params
  const [qaoaLayers, setQaoaLayers] = useState(2);
  const [qaoaMaxiter, setQaoaMaxiter] = useState(60);
  const [saveRun, setSaveRun] = useState(true);
  const [running, setRunning] = useState(false);

  const [quboPreview, setQuboPreview] = useState<QuboModelResponse | null>(null);
  const [showIsing, setShowIsing] = useState(false);

  useEffect(() => {
    if (!activeScenario) return;
    let active = true;
    api
      .buildQubo({
        scenario: activeScenario,
        weights,
        penalty_assignment: penaltyAssign,
        penalty_capacity: penaltyCap,
      })
      .then((q) => {
        if (active) setQuboPreview(q);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [activeScenario, weights, penaltyAssign, penaltyCap]);

  if (!activeScenario) return null;

  const storageCount = activeScenario.nodes.filter((n) => n.storage_capacity_tb > 0).length;
  const numQubits = activeScenario.datasets.length * storageCount;
  const maxQaoa = health?.max_qaoa_qubits ?? 12;
  const qaoaAllowed = numQubits <= maxQaoa;

  const handleRun = async () => {
    setRunning(true);
    try {
      const res = await api.runQuantum({
        scenario: activeScenario,
        weights,
        method,
        seed,
        penalty_assignment: penaltyAssign,
        penalty_capacity: penaltyCap,
        sqa_trotter_slices: trotterSlices,
        sqa_sweeps: sweeps,
        sqa_beta: beta,
        qaoa_layers: qaoaLayers,
        qaoa_maxiter: qaoaMaxiter,
        save_experiment: saveRun,
      });
      setLastQuantum(res);
      notify(
        `${method.toUpperCase()} finished in ${res.execution_time_ms.toFixed(1)} ms` +
          (res.experiment_id ? ` · Saved ${res.experiment_id}` : ''),
        'info'
      );
    } catch (err) {
      notify(`${method.toUpperCase()} failed: ${(err as Error).message}`, 'error');
    } finally {
      setRunning(false);
    }
  };

  const activeMatrix = quboPreview
    ? showIsing
      ? quboPreview.ising_j
      : quboPreview.qubo_matrix
    : [];
  const matrixSliceLimit = Math.min(activeMatrix.length, 12);
  const maxAbsVal = activeMatrix.reduce(
    (m, row) => Math.max(m, ...row.map((v) => Math.abs(v))),
    1
  );

  return (
    <>
      <div className="notice lime" style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
        <ShieldAlert size={16} style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          <strong>Honest Quantum Execution Taxonomy:</strong>{' '}
          <span className="badge purple" style={{ marginRight: 4 }}>Quantum-Inspired</span> SQA uses Path-Integral Monte Carlo on standard CPU.{' '}
          <span className="badge lime" style={{ marginRight: 4 }}>Quantum Simulator</span> QAOA constructs a real Qiskit <code className="mono">QuantumCircuit</code> (H, RZ, RZZ, RX) on a noiseless local <code className="mono">Statevector</code> simulator (≤{maxQaoa} qubits).{' '}
          <strong>No physical QPU hardware is connected.</strong>
        </div>
      </div>

      <div className="grid-asymmetric-sm">
        <div className="panel">
          <div className="panel-header">
            <div className="panel-title">
              <Atom size={14} color="#D6E34A" /> Quantum Solver Controls
            </div>
            <span className={`badge ${qaoaAllowed ? 'lime' : 'amber'}`}>{numQubits} Qubits</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
            <div className="field">
              <label>Execution Backend</label>
              <select className="select" value={method} onChange={(e) => setMethod(e.target.value as 'sqa' | 'qaoa')}>
                <option value="sqa">SQA — Path-Integral Monte Carlo (Quantum-Inspired CPU)</option>
                <option value="qaoa" disabled={!qaoaAllowed}>
                  QAOA — Qiskit Statevector Simulator {!qaoaAllowed ? `(Blocked: ${numQubits} > ${maxQaoa}q)` : '(Genuine Circuit)'}
                </option>
              </select>
            </div>

            <div className="grid-2" style={{ gap: 8 }}>
              <div className="field">
                <label>λ_assign Penalty</label>
                <input className="input mono" type="number" min={20} max={2000} value={penaltyAssign} onChange={(e) => setPenaltyAssign(Number(e.target.value))} />
              </div>
              <div className="field">
                <label>λ_cap Conflict</label>
                <input className="input mono" type="number" min={20} max={2000} value={penaltyCap} onChange={(e) => setPenaltyCap(Number(e.target.value))} />
              </div>
            </div>

            <div className="field">
              <label>Seed</label>
              <input className="input mono" type="number" value={seed} onChange={(e) => setSeed(Number(e.target.value))} />
            </div>

            {method === 'sqa' ? (
              <>
                <div className="field">
                  <label>Trotter Slices M ({trotterSlices})</label>
                  <input type="range" min={2} max={16} step={1} value={trotterSlices} onChange={(e) => setTrotterSlices(Number(e.target.value))} />
                </div>
                <div className="field">
                  <label>Monte Carlo Sweeps ({sweeps})</label>
                  <input type="range" min={40} max={600} step={20} value={sweeps} onChange={(e) => setSweeps(Number(e.target.value))} />
                </div>
                <div className="field">
                  <label>Inverse Temp β ({beta.toFixed(1)})</label>
                  <input type="range" min={0.5} max={4.0} step={0.1} value={beta} onChange={(e) => setBeta(Number(e.target.value))} />
                </div>
              </>
            ) : (
              <>
                <div className="field">
                  <label>QAOA Depth p ({qaoaLayers})</label>
                  <input type="range" min={1} max={3} step={1} value={qaoaLayers} onChange={(e) => setQaoaLayers(Number(e.target.value))} />
                </div>
                <div className="field">
                  <label>COBYLA Evaluations ({qaoaMaxiter})</label>
                  <input type="range" min={15} max={120} step={5} value={qaoaMaxiter} onChange={(e) => setQaoaMaxiter(Number(e.target.value))} />
                </div>
              </>
            )}

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, cursor: 'pointer' }}>
              <input type="checkbox" checked={saveRun} onChange={(e) => setSaveRun(e.target.checked)} />
              <span><Save size={12} style={{ verticalAlign: 'middle' }} /> Save run to Experiment Archive</span>
            </label>

            <button
              type="button"
              className="btn btn-quantum"
              onClick={handleRun}
              disabled={running || (method === 'qaoa' && !qaoaAllowed)}
            >
              {running ? <Loader2 size={14} className="spin" /> : <Play size={14} />}
              {running ? 'Running…' : method === 'sqa' ? 'Run SQA (Quantum-Inspired)' : 'Execute Qiskit QAOA Circuit'}
            </button>

            {!qaoaAllowed && (
              <div className="notice amber" style={{ fontSize: 11.5 }}>
                Current scenario requires {numQubits} qubits (2<sup>{numQubits}</sup> amplitudes). Switch to
                <strong> Compact QAOA Benchmark (9q)</strong> or <strong>Constrained WAN (12q)</strong> in the top bar to execute genuine Qiskit QAOA locally.
              </div>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* QUBO / Ising Formulation */}
          {quboPreview && (
            <div className="panel">
              <div className="panel-header">
                <div>
                  <div className="panel-title">
                    {showIsing ? 'Ising Coupling Matrix J' : 'QUBO Matrix Q'} ({quboPreview.num_variables}×{quboPreview.num_variables})
                  </div>
                  <div className="panel-subtitle mono" style={{ fontSize: 10.5 }}>
                    {quboPreview.mathematical_formulation}
                  </div>
                </div>
                <button type="button" className="btn btn-sm" onClick={() => setShowIsing((s) => !s)}>
                  {showIsing ? 'View QUBO Q' : 'View Ising J'}
                </button>
              </div>
              <div
                className="matrix-grid"
                style={{ gridTemplateColumns: `repeat(${matrixSliceLimit}, minmax(44px, 1fr))` }}
              >
                {activeMatrix.slice(0, matrixSliceLimit).map((row, i) =>
                  row.slice(0, matrixSliceLimit).map((val, j) => (
                    <div
                      key={`${i}-${j}`}
                      className="matrix-cell"
                      style={{
                        background: matrixColor(val, maxAbsVal),
                        color: Math.abs(val) < 1e-6 ? '#5B4968' : '#F3EDF7',
                      }}
                      title={`${quboPreview.variables[i]?.label} × ${quboPreview.variables[j]?.label} = ${val}`}
                    >
                      {Math.abs(val) < 0.01 ? '0' : val.toFixed(0)}
                    </div>
                  ))
                )}
              </div>
              <p className="panel-subtitle" style={{ marginTop: 8, marginBottom: 0 }}>
                {quboPreview.num_variables > 12 ? `Showing top-left 12×12 submatrix of ${quboPreview.num_variables}×${quboPreview.num_variables}. ` : ''}
                {quboPreview.capacity_handling_note}
              </p>
            </div>
          )}

          {/* Execution Results */}
          {lastQuantum && (
            <>
              <section className="metric-strip">
                <div className="metric-cell">
                  <span className="metric-label">Category</span>
                  <span className="metric-value purple" style={{ fontSize: 14 }}>
                    {lastQuantum.category === 'quantum_simulator' ? 'QISKIT SIMULATOR' : 'QUANTUM-INSPIRED'}
                  </span>
                </div>
                <div className="metric-cell">
                  <span className="metric-label">Best Objective</span>
                  <span className="metric-value lime">{lastQuantum.optimized_evaluation.total_objective.toFixed(2)}</span>
                </div>
                <div className="metric-cell">
                  <span className="metric-label">QUBO Energy</span>
                  <span className="metric-value">{lastQuantum.best_solution.qubo_energy.toFixed(2)}</span>
                </div>
                <div className="metric-cell">
                  <span className="metric-label">Exec Time</span>
                  <span className="metric-value amber">{lastQuantum.execution_time_ms.toFixed(1)} ms</span>
                </div>
                <div className="metric-cell">
                  <span className="metric-label">Feasible</span>
                  <span className={`metric-value ${lastQuantum.best_solution.feasible ? 'lime' : ''}`}>
                    {lastQuantum.best_solution.feasible ? 'YES' : 'NO'}
                  </span>
                </div>
              </section>

              <div className="grid-2">
                <div className="panel">
                  <div className="panel-header">
                    <div className="panel-title">
                      {lastQuantum.method === 'sqa' ? 'SQA Energy Convergence' : 'QAOA Expected Energy ⟨H_C⟩'}
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm btn-quantum"
                      onClick={() =>
                        applyAssignment(
                          lastQuantum.optimized_evaluation.assignment,
                          lastQuantum.method === 'qaoa' ? 'QAOA (Qiskit Sim)' : 'SQA (Quantum-Inspired)'
                        )
                      }
                    >
                      <CheckCircle2 size={13} /> Apply
                    </button>
                  </div>
                  <div style={{ width: '100%', height: 210 }}>
                    <ResponsiveContainer>
                      <LineChart data={lastQuantum.convergence}>
                        <CartesianGrid stroke="#33243B" strokeDasharray="3 3" />
                        <XAxis dataKey="step" stroke="#B7A7C1" fontSize={10.5} />
                        <YAxis stroke="#B7A7C1" fontSize={10.5} />
                        <Tooltip contentStyle={{ background: '#170F20', border: '1px solid #493553', fontSize: 11.5 }} />
                        <Line type="monotone" dataKey="energy" stroke="#8152A3" dot={false} strokeWidth={1.5} name="Energy" />
                        <Line type="monotone" dataKey="best_energy" stroke="#D6E34A" dot={false} strokeWidth={2} name="Best" />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="panel">
                  <div className="panel-header">
                    <div className="panel-title">Top Candidate Basis States</div>
                  </div>
                  <div style={{ width: '100%', height: 210 }}>
                    <ResponsiveContainer>
                      <BarChart data={lastQuantum.top_candidates.slice(0, 8)}>
                        <CartesianGrid stroke="#33243B" strokeDasharray="3 3" />
                        <XAxis dataKey="bitstring" stroke="#B7A7C1" fontSize={9} interval={0} angle={-20} textAnchor="end" height={45} />
                        <YAxis stroke="#B7A7C1" fontSize={10.5} />
                        <Tooltip contentStyle={{ background: '#170F20', border: '1px solid #493553', fontSize: 11.5 }} />
                        <Bar
                          dataKey={lastQuantum.method === 'qaoa' ? 'probability' : 'occurrences'}
                          fill="#D6E34A"
                          name={lastQuantum.method === 'qaoa' ? 'Born Probability' : 'Trotter Count'}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {lastQuantum.circuit_summary && (
                <div className="panel">
                  <div className="panel-header">
                    <div className="panel-title">Qiskit QAOA Quantum Circuit Telemetry</div>
                    <span className="badge lime">
                      Amplification: {lastQuantum.circuit_summary.amplification_factor}× vs Uniform
                    </span>
                  </div>
                  <div className="grid-4" style={{ gap: 8, marginBottom: 12 }}>
                    <div className="panel panel-tight" style={{ background: 'var(--bg-canvas)' }}>
                      <div className="metric-label">Circuit Depth / Gates</div>
                      <div className="mono" style={{ fontSize: 13 }}>
                        d={lastQuantum.circuit_summary.circuit_depth} · {lastQuantum.circuit_summary.total_gates} gates
                      </div>
                    </div>
                    <div className="panel panel-tight" style={{ background: 'var(--bg-canvas)' }}>
                      <div className="metric-label">Ground-State Prob</div>
                      <div className="mono" style={{ fontSize: 13, color: 'var(--quantum-lime)' }}>
                        {(lastQuantum.circuit_summary.ground_state_probability * 100).toFixed(2)}%
                      </div>
                    </div>
                    <div className="panel panel-tight" style={{ background: 'var(--bg-canvas)' }}>
                      <div className="metric-label">Optimal γ / β</div>
                      <div className="mono" style={{ fontSize: 11.5 }}>
                        γ=[{lastQuantum.circuit_summary.optimal_gammas.join(', ')}] β=[{lastQuantum.circuit_summary.optimal_betas.join(', ')}]
                      </div>
                    </div>
                    <div className="panel panel-tight" style={{ background: 'var(--bg-canvas)' }}>
                      <div className="metric-label">Gate Counts</div>
                      <div className="mono" style={{ fontSize: 11 }}>
                        {Object.entries(lastQuantum.circuit_summary.gate_counts)
                          .map(([g, c]) => `${g.toUpperCase()}:${c}`)
                          .join(' ')}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                    {lastQuantum.circuit_summary.gate_layers.map((ly, i) => (
                      <div
                        key={i}
                        style={{
                          padding: '6px 10px',
                          background: 'var(--bg-canvas)',
                          border: `1px solid ${i === 0 ? '#8152A3' : i % 2 === 1 ? '#D6E34A' : '#F2B544'}`,
                          borderRadius: 2,
                          fontSize: 10.5,
                        }}
                        className="mono"
                      >
                        <div style={{ fontWeight: 600 }}>{ly.stage}</div>
                        <div style={{ color: 'var(--text-secondary)' }}>{ly.gates.slice(0, 4).join(' · ')}</div>
                      </div>
                    ))}
                  </div>
                  <pre
                    className="mono"
                    style={{
                      margin: 0,
                      padding: 10,
                      background: '#120B18',
                      border: '1px solid var(--border-subtle)',
                      fontSize: 10,
                      overflowX: 'auto',
                      maxHeight: 210,
                      color: '#D8C7E6',
                    }}
                  >
                    {lastQuantum.circuit_summary.ascii_diagram}
                  </pre>
                </div>
              )}

              <div className="panel">
                <div className="panel-header">
                  <div className="panel-title">Candidate Solutions Table</div>
                </div>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Bitstring</th>
                        <th>QUBO Energy</th>
                        <th>True Objective</th>
                        <th>{lastQuantum.method === 'qaoa' ? 'Probability' : 'Samples'}</th>
                        <th>Feasible</th>
                        <th>Apply</th>
                      </tr>
                    </thead>
                    <tbody>
                      {lastQuantum.top_candidates.slice(0, 6).map((c) => (
                        <tr key={c.bitstring}>
                          <td className="mono">{c.bitstring}</td>
                          <td className="mono">{c.qubo_energy.toFixed(2)}</td>
                          <td className="mono">{c.objective_value.toFixed(2)}</td>
                          <td className="mono">
                            {c.probability !== undefined && c.probability !== null
                              ? `${(c.probability * 100).toFixed(2)}%`
                              : c.occurrences}
                          </td>
                          <td>
                            <span className={`badge ${c.feasible ? 'lime' : 'danger'}`}>
                              {c.feasible ? 'Yes' : 'No'}
                            </span>
                          </td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => applyAssignment(c.assignment, `Candidate ${c.bitstring}`)}
                            >
                              Use
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="panel-subtitle" style={{ marginTop: 10, marginBottom: 0 }}>
                  <strong>Disclosure:</strong> {lastQuantum.limitations}
                </p>
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
};
