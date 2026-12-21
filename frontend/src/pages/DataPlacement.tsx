import React, { useState } from 'react';
import { Database, Plus, Sliders } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { AccessPattern } from '../types/api';

export const DataPlacement: React.FC = () => {
  const {
    activeScenario,
    weights,
    setWeights,
    activeAssignment,
    activeEvaluation,
    applyAssignment,
    addDataset,
  } = useApp();

  const [newId, setNewId] = useState('DS-NEW-09');
  const [newName, setNewName] = useState('Custom Simulation Slice');
  const [newSize, setNewSize] = useState(25);
  const [newFreq, setNewFreq] = useState(10);
  const [newPattern, setNewPattern] = useState<AccessPattern>('warm');
  const [newRegion, setNewRegion] = useState('EU-Central');

  if (!activeScenario) return null;

  const storageNodes = activeScenario.nodes.filter((n) => n.storage_capacity_tb > 0);
  const regions = Array.from(new Set(activeScenario.nodes.map((n) => n.region)));

  const handleManualMove = (datasetId: string, nodeId: string) => {
    const next = { ...activeAssignment, [datasetId]: [nodeId] };
    applyAssignment(next, 'Manual Placement Override');
  };

  const handleCreateDataset = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newId.trim() || storageNodes.length === 0) return;
    const defaultNode = storageNodes[0].id;
    const profile: Record<string, number> = {};
    const consumers = activeScenario.nodes.filter((n) => n.region === newRegion);
    if (consumers.length > 0) {
      consumers.forEach((c) => (profile[c.id] = 1 / consumers.length));
    } else {
      profile[defaultNode] = 1.0;
    }
    addDataset({
      id: newId.trim().toUpperCase(),
      name: newName.trim() || 'Custom Dataset',
      domain: 'User Scenario',
      size_tb: Math.max(1, Number(newSize)),
      access_frequency: Math.max(1, Number(newFreq)),
      replication_factor: 1,
      preferred_region: newRegion,
      current_nodes: [defaultNode],
      priority: 3,
      access_pattern: newPattern,
      access_profile: profile,
    });
    setNewId(`DS-USR-${Math.floor(10 + Math.random() * 89)}`);
  };

  return (
    <>
      <div className="panel">
        <div className="panel-header">
          <div>
            <div className="panel-title">
              <Sliders size={14} color="#D6E34A" /> Objective Function Weight Configuration
            </div>
            <div className="panel-subtitle mono" style={{ marginTop: 3 }}>
              c<sub>d,n</sub> = α·L<sub>d,n</sub> (latency) + β·T<sub>d,n</sub> (transfer) + γ·S<sub>d,n</sub> (storage/energy) + δ·R<sub>d,n</sub> (region locality)
            </div>
          </div>
          <span className={`badge ${activeEvaluation?.feasible ? 'lime' : 'danger'}`}>
            {activeEvaluation ? `Objective: ${activeEvaluation.total_objective.toFixed(2)}` : 'Evaluating'}
          </span>
        </div>

        <div className="grid-4">
          <div className="field">
            <label>α Access Latency ({weights.alpha_access_latency.toFixed(2)})</label>
            <input
              type="range"
              min={0}
              max={3}
              step={0.1}
              value={weights.alpha_access_latency}
              onChange={(e) => setWeights({ ...weights, alpha_access_latency: Number(e.target.value) })}
            />
          </div>
          <div className="field">
            <label>β Transfer Cost ({weights.beta_transfer_cost.toFixed(2)})</label>
            <input
              type="range"
              min={0}
              max={3}
              step={0.1}
              value={weights.beta_transfer_cost}
              onChange={(e) => setWeights({ ...weights, beta_transfer_cost: Number(e.target.value) })}
            />
          </div>
          <div className="field">
            <label>γ Storage & Energy ({weights.gamma_storage_cost.toFixed(2)})</label>
            <input
              type="range"
              min={0}
              max={3}
              step={0.1}
              value={weights.gamma_storage_cost}
              onChange={(e) => setWeights({ ...weights, gamma_storage_cost: Number(e.target.value) })}
            />
          </div>
          <div className="field">
            <label>δ Locality Penalty ({weights.delta_locality_bonus.toFixed(2)})</label>
            <input
              type="range"
              min={0}
              max={3}
              step={0.1}
              value={weights.delta_locality_bonus}
              onChange={(e) => setWeights({ ...weights, delta_locality_bonus: Number(e.target.value) })}
            />
          </div>
        </div>

        {activeEvaluation && (
          <div className="metric-strip" style={{ marginTop: 14 }}>
            <div className="metric-cell">
              <span className="metric-label">Latency Term</span>
              <span className="metric-value">{activeEvaluation.access_latency_cost.toFixed(2)}</span>
            </div>
            <div className="metric-cell">
              <span className="metric-label">Transfer Term</span>
              <span className="metric-value amber">{activeEvaluation.transfer_cost.toFixed(2)}</span>
            </div>
            <div className="metric-cell">
              <span className="metric-label">Storage/Energy Term</span>
              <span className="metric-value purple">{activeEvaluation.storage_energy_cost.toFixed(2)}</span>
            </div>
            <div className="metric-cell">
              <span className="metric-label">Locality Penalty</span>
              <span className="metric-value">{activeEvaluation.locality_penalty.toFixed(2)}</span>
            </div>
            <div className="metric-cell">
              <span className="metric-label">Est. Avg Latency</span>
              <span className="metric-value lime">{activeEvaluation.estimated_avg_latency_ms.toFixed(1)} ms</span>
            </div>
          </div>
        )}
      </div>

      <div className="grid-asymmetric-lg">
        <div className="panel">
          <div className="panel-header">
            <div className="panel-title">
              <Database size={14} color="#C29BE0" /> Dataset Placement Matrix
            </div>
            <span className="badge purple">{activeScenario.datasets.length} Datasets</span>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Dataset ID</th>
                  <th>Size (TB)</th>
                  <th>Freq (r/h)</th>
                  <th>Pattern</th>
                  <th>Preferred</th>
                  <th>Initial Node</th>
                  <th>Active Target</th>
                </tr>
              </thead>
              <tbody>
                {activeScenario.datasets.map((ds) => {
                  const cur = (activeAssignment[ds.id] ?? [])[0] ?? '';
                  return (
                    <tr key={ds.id}>
                      <td>
                        <div className="mono" style={{ fontWeight: 600 }}>{ds.id}</div>
                        <div style={{ fontSize: 10.5, color: 'var(--text-secondary)' }}>{ds.name}</div>
                      </td>
                      <td className="mono">{ds.size_tb}</td>
                      <td className="mono">{ds.access_frequency}</td>
                      <td>
                        <span className={`badge ${ds.access_pattern === 'hot' ? 'amber' : ds.access_pattern === 'warm' ? 'purple' : ''}`}>
                          {ds.access_pattern}
                        </span>
                      </td>
                      <td className="mono">{ds.preferred_region || 'Any'}</td>
                      <td className="mono" style={{ color: 'var(--text-secondary)' }}>
                        {ds.current_nodes.join(', ') || '—'}
                      </td>
                      <td>
                        <select
                          className="select mono"
                          style={{ minWidth: 125 }}
                          value={cur}
                          onChange={(e) => handleManualMove(ds.id, e.target.value)}
                        >
                          {storageNodes.map((n) => (
                            <option key={n.id} value={n.id} disabled={!n.online}>
                              {n.id} {!n.online ? '(OFF)' : ''}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="panel">
            <div className="panel-header">
              <div className="panel-title">Storage Capacity Utilization</div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {storageNodes.map((n) => {
                const util = activeEvaluation?.capacity_utilization_pct[n.id] ?? 0;
                return (
                  <div key={n.id}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, marginBottom: 4 }}>
                      <span className="mono">
                        {n.id} {!n.online && <span style={{ color: 'var(--danger)' }}>(OFF)</span>}
                      </span>
                      <span className="mono">
                        {util.toFixed(1)}% of {n.storage_capacity_tb} TB
                      </span>
                    </div>
                    <div className="util-track">
                      <div
                        className={`util-fill ${util > 99 ? 'danger' : util > 80 ? 'amber' : 'lime'}`}
                        style={{ width: `${Math.min(100, util)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <form className="panel" onSubmit={handleCreateDataset}>
            <div className="panel-header">
              <div className="panel-title">
                <Plus size={14} color="#D6E34A" /> Add Custom Scientific Dataset
              </div>
            </div>
            <div className="grid-2" style={{ gap: 8 }}>
              <div className="field">
                <label>Dataset ID</label>
                <input className="input mono" value={newId} onChange={(e) => setNewId(e.target.value)} required />
              </div>
              <div className="field">
                <label>Size (TB)</label>
                <input className="input mono" type="number" min={1} max={250} value={newSize} onChange={(e) => setNewSize(Number(e.target.value))} />
              </div>
              <div className="field" style={{ gridColumn: '1 / -1' }}>
                <label>Name / Description</label>
                <input className="input" value={newName} onChange={(e) => setNewName(e.target.value)} />
              </div>
              <div className="field">
                <label>Access Freq (/hr)</label>
                <input className="input mono" type="number" min={1} max={100} value={newFreq} onChange={(e) => setNewFreq(Number(e.target.value))} />
              </div>
              <div className="field">
                <label>Access Pattern</label>
                <select className="select" value={newPattern} onChange={(e) => setNewPattern(e.target.value as AccessPattern)}>
                  <option value="hot">hot</option>
                  <option value="warm">warm</option>
                  <option value="cold">cold</option>
                </select>
              </div>
              <div className="field" style={{ gridColumn: '1 / -1' }}>
                <label>Preferred Region</label>
                <select className="select" value={newRegion} onChange={(e) => setNewRegion(e.target.value)}>
                  {regions.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </div>
            </div>
            <button type="submit" className="btn btn-primary" style={{ width: '100%', marginTop: 12 }}>
              <Plus size={13} /> Add Dataset to Scenario
            </button>
          </form>
        </div>
      </div>
    </>
  );
};
