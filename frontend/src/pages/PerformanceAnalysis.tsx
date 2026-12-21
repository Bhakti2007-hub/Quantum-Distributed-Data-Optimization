import React, { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CheckCircle2, Download, FileText, GitCompare, Loader2, Play, ShieldAlert } from 'lucide-react';
import { api } from '../services/api';
import { useApp } from '../context/AppContext';

const CATEGORY_COLORS: Record<string, string> = {
  classical: '#F2B544',
  quantum_inspired: '#8152A3',
  quantum_simulator: '#D6E34A',
};

export const PerformanceAnalysis: React.FC = () => {
  const {
    activeScenario,
    weights,
    lastComparison,
    setLastComparison,
    applyAssignment,
    notify,
  } = useApp();

  const [seed, setSeed] = useState(42);
  const [includeQaoa, setIncludeQaoa] = useState(true);
  const [saveRun, setSaveRun] = useState(true);
  const [running, setRunning] = useState(false);

  if (!activeScenario) return null;

  const handleCompare = async () => {
    setRunning(true);
    try {
      const res = await api.compareMethods({
        scenario: activeScenario,
        weights,
        seed,
        include_qaoa: includeQaoa,
        penalty_assignment: 180,
        penalty_capacity: 220,
        sa_iterations: 1000,
        sqa_trotter_slices: 8,
        sqa_sweeps: 160,
        qaoa_layers: 2,
        qaoa_maxiter: 60,
        save_experiment: saveRun,
        experiment_name: `Benchmark · ${activeScenario.id}`,
      });
      setLastComparison(res);
      notify(
        `Multi-solver comparison completed` + (res.experiment_id ? ` · Saved ${res.experiment_id}` : ''),
        'info'
      );
    } catch (err) {
      notify(`Comparison failed: ${(err as Error).message}`, 'error');
    } finally {
      setRunning(false);
    }
  };

  const chartData = (lastComparison?.results ?? [])
    .filter((r) => r.available)
    .map((r) => ({
      name: r.method_label,
      category: r.category,
      objective: r.objective_value ?? 0,
      latency: r.avg_latency_ms ?? 0,
      exec_ms: r.execution_time_ms ?? 0,
    }));

  return (
    <>
      <div className="panel">
        <div className="panel-header">
          <div>
            <div className="panel-title">
              <GitCompare size={14} color="#D6E34A" /> Controlled Multi-Solver Benchmark
            </div>
            <div className="panel-subtitle">
              Runs Classical (Greedy, SA, Exact MILP), Quantum-Inspired (SQA/PIMC), and Qiskit Statevector QAOA (when ≤12 qubits) on identical inputs and seed.
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <div className="field" style={{ width: 90 }}>
              <input
                className="input mono"
                type="number"
                value={seed}
                onChange={(e) => setSeed(Number(e.target.value))}
                title="Random seed"
              />
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11.5 }}>
              <input type="checkbox" checked={includeQaoa} onChange={(e) => setIncludeQaoa(e.target.checked)} />
              Include QAOA
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11.5 }}>
              <input type="checkbox" checked={saveRun} onChange={(e) => setSaveRun(e.target.checked)} />
              Archive
            </label>
            <button type="button" className="btn btn-quantum" onClick={handleCompare} disabled={running}>
              {running ? <Loader2 size={14} className="spin" /> : <Play size={14} />}
              {running ? 'Benchmarking…' : 'Run All Solvers'}
            </button>
          </div>
        </div>

        {lastComparison?.experiment_id && (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <span className="badge lime">Saved: {lastComparison.experiment_id}</span>
            <span className="badge">Hash: {lastComparison.reproducibility_hash}</span>
            <a className="btn btn-sm" href={api.exportCsvUrl(lastComparison.experiment_id)} download>
              <Download size={12} /> CSV
            </a>
            <a className="btn btn-sm btn-primary" href={api.exportPdfUrl(lastComparison.experiment_id)} download>
              <FileText size={12} /> PDF Report
            </a>
          </div>
        )}
      </div>

      {!lastComparison ? (
        <div className="panel" style={{ padding: '48px 24px', textAlign: 'center' }}>
          <GitCompare size={30} color="#8152A3" style={{ marginBottom: 10 }} />
          <h3>Execute a Side-by-Side Comparison</h3>
          <p className="panel-subtitle" style={{ marginTop: 6 }}>
            Click <strong>Run All Solvers</strong> above to generate measured objective values, latencies, execution times, and feasibility checks — zero synthetic benchmark placeholders.
          </p>
        </div>
      ) : (
        <>
          <div className="notice amber" style={{ display: 'flex', gap: 9, alignItems: 'flex-start' }}>
            <ShieldAlert size={15} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>{lastComparison.honesty_statement}</div>
          </div>

          <div className="grid-3">
            <div className="panel">
              <div className="panel-header">
                <div className="panel-title">Objective Value (Lower = Better)</div>
              </div>
              <div style={{ width: '100%', height: 220 }}>
                <ResponsiveContainer>
                  <BarChart data={chartData}>
                    <CartesianGrid stroke="#33243B" strokeDasharray="3 3" />
                    <XAxis dataKey="name" stroke="#B7A7C1" fontSize={9.5} angle={-15} textAnchor="end" height={48} interval={0} />
                    <YAxis stroke="#B7A7C1" fontSize={10.5} />
                    <Tooltip contentStyle={{ background: '#170F20', border: '1px solid #493553', fontSize: 11.5 }} />
                    <Bar dataKey="objective">
                      {chartData.map((d, i) => (
                        <Cell key={i} fill={CATEGORY_COLORS[d.category] || '#8152A3'} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="panel">
              <div className="panel-header">
                <div className="panel-title">Avg Access Latency (ms)</div>
              </div>
              <div style={{ width: '100%', height: 220 }}>
                <ResponsiveContainer>
                  <BarChart data={chartData}>
                    <CartesianGrid stroke="#33243B" strokeDasharray="3 3" />
                    <XAxis dataKey="name" stroke="#B7A7C1" fontSize={9.5} angle={-15} textAnchor="end" height={48} interval={0} />
                    <YAxis stroke="#B7A7C1" fontSize={10.5} />
                    <Tooltip contentStyle={{ background: '#170F20', border: '1px solid #493553', fontSize: 11.5 }} />
                    <Bar dataKey="latency" fill="#8152A3" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="panel">
              <div className="panel-header">
                <div className="panel-title">CPU Execution Time (ms)</div>
              </div>
              <div style={{ width: '100%', height: 220 }}>
                <ResponsiveContainer>
                  <BarChart data={chartData}>
                    <CartesianGrid stroke="#33243B" strokeDasharray="3 3" />
                    <XAxis dataKey="name" stroke="#B7A7C1" fontSize={9.5} angle={-15} textAnchor="end" height={48} interval={0} />
                    <YAxis stroke="#B7A7C1" fontSize={10.5} />
                    <Tooltip contentStyle={{ background: '#170F20', border: '1px solid #493553', fontSize: 11.5 }} />
                    <Bar dataKey="exec_ms" fill="#F2B544" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="panel">
            <div className="panel-header">
              <div className="panel-title">Measured Solver Results Table</div>
              <span className="badge">
                Initial Baseline: {lastComparison.initial_evaluation.total_objective.toFixed(2)}
              </span>
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Method</th>
                    <th>Classification</th>
                    <th>Objective</th>
                    <th>vs Baseline</th>
                    <th>Latency (ms)</th>
                    <th>Transfer (TB)</th>
                    <th>Exec (ms)</th>
                    <th>Feasible</th>
                    <th>Apply</th>
                  </tr>
                </thead>
                <tbody>
                  {lastComparison.results.map((r) => (
                    <tr key={r.method}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{r.method_label}</div>
                        <div style={{ fontSize: 10, color: 'var(--text-secondary)' }}>
                          {r.available ? r.execution_mode : r.unavailable_reason}
                        </div>
                      </td>
                      <td>
                        <span
                          className={`badge ${
                            r.category === 'quantum_simulator'
                              ? 'lime'
                              : r.category === 'quantum_inspired'
                              ? 'purple'
                              : 'amber'
                          }`}
                        >
                          {r.category.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="mono">{r.available && r.objective_value != null ? r.objective_value.toFixed(2) : '—'}</td>
                      <td className="mono" style={{ color: 'var(--quantum-lime)' }}>
                        {r.available && r.improvement_vs_initial_pct != null ? `${r.improvement_vs_initial_pct.toFixed(1)}%` : '—'}
                      </td>
                      <td className="mono">{r.available && r.avg_latency_ms != null ? r.avg_latency_ms.toFixed(1) : '—'}</td>
                      <td className="mono">{r.available && r.total_transfer_tb != null ? r.total_transfer_tb.toFixed(0) : '—'}</td>
                      <td className="mono">{r.available && r.execution_time_ms != null ? r.execution_time_ms.toFixed(2) : '—'}</td>
                      <td>
                        {r.available ? (
                          <span className={`badge ${r.feasible ? 'lime' : 'danger'}`}>
                            {r.feasible ? 'YES' : `${r.violation_count} FAIL`}
                          </span>
                        ) : (
                          <span className="badge">N/A</span>
                        )}
                      </td>
                      <td>
                        {r.available && r.assignment ? (
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => applyAssignment(r.assignment!, r.method_label)}
                          >
                            <CheckCircle2 size={12} /> Use
                          </button>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </>
  );
};
