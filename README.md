# Quantum Computing for Distributed Scientific Data Placement and Resource Optimization

An independent, research-oriented full-stack computational platform exploring classical, quantum-inspired, and local Qiskit simulator optimization methods for distributed scientific data placement, transfer-cost minimization, and workload scheduling.

> **Independent Academic Research Notice:** Inspired by public research on quantum optimization for scientific grid computing ([quantum.cern/quantum-optimisation-grid-computing](https://quantum.cern/quantum-optimisation-grid-computing)). This project has **no affiliation, partnership, or infrastructure access with CERN**. All topologies, datasets, and job queues are clearly labelled **synthetic test scenarios**. No claim of quantum advantage is made.

---

## Honest Computational Taxonomy

| Solver | Category | Implementation | Execution Environment |
|---|---|---|---|
| Greedy Placement | Classical | Deterministic capacity-aware heuristic (`freq × size` ordering) | Local CPU (Python / NumPy) |
| Simulated Annealing | Classical | Metropolis-Hastings relocations & pairwise swaps | Local CPU (Python / NumPy) |
| Exact MILP | Classical (Exact) | `scipy.optimize.milp` (HiGHS branch-and-bound solver) | Local CPU (Proven global optimum for linear model) |
| SQA / PIMC | **Quantum-Inspired** | Path-Integral Monte Carlo with Suzuki-Trotter slices | Local CPU (NOT quantum hardware) |
| QAOA (`p=1..3`) | **Quantum Simulator** | Genuine Qiskit `QuantumCircuit` (H, RZ, RZZ, RX) + COBYLA + `Statevector` | Local noiseless simulator (≤12 qubits; NOT physical QPU) |

---

## Architecture

- **`backend/`** — Python 3.12 + FastAPI + Pydantic + NumPy + SciPy + Qiskit 2.x + SQLAlchemy (SQLite) + ReportLab (PDF export)
  - `app/services/network/` — Live Dijkstra shortest-path routing respecting node/link failures
  - `app/services/placement/` — Exact mathematical cost objective (`α·Latency + β·Transfer + γ·StorageEnergy + δ·Locality`)
  - `app/services/optimization/` — Greedy, Simulated Annealing, and Exact MILP (HiGHS)
  - `app/services/quantum/` — Exact QUBO matrix & Ising Hamiltonian converter, SQA (PIMC), and Qiskit Statevector QAOA
  - `app/services/scheduling/` — Discrete-event job scheduler (`fifo`, `priority`, `locality_aware`, `load_balanced`)
  - `app/services/data_movement/` — Multi-hop transfer legs, residual bandwidth duration, cost, congestion & locality gain
  - `app/services/reporting/` — SHA-256 reproducibility hashes, CSV & ReportLab PDF export
  - `datasets/synthetic_grid.py` — 3 reproducible synthetic scenarios (9-qubit, 12-qubit, and 48-qubit multi-tier grid)
  - `tests/test_platform.py` — 10 pytest unit & API integration tests
- **`frontend/`** — React + TypeScript + Vite + Three.js (3D WebGL Observatory) + Recharts + Lucide Icons
  - Styled with the **Electric Orchid** design system (`#170F20`, `#21182A`, `#422052`, `#8152A3`, `#D6E34A`, `#F2B544`, `#F3EDF7`, `#B7A7C1`, `#493553`)
  - Typography: `Space Grotesk`, `Inter`, `IBM Plex Mono`
  - 10 functional pages: Mission Control, Network Observatory, Data Placement, Classical Computing, Quantum Laboratory, Workload Scheduler, Data Movement, Performance Analysis, Experiment Archive, Documentation

---

## Running Locally (Windows PowerShell)

### 1. Start the FastAPI Backend
```powershell
cd backend
python -m uvicorn app.main:app --reload --port 8010
```
API docs are available at `http://127.0.0.1:8010/docs`.

### 2. Start the React + Vite Frontend
```powershell
cd frontend
npm run dev
```
Open `http://localhost:5173`. (Vite proxies `/api` requests automatically to `http://127.0.0.1:8010`.)

### 3. Run Backend Tests
```powershell
cd backend
python -m pytest -v
```

### 4. Production Type-Check & Build
```powershell
cd frontend
npm run build
```
