import React, { useEffect, useState } from 'react';
import { CalendarClock, Loader2, Play, Plus } from 'lucide-react';
import { api } from '../services/api';
import { useApp } from '../context/AppContext';

export const WorkloadScheduler: React.FC = () => {
  const {
    activeScenario,
    activeAssignment,
    activePlacementSource,
    lastSchedule,
    setLastSchedule,
    addJob,
    notify,
  } = useApp();

  const [strategy, setStrategy] = useState<'fifo' | 'priority' | 'locality_aware' | 'load_balanced'>('locality_aware');
  const [running, setRunning] = useState(false);

  const [jobName, setJobName] = useState('Custom Analysis Sweep');
  const [jobCores, setJobCores] = useState(48);
  const [jobMem, setJobMem] = useState(128);
  const [jobPriority, setJobPriority] = useState(4);
  const [jobRuntime, setJobRuntime] = useState(40);
  const [jobDataset, setJobDataset] = useState('');

  useEffect(() => {
    if (activeScenario && activeScenario.datasets.length > 0 && !jobDataset) {
      setJobDataset(activeScenario.datasets[0].id);
    }
  }, [activeScenario, jobDataset]);

  if (!activeScenario) return null;

  const handleRun = async (strat = strategy) => {
    setRunning(true);
    try {
      const res = await api.runScheduler({
        scenario: activeScenario,
        strategy: strat,
        placement_override: activeAssignment,
      });
      setLastSchedule(res);
      notify(`Scheduled ${res.scheduled_count + res.delayed_count}/${res.entries.length} jobs using ${res.strategy_label}.`, 'info');
    } catch (err) {
      notify(`Scheduler error: ${(err as Error).message}`, 'error');
    } finally {
      setRunning(false);
    }
  };

  const handleAddJob = (e: React.FormEvent) => {
    e.preventDefault();
    const id = `JOB-U${Math.floor(10 + Math.random() * 89)}`;
    addJob({
      id,
      name: jobName.trim() || 'User Job',
      dataset_ids: jobDataset ? [jobDataset] : [activeScenario.datasets[0]?.id].filter(Boolean) as string[],
      compute_cores: Math.max(4, Number(jobCores)),
      memory_gb: Math.max(16, Number(jobMem)),
      priority: Number(jobPriority),
      estimated_runtime_min: Math.max(5, Number(jobRuntime)),
      arrival_time_min: 10,
    });
  };

  const makespan = Math.max(lastSchedule?.makespan_min ?? 60, 30);
  const computeNodes = activeScenario.nodes.filter((n) => n.compute_cores > 0);

  return (
    <>
      <div className="panel">
        <div className="panel-header">
          <div>
            <div className="panel-title">
              <CalendarClock size={14} color="#D6E34A" /> Scheduling Strategy Control
            </div>
            <div className="panel-subtitle">
              Evaluated against active data placement: <strong>{activePlacementSource}</strong>. Remote datasets incur realistic network staging penalties.
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <select
              className="select"
              style={{ width: 230 }}
              value={strategy}
              onChange={(e) => setStrategy(e.target.value as typeof strategy)}
            >
              <option value="locality_aware">Data Locality-Aware</option>
              <option value="priority">Priority-First</option>
              <option value="load_balanced">Load-Balanced Compute</option>
              <option value="fifo">FIFO (Arrival Order)</option>
            </select>
            <button type="button" className="btn btn-quantum" onClick={() => handleRun()} disabled={running}>
              {running ? <Loader2 size={14} className="spin" /> : <Play size={14} />}
              Schedule Jobs
            </button>
          </div>
        </div>

        {lastSchedule && (
          <section className="metric-strip">
            <div className="metric-cell">
              <span className="metric-label">Makespan</span>
              <span className="metric-value lime">{lastSchedule.makespan_min.toFixed(1)} min</span>
            </div>
            <div className="metric-cell">
              <span className="metric-label">Avg Wait Time</span>
              <span className="metric-value amber">{lastSchedule.avg_wait_time_min.toFixed(1)} min</span>
            </div>
            <div className="metric-cell">
              <span className="metric-label">Avg Data Locality</span>
              <span className="metric-value purple">{(lastSchedule.avg_locality_ratio * 100).toFixed(1)}%</span>
            </div>
            <div className="metric-cell">
              <span className="metric-label">Transfer Penalty</span>
              <span className="metric-value">{lastSchedule.total_transfer_penalty_min.toFixed(1)} min</span>
            </div>
            <div className="metric-cell">
              <span className="metric-label">Queue Outcomes</span>
              <span className="metric-value" style={{ fontSize: 14 }}>
                {lastSchedule.scheduled_count} OK · {lastSchedule.delayed_count} DLY · {lastSchedule.unschedulable_count} FAIL
              </span>
            </div>
          </section>
        )}
      </div>

      {/* Allocation Timeline (Gantt) */}
      {lastSchedule && (
        <div className="panel">
          <div className="panel-header">
            <div className="panel-title">Compute Node Allocation Timeline (Gantt)</div>
            <div className="mono" style={{ fontSize: 10.5, color: 'var(--text-secondary)', display: 'flex', gap: 12 }}>
              <span style={{ color: '#D6E34A' }}>■ Local/Compute Run</span>
              <span style={{ color: '#F2B544' }}>■ Remote Data Staging</span>
              <span style={{ color: '#8152A3' }}>■ Wait Queue</span>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {computeNodes.map((node) => {
              const nodeJobs = lastSchedule.entries.filter((e) => e.assigned_node === node.id);
              const util = lastSchedule.node_core_utilization_pct[node.id] ?? 0;
              return (
                <div
                  key={node.id}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '170px 1fr',
                    gap: 12,
                    alignItems: 'center',
                    borderBottom: '1px solid var(--border-subtle)',
                    paddingBottom: 8,
                  }}
                >
                  <div>
                    <div className="mono" style={{ fontSize: 11.5, fontWeight: 600 }}>
                      {node.id} {!node.online && <span style={{ color: 'var(--danger)' }}>(OFF)</span>}
                    </div>
                    <div className="mono" style={{ fontSize: 10, color: 'var(--text-secondary)' }}>
                      {node.compute_cores}c · {util.toFixed(0)}% avg util
                    </div>
                  </div>
                  <div
                    style={{
                      position: 'relative',
                      minHeight: Math.max(34, nodeJobs.length * 26 + 8),
                      background: 'var(--bg-canvas)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: 2,
                      padding: 4,
                    }}
                  >
                    {nodeJobs.map((job, idx) => {
                      const leftPct = (job.start_time_min / makespan) * 100;
                      const penWidth = (job.data_transfer_penalty_min / makespan) * 100;
                      const runWidth = (job.estimated_runtime_min / makespan) * 100;
                      return (
                        <div
                          key={job.job_id}
                          style={{
                            position: 'relative',
                            height: 20,
                            marginBottom: idx < nodeJobs.length - 1 ? 5 : 0,
                          }}
                          title={`${job.job_id}: ${job.start_time_min}–${job.end_time_min} min (staging ${job.data_transfer_penalty_min}m)`}
                        >
                          <div
                            style={{
                              position: 'absolute',
                              left: `${leftPct}%`,
                              width: `${Math.max(penWidth + runWidth, 2)}%`,
                              height: '100%',
                              display: 'flex',
                              borderRadius: 2,
                              overflow: 'hidden',
                              border: '1px solid #170F20',
                            }}
                          >
                            {penWidth > 0.2 && (
                              <div
                                style={{
                                  width: `${(penWidth / (penWidth + runWidth)) * 100}%`,
                                  background: '#F2B544',
                                }}
                              />
                            )}
                            <div
                              style={{
                                flex: 1,
                                background: job.local_dataset_ratio >= 1 ? '#D6E34A' : '#8152A3',
                                color: job.local_dataset_ratio >= 1 ? '#170F20' : '#F3EDF7',
                                fontSize: 9.5,
                                fontFamily: 'IBM Plex Mono, monospace',
                                fontWeight: 600,
                                paddingLeft: 5,
                                lineHeight: '18px',
                                overflow: 'hidden',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {job.job_id}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                    {nodeJobs.length === 0 && (
                      <div className="mono" style={{ fontSize: 10, color: 'var(--text-secondary)', padding: 6 }}>
                        Idle
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="grid-asymmetric-lg">
        <div className="panel">
          <div className="panel-header">
            <div className="panel-title">Job Queue & Scheduling Outcomes</div>
            <span className="badge purple">{activeScenario.jobs.length} Jobs</span>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Job</th>
                  <th>Dataset(s)</th>
                  <th>Resources</th>
                  <th>Pri</th>
                  <th>Assigned</th>
                  <th>Locality</th>
                  <th>Status / Conflict</th>
                </tr>
              </thead>
              <tbody>
                {activeScenario.jobs.map((job) => {
                  const res = lastSchedule?.entries.find((e) => e.job_id === job.id);
                  return (
                    <tr key={job.id}>
                      <td>
                        <div className="mono" style={{ fontWeight: 600 }}>{job.id}</div>
                        <div style={{ fontSize: 10.5, color: 'var(--text-secondary)' }}>{job.name}</div>
                      </td>
                      <td className="mono">{job.dataset_ids.join(', ')}</td>
                      <td className="mono">{job.compute_cores}c / {job.memory_gb}G</td>
                      <td className="mono">P{job.priority}</td>
                      <td className="mono" style={{ color: res?.assigned_node ? 'var(--quantum-lime)' : undefined }}>
                        {res?.assigned_node || '—'}
                      </td>
                      <td className="mono">
                        {res ? `${(res.local_dataset_ratio * 100).toFixed(0)}%` : '—'}
                      </td>
                      <td>
                        {res ? (
                          <div>
                            <span
                              className={`badge ${
                                res.status === 'scheduled' ? 'lime' : res.status === 'delayed' ? 'amber' : 'danger'
                              }`}
                            >
                              {res.status}
                            </span>
                            {res.conflict_reason && (
                              <div style={{ fontSize: 10, color: 'var(--text-secondary)', marginTop: 2 }}>
                                {res.conflict_reason}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="badge">Queued</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <form className="panel" onSubmit={handleAddJob}>
          <div className="panel-header">
            <div className="panel-title">
              <Plus size={14} color="#D6E34A" /> Submit Scientific Workload
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
            <div className="field">
              <label>Job Name</label>
              <input className="input" value={jobName} onChange={(e) => setJobName(e.target.value)} required />
            </div>
            <div className="field">
              <label>Required Dataset</label>
              <select className="select mono" value={jobDataset} onChange={(e) => setJobDataset(e.target.value)}>
                {activeScenario.datasets.map((d) => (
                  <option key={d.id} value={d.id}>{d.id} ({d.size_tb} TB)</option>
                ))}
              </select>
            </div>
            <div className="grid-2" style={{ gap: 8 }}>
              <div className="field">
                <label>CPU Cores</label>
                <input className="input mono" type="number" min={4} max={512} value={jobCores} onChange={(e) => setJobCores(Number(e.target.value))} />
              </div>
              <div className="field">
                <label>Memory (GB)</label>
                <input className="input mono" type="number" min={16} max={2048} value={jobMem} onChange={(e) => setJobMem(Number(e.target.value))} />
              </div>
              <div className="field">
                <label>Priority (1–5)</label>
                <input className="input mono" type="number" min={1} max={5} value={jobPriority} onChange={(e) => setJobPriority(Number(e.target.value))} />
              </div>
              <div className="field">
                <label>Runtime (min)</label>
                <input className="input mono" type="number" min={5} max={240} value={jobRuntime} onChange={(e) => setJobRuntime(Number(e.target.value))} />
              </div>
            </div>
            <button type="submit" className="btn btn-primary" style={{ marginTop: 4 }}>
              <Plus size={13} /> Enqueue Job
            </button>
          </div>
        </form>
      </div>
    </>
  );
};
