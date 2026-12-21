import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Atom, Cpu, Database, Network, ShieldAlert } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { NetworkTopology2D } from '../visualizations/NetworkTopology2D';

export const MissionControl: React.FC = () => {
  const {
    health,
    activeScenario,
    activeEvaluation,
    baselineEvaluation,
    activeMovement,
    lastClassical,
    lastQuantum,
    lastComparison,
    selectedNodeId,
    setSelectedNodeId,
  } = useApp();

  const stats = useMemo(() => {
    if (!activeScenario) return null;
    const storageNodes = activeScenario.nodes.filter((n) => n.storage_capacity_tb > 0);
    const totalCap = storageNodes.reduce((s, n) => s + n.storage_capacity_tb, 0);
    const totalData = activeScenario.datasets.reduce((s, d) => s + d.size_tb, 0);
    const onlineNodes = activeScenario.nodes.filter((n) => n.online).length;
    const qubits = activeScenario.datasets.length * storageNodes.length;
    return {
      storageNodes: storageNodes.length,
      totalCap,
      totalData,
      onlineNodes,
      totalNodes: activeScenario.nodes.length,
      activeLinks: activeScenario.links.filter((l) => l.active).length,
      totalLinks: activeScenario.links.length,
      qubits,
      qaoaEligible: health ? qubits <= health.max_qaoa_qubits : qubits <= 12,
    };
  }, [activeScenario, health]);

  if (!activeScenario || !stats) {
    return (
      <div className="panel">
        <div className="panel-title">Connecting to QGridOpt Backend…</div>
        <p className="panel-subtitle" style={{ marginTop: 8 }}>
          Ensure FastAPI is running on <code className="mono">http://127.0.0.1:8010</code> and refresh.
        </p>
      </div>
    );
  }

  const objDelta =
    baselineEvaluation && activeEvaluation && baselineEvaluation.total_objective > 0
      ? ((baselineEvaluation.total_objective - activeEvaluation.total_objective) /
          baselineEvaluation.total_objective) *
        100
      : 0;

  return (
    <>
      <div className="notice amber" style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
        <ShieldAlert size={16} style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          <strong>Independent Academic Research Platform.</strong> Inspired by distributed scientific grid optimization research
          (<a href="https://quantum.cern/quantum-optimisation-grid-computing" target="_blank" rel="noreferrer">quantum.cern reference</a>).
          Not affiliated with CERN; all scenarios shown are <strong>synthetic benchmarks</strong>. Quantum-inspired solvers run
          classically on CPU and QAOA uses Qiskit&apos;s noiseless local <code className="mono">Statevector</code> simulator — never physical quantum hardware.
        </div>
      </div>

      <section className="metric-strip">
        <div className="metric-cell">
          <span className="metric-label">Current Objective</span>
          <span className="metric-value lime">
            {activeEvaluation ? activeEvaluation.total_objective.toFixed(2) : '—'}
          </span>
          <span className="metric-meta">
            {objDelta > 0.01
              ? `↓ ${objDelta.toFixed(1)}% vs baseline`
              : objDelta < -0.01
              ? `↑ ${Math.abs(objDelta).toFixed(1)}% vs baseline`
              : 'Matches initial baseline'}
          </span>
        </div>
        <div className="metric-cell">
          <span className="metric-label">Nodes Online</span>
          <span className="metric-value">
            {stats.onlineNodes}/{stats.totalNodes}
          </span>
          <span className="metric-meta">
            {stats.activeLinks}/{stats.totalLinks} active links
          </span>
        </div>
        <div className="metric-cell">
          <span className="metric-label">Storage Load</span>
          <span className="metric-value purple">
            {stats.totalData.toFixed(0)}/{stats.totalCap.toFixed(0)} TB
          </span>
          <span className="metric-meta">
            Mean util: {activeEvaluation ? `${activeEvaluation.mean_utilization_pct.toFixed(1)}%` : '—'}
          </span>
        </div>
        <div className="metric-cell">
          <span className="metric-label">QUBO Size (D×N)</span>
          <span className={`metric-value ${stats.qaoaEligible ? 'lime' : 'amber'}`}>
            {stats.qubits} q
          </span>
          <span className="metric-meta">
            {stats.qaoaEligible
              ? `QAOA simulator ready (≤${health?.max_qaoa_qubits ?? 12}q)`
              : `Exceeds local QAOA limit (SQA/MILP ready)`}
          </span>
        </div>
        <div className="metric-cell">
          <span className="metric-label">Avg Access Latency</span>
          <span className="metric-value">
            {activeEvaluation ? `${activeEvaluation.estimated_avg_latency_ms.toFixed(1)} ms` : '—'}
          </span>
          <span className="metric-meta">
            Transfer queue: {activeMovement ? `${activeMovement.total_transfer_tb.toFixed(0)} TB` : '0 TB'}
          </span>
        </div>
      </section>

      <div className="grid-asymmetric-lg">
        <div className="panel">
          <div className="panel-header">
            <div>
              <div className="panel-title">
                <Network size={14} color="#D6E34A" />
                Live Topology Snapshot — {activeScenario.name}
              </div>
              <div className="panel-subtitle">{activeScenario.description}</div>
            </div>
            <Link to="/network" className="btn btn-sm">
              Open 3D Observatory <ArrowRight size={12} />
            </Link>
          </div>
          <NetworkTopology2D
            scenario={activeScenario}
            selectedNodeId={selectedNodeId}
            onSelectNode={setSelectedNodeId}
            utilizationPct={activeEvaluation?.capacity_utilization_pct}
            movement={activeMovement}
            height={330}
          />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="panel">
            <div className="panel-header">
              <div className="panel-title">Optimization Workflow</div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <Link to="/placement" className="btn" style={{ justifyContent: 'space-between' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Database size={14} color="#C29BE0" /> 1. Configure Objective & Datasets
                </span>
                <ArrowRight size={13} />
              </Link>
              <Link to="/classical" className="btn" style={{ justifyContent: 'space-between' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Cpu size={14} color="#F2B544" /> 2. Run Classical Baseline (MILP / SA)
                </span>
                <ArrowRight size={13} />
              </Link>
              <Link to="/quantum" className="btn btn-quantum" style={{ justifyContent: 'space-between' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Atom size={14} /> 3. Launch Quantum Lab (QUBO / SQA / QAOA)
                </span>
                <ArrowRight size={13} />
              </Link>
              <Link to="/performance" className="btn btn-primary" style={{ justifyContent: 'space-between' }}>
                <span>4. Compare All Solvers & Export PDF</span>
                <ArrowRight size={13} />
              </Link>
            </div>
          </div>

          <div className="panel">
            <div className="panel-header">
              <div className="panel-title">Recent Session Results</div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: 6 }}>
                <span style={{ color: 'var(--text-secondary)' }}>Classical Run</span>
                <span className="mono">
                  {lastClassical
                    ? `${lastClassical.method.toUpperCase()} · ${lastClassical.optimized_evaluation.total_objective.toFixed(2)}`
                    : 'Not executed yet'}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: 6 }}>
                <span style={{ color: 'var(--text-secondary)' }}>Quantum / SQA Run</span>
                <span className="mono" style={{ color: lastQuantum ? 'var(--quantum-lime)' : undefined }}>
                  {lastQuantum
                    ? `${lastQuantum.method.toUpperCase()} · ${lastQuantum.optimized_evaluation.total_objective.toFixed(2)}`
                    : 'Not executed yet'}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Full Comparison</span>
                <span className="mono">
                  {lastComparison
                    ? `${lastComparison.results.filter((r) => r.available).length} solvers · ${lastComparison.reproducibility_hash.slice(0, 8)}`
                    : 'Pending run'}
                </span>
              </div>
            </div>
          </div>

          <div className="panel">
            <div className="panel-header">
              <div className="panel-title">Active Constraint Status</div>
              <span className={`badge ${activeEvaluation?.feasible ? 'lime' : 'danger'}`}>
                {activeEvaluation?.feasible ? 'Feasible' : `${activeEvaluation?.violation_count ?? 0} Violation(s)`}
              </span>
            </div>
            {activeEvaluation && activeEvaluation.constraint_violations.length > 0 ? (
              <ul style={{ margin: 0, paddingLeft: 16, fontSize: 11.5, color: '#F29BA2' }}>
                {activeEvaluation.constraint_violations.slice(0, 5).map((v, i) => (
                  <li key={i}>{v}</li>
                ))}
              </ul>
            ) : (
              <p className="panel-subtitle" style={{ margin: 0 }}>
                All storage capacity, replication factor, and node availability constraints are satisfied.
              </p>
            )}
          </div>
        </div>
      </div>
    </>
  );
};
