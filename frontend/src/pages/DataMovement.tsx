import React, { useState } from 'react';
import { Route, AlertTriangle } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { NetworkTopology2D } from '../visualizations/NetworkTopology2D';

export const DataMovement: React.FC = () => {
  const {
    activeScenario,
    activeEvaluation,
    activeMovement,
    activePlacementSource,
    selectedNodeId,
    setSelectedNodeId,
  } = useApp();

  const [selectedLegIdx, setSelectedLegIdx] = useState<number | null>(0);

  if (!activeScenario || !activeMovement) return null;

  const activePath =
    selectedLegIdx !== null && activeMovement.transfers[selectedLegIdx]
      ? activeMovement.transfers[selectedLegIdx].path
      : [];

  return (
    <>
      <section className="metric-strip">
        <div className="metric-cell">
          <span className="metric-label">Total Migration Volume</span>
          <span className="metric-value lime">{activeMovement.total_transfer_tb.toFixed(1)} TB</span>
          <span className="metric-meta">{activeMovement.transfers.length} transfer leg(s)</span>
        </div>
        <div className="metric-cell">
          <span className="metric-label">Estimated Transfer Cost</span>
          <span className="metric-value amber">${activeMovement.total_transfer_cost.toFixed(2)}</span>
          <span className="metric-meta">Source → {activePlacementSource}</span>
        </div>
        <div className="metric-cell">
          <span className="metric-label">Aggregate Duration</span>
          <span className="metric-value">
            {(activeMovement.total_estimated_duration_sec / 60).toFixed(1)} min
          </span>
          <span className="metric-meta">{activeMovement.total_estimated_duration_sec.toFixed(0)} sec sequential</span>
        </div>
        <div className="metric-cell">
          <span className="metric-label">Mean Hop Count</span>
          <span className="metric-value purple">{activeMovement.mean_hop_count.toFixed(2)}</span>
        </div>
        <div className="metric-cell">
          <span className="metric-label">Congested Links</span>
          <span className={`metric-value ${activeMovement.congested_links.length > 0 ? 'amber' : 'lime'}`}>
            {activeMovement.congested_links.length}
          </span>
          <span className="metric-meta">
            {activeMovement.congested_links.join(', ') || 'No bottlenecks'}
          </span>
        </div>
      </section>

      {activeMovement.unreachable_transfers.length > 0 && (
        <div className="notice danger" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <AlertTriangle size={15} />
          <div>
            <strong>Unreachable transfers:</strong> {activeMovement.unreachable_transfers.join(' | ')}
          </div>
        </div>
      )}

      <div className="panel">
        <div className="panel-header">
          <div>
            <div className="panel-title">
              <Route size={14} color="#D6E34A" /> Shortest-Path Route Visualization (Dijkstra Cost Metric)
            </div>
            <div className="panel-subtitle">Click a transfer leg below to highlight its exact multi-hop route.</div>
          </div>
          {activePath.length > 0 && <span className="badge lime">{activePath.join(' → ')}</span>}
        </div>
        <NetworkTopology2D
          scenario={activeScenario}
          selectedNodeId={selectedNodeId}
          onSelectNode={setSelectedNodeId}
          utilizationPct={activeEvaluation?.capacity_utilization_pct}
          movement={activeMovement}
          highlightedPath={activePath}
          height={330}
        />
      </div>

      <div className="panel">
        <div className="panel-header">
          <div className="panel-title">Transfer Legs Breakdown</div>
        </div>
        {activeMovement.transfers.length === 0 ? (
          <div className="notice lime">
            Zero migrations required — active placement matches initial dataset locations. Run an optimizer in Classical or Quantum Lab and click <strong>Apply to Network</strong> to inspect migration paths.
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Dataset</th>
                  <th>Source → Target</th>
                  <th>Route Path</th>
                  <th>Size</th>
                  <th>Bottleneck</th>
                  <th>Duration</th>
                  <th>Cost</th>
                  <th>Locality Δ</th>
                </tr>
              </thead>
              <tbody>
                {activeMovement.transfers.map((leg, i) => (
                  <tr
                    key={`${leg.dataset_id}-${leg.target_node}`}
                    onClick={() => setSelectedLegIdx(i)}
                    style={{
                      cursor: 'pointer',
                      background: selectedLegIdx === i ? 'rgba(66, 32, 82, 0.55)' : undefined,
                    }}
                  >
                    <td className="mono" style={{ fontWeight: 600 }}>{leg.dataset_id}</td>
                    <td className="mono">{leg.source_node} → {leg.target_node}</td>
                    <td className="mono" style={{ color: 'var(--quantum-lime)' }}>{leg.path.join(' → ')}</td>
                    <td className="mono">{leg.size_tb} TB</td>
                    <td className="mono">{leg.bottleneck_bandwidth_gbps} Gbps</td>
                    <td className="mono">{(leg.estimated_duration_sec / 60).toFixed(1)} min</td>
                    <td className="mono">${leg.transfer_cost.toFixed(2)}</td>
                    <td className="mono" style={{ color: leg.locality_gain_ms >= 0 ? 'var(--quantum-lime)' : 'var(--signal-amber)' }}>
                      {leg.locality_gain_ms >= 0 ? `-${leg.locality_gain_ms.toFixed(1)} ms` : `+${Math.abs(leg.locality_gain_ms).toFixed(1)} ms`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
};
