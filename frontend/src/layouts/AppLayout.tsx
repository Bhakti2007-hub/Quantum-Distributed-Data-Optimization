import React from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  Activity,
  Archive,
  Atom,
  BookOpen,
  Cpu,
  Database,
  GitCompare,
  Network,
  Route,
  CalendarClock,
  RotateCcw,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';

const NAV_GROUPS = [
  {
    label: 'Command',
    items: [
      { to: '/', label: 'Mission Control', icon: Activity },
      { to: '/network', label: 'Network Observatory', icon: Network },
    ],
  },
  {
    label: 'Optimization',
    items: [
      { to: '/placement', label: 'Data Placement', icon: Database },
      { to: '/classical', label: 'Classical Computing', icon: Cpu },
      { to: '/quantum', label: 'Quantum Laboratory', icon: Atom },
    ],
  },
  {
    label: 'Operations',
    items: [
      { to: '/scheduler', label: 'Workload Scheduler', icon: CalendarClock },
      { to: '/movement', label: 'Data Movement', icon: Route },
    ],
  },
  {
    label: 'Evaluation',
    items: [
      { to: '/performance', label: 'Performance Analysis', icon: GitCompare },
      { to: '/archive', label: 'Experiment Archive', icon: Archive },
      { to: '/docs', label: 'Documentation', icon: BookOpen },
    ],
  },
];

const PAGE_TITLES: Record<string, string> = {
  '/': 'Mission Control',
  '/network': 'Distributed Network Observatory',
  '/placement': 'Scientific Data Placement Engine',
  '/classical': 'Classical Optimization Laboratory',
  '/quantum': 'Quantum Optimization Laboratory',
  '/scheduler': 'Workload Scheduling Centre',
  '/movement': 'Data Movement Intelligence',
  '/performance': 'Performance Comparison & Benchmarks',
  '/archive': 'Experiment Archive & Reports',
  '/docs': 'Mathematical Models & Documentation',
};

export const AppLayout: React.FC = () => {
  const location = useLocation();
  const {
    health,
    scenarios,
    activeScenarioId,
    selectScenario,
    resetActiveScenario,
    activePlacementSource,
    toast,
    dismissToast,
  } = useApp();

  const pageTitle = PAGE_TITLES[location.pathname] || 'QGridOpt Research Platform';

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <div className="brand-mark" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
              <polygon
                points="12,2 21,7 21,17 12,22 3,17 3,7"
                stroke="#D6E34A"
                strokeWidth="1.6"
              />
              <circle cx="12" cy="12" r="3" fill="#D6E34A" />
              <line x1="12" y1="2" x2="12" y2="9" stroke="#8152A3" strokeWidth="1.3" />
              <line x1="21" y1="17" x2="14.6" y2="13.5" stroke="#8152A3" strokeWidth="1.3" />
              <line x1="3" y1="17" x2="9.4" y2="13.5" stroke="#8152A3" strokeWidth="1.3" />
            </svg>
          </div>
          <div>
            <div className="brand-title">QGrid · Orchid</div>
            <div className="brand-sub">Distributed Data Opt.</div>
          </div>
        </div>

        <nav className="sidebar-nav" aria-label="Primary">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              <div className="nav-section-label">{group.label}</div>
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/'}
                    className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
                  >
                    <Icon className="nav-icon" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="status-row">
            <span className={`status-dot ${health?.status === 'ok' ? 'ok' : 'err'}`} />
            <span>API: {health?.status === 'ok' ? 'ONLINE' : 'OFFLINE'}</span>
          </div>
          <div className="status-row" style={{ marginTop: 4 }}>
            <span className={`status-dot ${health?.qiskit_installed ? 'ok' : 'warn'}`} />
            <span>
              {health?.qiskit_installed
                ? `Qiskit ${health.qiskit_version} (Sim ≤${health.max_qaoa_qubits}q)`
                : 'Qiskit Unavailable'}
            </span>
          </div>
          <div className="status-row" style={{ marginTop: 4 }}>
            <span className="status-dot warn" />
            <span>No Hardware QPU Linked</span>
          </div>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <h1 className="topbar-title">{pageTitle}</h1>
            <span className="badge purple">{activePlacementSource}</span>
          </div>

          <div className="topbar-right">
            <label
              htmlFor="scenario-select"
              className="mono"
              style={{ fontSize: 10, color: 'var(--text-secondary)', textTransform: 'uppercase' }}
            >
              Scenario
            </label>
            <select
              id="scenario-select"
              className="select"
              style={{ width: 250 }}
              value={activeScenarioId}
              onChange={(e) => selectScenario(e.target.value)}
            >
              {scenarios.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn-sm"
              onClick={resetActiveScenario}
              title="Reset scenario state and node availability"
            >
              <RotateCcw size={13} />
              Reset
            </button>
          </div>
        </header>

        <main className="page-container">
          <Outlet />
        </main>
      </div>

      {toast && (
        <div
          className={`toast-bar ${toast.kind === 'error' ? 'error' : toast.kind === 'warning' ? 'warning' : ''}`}
          role="status"
        >
          <span style={{ flex: 1 }}>{toast.text}</span>
          <button
            type="button"
            onClick={dismissToast}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--text-secondary)',
              cursor: 'pointer',
              padding: 2,
            }}
            aria-label="Dismiss notification"
          >
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
};
