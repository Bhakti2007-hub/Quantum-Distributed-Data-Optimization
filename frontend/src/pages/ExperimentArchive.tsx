import React, { useCallback, useEffect, useState } from 'react';
import { Archive, Download, FileText, RefreshCw, Trash2, Eye } from 'lucide-react';
import { api } from '../services/api';
import { useApp } from '../context/AppContext';
import type { ExperimentListItem } from '../types/api';

export const ExperimentArchive: React.FC = () => {
  const { notify } = useApp();
  const [items, setItems] = useState<ExperimentListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [inspected, setInspected] = useState<Record<string, unknown> | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await api.listExperiments();
      setItems(list);
    } catch (err) {
      notify(`Failed to load archive: ${(err as Error).message}`, 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  const handleInspect = async (id: string) => {
    try {
      const detail = await api.getExperiment(id);
      setInspected(detail);
    } catch (err) {
      notify(`Could not load record: ${(err as Error).message}`, 'error');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.deleteExperiment(id);
      setItems((prev) => prev.filter((x) => x.id !== id));
      if ((inspected?.id as string | undefined) === id) setInspected(null);
      notify(`Deleted experiment ${id}`, 'info');
    } catch (err) {
      notify(`Delete failed: ${(err as Error).message}`, 'error');
    }
  };

  return (
    <>
      <div className="panel">
        <div className="panel-header">
          <div>
            <div className="panel-title">
              <Archive size={14} color="#D6E34A" /> Persisted Experiment Records (SQLite)
            </div>
            <div className="panel-subtitle">
              Reproducible runs saved with SHA-256 config hashes, parameters, limitations, and direct CSV / PDF export.
            </div>
          </div>
          <button type="button" className="btn btn-sm" onClick={load}>
            <RefreshCw size={12} /> Refresh
          </button>
        </div>

        {loading ? (
          <p className="panel-subtitle">Loading archived experiments…</p>
        ) : items.length === 0 ? (
          <div className="notice">
            No archived experiments yet. Run a solver in <strong>Classical Computing</strong>, <strong>Quantum Laboratory</strong>, or <strong>Performance Analysis</strong> with “Save to Archive” enabled.
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Experiment ID</th>
                  <th>Name</th>
                  <th>Category</th>
                  <th>Scenario</th>
                  <th>Objective</th>
                  <th>Exec (ms)</th>
                  <th>Hash</th>
                  <th>Exports & Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td className="mono" style={{ fontWeight: 600 }}>{item.id}</td>
                    <td>{item.name}</td>
                    <td>
                      <span
                        className={`badge ${
                          item.category === 'quantum_simulator'
                            ? 'lime'
                            : item.category === 'quantum_inspired'
                            ? 'purple'
                            : item.category === 'comparison'
                            ? 'lime'
                            : 'amber'
                        }`}
                      >
                        {item.category.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="mono">{item.scenario_id}</td>
                    <td className="mono">{item.objective_value !== null ? item.objective_value.toFixed(2) : '—'}</td>
                    <td className="mono">{item.execution_time_ms.toFixed(1)}</td>
                    <td className="mono" style={{ color: 'var(--text-secondary)' }}>
                      {item.reproducibility_hash.slice(0, 8)}
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 5 }}>
                        <button type="button" className="btn btn-sm" onClick={() => handleInspect(item.id)} title="Inspect JSON">
                          <Eye size={12} />
                        </button>
                        <a className="btn btn-sm" href={api.exportCsvUrl(item.id)} download title="Download CSV">
                          <Download size={12} /> CSV
                        </a>
                        <a className="btn btn-sm btn-primary" href={api.exportPdfUrl(item.id)} download title="Download PDF Report">
                          <FileText size={12} /> PDF
                        </a>
                        <button type="button" className="btn btn-sm btn-danger" onClick={() => handleDelete(item.id)} title="Delete">
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {inspected && (
        <div className="panel">
          <div className="panel-header">
            <div className="panel-title">Record Payload — {String(inspected.id)}</div>
            <button type="button" className="btn btn-sm" onClick={() => setInspected(null)}>Close</button>
          </div>
          <pre
            className="mono"
            style={{
              margin: 0,
              padding: 12,
              background: '#120B18',
              border: '1px solid var(--border-subtle)',
              fontSize: 10.5,
              maxHeight: 360,
              overflow: 'auto',
              color: '#DCCAE9',
            }}
          >
            {JSON.stringify(inspected, null, 2)}
          </pre>
        </div>
      )}
    </>
  );
};
