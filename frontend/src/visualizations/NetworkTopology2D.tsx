import React, { useMemo } from 'react';
import type { MovementAnalysisResponse, Scenario } from '../types/api';

interface Props {
  scenario: Scenario;
  selectedNodeId: string | null;
  onSelectNode: (nodeId: string) => void;
  utilizationPct?: Record<string, number>;
  movement?: MovementAnalysisResponse | null;
  highlightedPath?: string[];
  height?: number;
}

/**
 * High-precision 2D SVG topology diagram synchronized with the live scenario state.
 */
export const NetworkTopology2D: React.FC<Props> = ({
  scenario,
  selectedNodeId,
  onSelectNode,
  utilizationPct = {},
  movement,
  highlightedPath = [],
  height = 380,
}) => {
  const { nodeCoords, viewBox } = useMemo(() => {
    const xs = scenario.nodes.map((n) => n.position.x);
    const zs = scenario.nodes.map((n) => n.position.z);
    const minX = Math.min(...xs, -5);
    const maxX = Math.max(...xs, 5);
    const minZ = Math.min(...zs, -5);
    const maxZ = Math.max(...zs, 5);
    const padX = 95;
    const padY = 65;
    const W = 760;
    const H = 380;
    const coords: Record<string, { x: number; y: number }> = {};
    for (const n of scenario.nodes) {
      const nx = ((n.position.x - minX) / Math.max(maxX - minX, 1)) * (W - padX * 2) + padX;
      const ny = ((n.position.z - minZ) / Math.max(maxZ - minZ, 1)) * (H - padY * 2) + padY;
      coords[n.id] = { x: nx, y: ny };
    }
    return { nodeCoords: coords, viewBox: `0 0 ${W} ${H}` };
  }, [scenario]);

  const pathEdges = useMemo(() => {
    const s = new Set<string>();
    for (let i = 0; i < highlightedPath.length - 1; i++) {
      s.add(`${highlightedPath[i]}|${highlightedPath[i + 1]}`);
      s.add(`${highlightedPath[i + 1]}|${highlightedPath[i]}`);
    }
    return s;
  }, [highlightedPath]);

  const activeTransferEdges = useMemo(() => {
    const s = new Set<string>();
    for (const t of movement?.transfers ?? []) {
      for (let i = 0; i < t.path.length - 1; i++) {
        s.add(`${t.path[i]}|${t.path[i + 1]}`);
        s.add(`${t.path[i + 1]}|${t.path[i]}`);
      }
    }
    return s;
  }, [movement]);

  return (
    <div style={{ border: '1px solid var(--border)', borderRadius: 3, background: '#130C1A', overflow: 'hidden' }}>
      <svg viewBox={viewBox} style={{ width: '100%', height, display: 'block' }}>
        <defs>
          <pattern id="orchidGrid" width="38" height="38" patternUnits="userSpaceOnUse">
            <path d="M 38 0 L 0 0 0 38" fill="none" stroke="#241930" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width="760" height="380" fill="url(#orchidGrid)" />

        {/* Edges */}
        {scenario.links.map((link) => {
          const a = nodeCoords[link.source];
          const b = nodeCoords[link.target];
          if (!a || !b) return null;
          const srcOn = scenario.nodes.find((n) => n.id === link.source)?.online ?? false;
          const dstOn = scenario.nodes.find((n) => n.id === link.target)?.online ?? false;
          const online = link.active && srcOn && dstOn;
          const key = `${link.source}|${link.target}`;
          const isPath = pathEdges.has(key);
          const hasTransfer = activeTransferEdges.has(key);
          const congested = movement?.congested_links?.includes(link.id);
          const mx = (a.x + b.x) / 2;
          const my = (a.y + b.y) / 2;

          return (
            <g key={link.id}>
              <line
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke={
                  !online
                    ? '#49303B'
                    : isPath
                    ? '#D6E34A'
                    : congested
                    ? '#F2B544'
                    : hasTransfer
                    ? '#9E6AC4'
                    : '#5A3E6D'
                }
                strokeWidth={isPath ? 2.8 : hasTransfer ? 2 : 1.3}
                strokeDasharray={!online ? '4 5' : undefined}
              />
              {online && (hasTransfer || isPath) && (
                <line
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={isPath ? '#D6E34A' : '#F2B544'}
                  strokeWidth={1.6}
                  className="flow-edge"
                />
              )}
              <rect
                x={mx - 32}
                y={my - 9}
                width="64"
                height="16"
                rx="2"
                fill="#170F20"
                stroke="#3A2847"
                strokeWidth="0.7"
              />
              <text
                x={mx}
                y={my + 2.5}
                textAnchor="middle"
                fill={congested ? '#F2B544' : '#B7A7C1'}
                fontSize="8.5"
                fontFamily="IBM Plex Mono, monospace"
              >
                {link.bandwidth_gbps}G·{link.latency_ms}ms
              </text>
            </g>
          );
        })}

        {/* Nodes */}
        {scenario.nodes.map((node) => {
          const p = nodeCoords[node.id];
          if (!p) return null;
          const isSel = node.id === selectedNodeId;
          const util = utilizationPct[node.id] ?? 0;
          const fill = !node.online
            ? '#332028'
            : node.role === 'datacenter'
            ? '#2F2B1D'
            : node.role === 'compute'
            ? '#332518'
            : '#2A1D38';
          const stroke = !node.online
            ? '#E06C75'
            : isSel
            ? '#D6E34A'
            : node.role === 'datacenter'
            ? '#D6E34A'
            : node.role === 'compute'
            ? '#F2B544'
            : '#8152A3';

          return (
            <g
              key={node.id}
              transform={`translate(${p.x}, ${p.y})`}
              onClick={() => onSelectNode(node.id)}
              style={{ cursor: 'pointer' }}
            >
              <rect
                x="-46"
                y="-24"
                width="92"
                height="48"
                rx="3"
                fill={fill}
                stroke={stroke}
                strokeWidth={isSel ? 2.2 : 1.3}
              />
              <text
                x="0"
                y="-6"
                textAnchor="middle"
                fill={node.online ? '#F3EDF7' : '#F29BA2'}
                fontSize="10"
                fontWeight="600"
                fontFamily="IBM Plex Mono, monospace"
              >
                {node.id}
              </text>
              <text
                x="0"
                y="7"
                textAnchor="middle"
                fill="#B7A7C1"
                fontSize="8.5"
                fontFamily="IBM Plex Mono, monospace"
              >
                {node.storage_capacity_tb > 0 ? `${util.toFixed(0)}% / ${node.storage_capacity_tb}T` : `${node.compute_cores} cores`}
              </text>
              {node.storage_capacity_tb > 0 && (
                <>
                  <rect x="-36" y="13" width="72" height="4" fill="#170F20" rx="1" />
                  <rect
                    x="-36"
                    y="13"
                    width={Math.min(72, (Math.max(0, util) / 100) * 72)}
                    height="4"
                    fill={util > 95 ? '#E06C75' : util > 75 ? '#F2B544' : '#D6E34A'}
                    rx="1"
                  />
                </>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
};
