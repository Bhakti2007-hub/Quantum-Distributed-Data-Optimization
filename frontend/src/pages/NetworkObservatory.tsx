import React, { useState } from 'react';
import { Power, Radio, Layers, Box } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { NetworkObservatory3D } from '../visualizations/NetworkObservatory3D';
import { NetworkTopology2D } from '../visualizations/NetworkTopology2D';

export const NetworkObservatory: React.FC = () => {
  const {
    activeScenario,
    activeEvaluation,
    activeMovement,
    activeAssignment,
    selectedNodeId,
    setSelectedNodeId,
    toggleNodeOnline,
    toggleLinkActive,
    updateNodeCapacity,
  } = useApp();

  const [viewMode, setViewMode] = useState<'3d' | '2d'>('3d');
  const [highlightedLegIdx, setHighlightedLegIdx] = useState<number | null>(null);

  if (!activeScenario) return null;

  const selectedNode =
    activeScenario.nodes.find((n) => n.id === selectedNodeId) ?? activeScenario.nodes[0];

  const datasetsOnSelected = activeScenario.datasets.filter((ds) =>
    (activeAssignment[ds.id] ?? []).includes(selectedNode.id)
  );
  const usedOnSelected = datasetsOnSelected.reduce((sum, ds) => sum + ds.size_tb, 0);
  const utilSelected = activeEvaluation?.capacity_utilization_pct[selectedNode.id] ?? 0;

  const highlightedPath =
    highlightedLegIdx !== null && activeMovement?.transfers[highlightedLegIdx]
      ? activeMovement.transfers[highlightedLegIdx].path
      : [];

  return (
    <>
      <div className="grid-asymmetric-lg">
        <div className="panel">
          <div className="panel-header">
            <div>
              <div className="panel-title">Interactive Topology — {activeScenario.id}</div>
              <div className="panel-subtitle">
                Click nodes to inspect resources or toggle availability. Changes dynamically recalculate Dijkstra routes & objective costs.
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className={`btn btn-sm ${viewMode === '3d' ? 'btn-quantum' : ''}`}
                onClick={() => setViewMode('3d')}
              >
                <Box size={13} /> 3D WebGL
              </button>
              <button
                type="button"
                className={`btn btn-sm ${viewMode === '2d' ? 'btn-quantum' : ''}`}
                onClick={() => setViewMode('2d')}
              >
                <Layers size={13} /> 2D Schematic
              </button>
            </div>
          </div>

          {viewMode === '3d' ? (
            <NetworkObservatory3D
              scenario={activeScenario}
              selectedNodeId={selectedNode.id}
              onSelectNode={setSelectedNodeId}
              utilizationPct={activeEvaluation?.capacity_utilization_pct}
              movement={activeMovement}
              highlightedPath={highlightedPath}
              height={440}
            />
          ) : (
            <NetworkTopology2D
              scenario={activeScenario}
              selectedNodeId={selectedNode.id}
              onSelectNode={setSelectedNodeId}
              utilizationPct={activeEvaluation?.capacity_utilization_pct}
              movement={activeMovement}
              highlightedPath={highlightedPath}
              height={440}
            />
          )}

          {activeMovement && activeMovement.transfers.length > 0 && (
            <div style={{ marginTop: 12 }}>
              <div className="mono" style={{ fontSize: 10, color: 'var(--text-secondary)', marginBottom: 6, textTransform: 'uppercase' }}>
                Highlight Active Transfer Route
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                <button
                  type="button"
                  className={`btn btn-sm ${highlightedLegIdx === null ? 'btn-primary' : ''}`}
                  onClick={() => setHighlightedLegIdx(null)}
                >
                  All Routes
                </button>
                {activeMovement.transfers.map((leg, i) => (
                  <button
                    key={`${leg.dataset_id}-${i}`}
                    type="button"
                    className={`btn btn-sm ${highlightedLegIdx === i ? 'btn-quantum' : ''}`}
                    onClick={() => setHighlightedLegIdx(i)}
                  >
                    {leg.dataset_id}: {leg.path.join(' → ')}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="panel">
            <div className="panel-header">
              <div>
                <div className="panel-title">{selectedNode.id}</div>
                <div className="panel-subtitle">{selectedNode.name}</div>
              </div>
              <span className={`badge ${selectedNode.online ? 'lime' : 'danger'}`}>
                {selectedNode.online ? 'ONLINE' : 'OFFLINE'}
              </span>
            </div>

            <div className="grid-2" style={{ gap: 8, marginBottom: 12 }}>
              <div className="panel panel-tight" style={{ background: 'var(--bg-canvas)' }}>
                <div className="metric-label">Role / Tier</div>
                <div className="mono" style={{ fontSize: 12.5, marginTop: 2 }}>
                  {selectedNode.role.toUpperCase()} · {selectedNode.tier}
                </div>
              </div>
              <div className="panel panel-tight" style={{ background: 'var(--bg-canvas)' }}>
                <div className="metric-label">Region</div>
                <div className="mono" style={{ fontSize: 12.5, marginTop: 2 }}>
                  {selectedNode.region}
                </div>
              </div>
              <div className="panel panel-tight" style={{ background: 'var(--bg-canvas)' }}>
                <div className="metric-label">Compute / RAM</div>
                <div className="mono" style={{ fontSize: 12.5, marginTop: 2 }}>
                  {selectedNode.compute_cores}c / {selectedNode.memory_gb}GB
                </div>
              </div>
              <div className="panel panel-tight" style={{ background: 'var(--bg-canvas)' }}>
                <div className="metric-label">Energy / Cost</div>
                <div className="mono" style={{ fontSize: 12.5, marginTop: 2 }}>
                  {selectedNode.energy_per_tb_kwh} kWh · ${selectedNode.storage_cost_per_tb}/TB
                </div>
              </div>
            </div>

            {selectedNode.storage_capacity_tb > 0 && (
              <div style={{ marginBottom: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, marginBottom: 5 }}>
                  <span>Storage Utilization</span>
                  <span className="mono">
                    {usedOnSelected.toFixed(1)} / {selectedNode.storage_capacity_tb.toFixed(0)} TB ({utilSelected.toFixed(1)}%)
                  </span>
                </div>
                <div className="util-track">
                  <div
                    className={`util-fill ${utilSelected > 99 ? 'danger' : utilSelected > 80 ? 'amber' : 'lime'}`}
                    style={{ width: `${Math.min(100, utilSelected)}%` }}
                  />
                </div>
                <div className="field" style={{ marginTop: 10 }}>
                  <label htmlFor="cap-slider">Adjust Storage Capacity (TB)</label>
                  <input
                    id="cap-slider"
                    type="range"
                    min={40}
                    max={500}
                    step={5}
                    value={selectedNode.storage_capacity_tb}
                    onChange={(e) => updateNodeCapacity(selectedNode.id, Number(e.target.value))}
                  />
                </div>
              </div>
            )}

            <button
              type="button"
              className={`btn ${selectedNode.online ? 'btn-danger' : 'btn-quantum'}`}
              style={{ width: '100%' }}
              onClick={() => toggleNodeOnline(selectedNode.id)}
            >
              <Power size={14} />
              {selectedNode.online ? `Take ${selectedNode.id} Offline` : `Bring ${selectedNode.id} Online`}
            </button>

            <div style={{ marginTop: 12 }}>
              <div className="metric-label" style={{ marginBottom: 6 }}>
                Datasets Hosted on {selectedNode.id} ({datasetsOnSelected.length})
              </div>
              {datasetsOnSelected.length === 0 ? (
                <div className="panel-subtitle">No datasets currently assigned to this node.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  {datasetsOnSelected.map((ds) => (
                    <div
                      key={ds.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        padding: '5px 8px',
                        background: 'var(--bg-canvas)',
                        border: '1px solid var(--border-subtle)',
                        fontSize: 11.5,
                      }}
                    >
                      <span className="mono">{ds.id}</span>
                      <span className="mono" style={{ color: 'var(--quantum-lime)' }}>
                        {ds.size_tb} TB · {ds.access_pattern}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="panel">
            <div className="panel-header">
              <div className="panel-title">
                <Radio size={13} color="#F2B544" /> Constraint Check
              </div>
              <span className={`badge ${activeEvaluation?.feasible ? 'lime' : 'danger'}`}>
                {activeEvaluation?.feasible ? 'OK' : 'VIOLATED'}
              </span>
            </div>
            {activeEvaluation && activeEvaluation.constraint_violations.length > 0 ? (
              <div style={{ fontSize: 11.5, color: '#F29BA2' }}>
                {activeEvaluation.constraint_violations.map((v, i) => (
                  <div key={i} style={{ marginBottom: 3 }}>• {v}</div>
                ))}
              </div>
            ) : (
              <div className="panel-subtitle">All active storage and reachability constraints satisfied.</div>
            )}
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="panel-header">
          <div className="panel-title">Network Links & WAN Constraints</div>
          <span className="badge purple">{activeScenario.links.length} Edges</span>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Link ID</th>
                <th>Source</th>
                <th>Target</th>
                <th>Bandwidth</th>
                <th>Latency</th>
                <th>Cost / GB</th>
                <th>Base Util</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {activeScenario.links.map((lnk) => {
                const congested = activeMovement?.congested_links?.includes(lnk.id);
                return (
                  <tr key={lnk.id}>
                    <td className="mono">{lnk.id}</td>
                    <td className="mono">{lnk.source}</td>
                    <td className="mono">{lnk.target}</td>
                    <td className="mono">{lnk.bandwidth_gbps} Gbps</td>
                    <td className="mono">{lnk.latency_ms} ms</td>
                    <td className="mono">${lnk.cost_per_gb.toFixed(3)}</td>
                    <td className="mono" style={{ color: congested ? 'var(--signal-amber)' : undefined }}>
                      {lnk.utilization_pct}% {congested ? '⚠' : ''}
                    </td>
                    <td>
                      <span className={`badge ${lnk.active ? 'lime' : 'danger'}`}>
                        {lnk.active ? 'Active' : 'Disabled'}
                      </span>
                    </td>
                    <td>
                      <button type="button" className="btn btn-sm" onClick={() => toggleLinkActive(lnk.id)}>
                        {lnk.active ? 'Disable' : 'Enable'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
};
