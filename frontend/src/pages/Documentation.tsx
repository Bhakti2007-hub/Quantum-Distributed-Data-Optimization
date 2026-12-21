import React from 'react';
import { BookOpen } from 'lucide-react';

export const Documentation: React.FC = () => {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="panel">
        <div className="panel-header">
          <div className="panel-title">
            <BookOpen size={14} color="#D6E34A" /> Research Context & Non-Affiliation Disclosure
          </div>
          <span className="badge amber">Independent Academic Project</span>
        </div>
        <p style={{ margin: '0 0 8px' }}>
          <strong>Quantum Computing for Distributed Scientific Data Placement and Resource Optimization</strong> is an
          independent academic engineering platform inspired by public research on quantum optimization for scientific grid
          computing (<a href="https://quantum.cern/quantum-optimisation-grid-computing" target="_blank" rel="noreferrer">quantum.cern/quantum-optimisation-grid-computing</a>).
        </p>
        <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
          This software has <strong>no affiliation, sponsorship, or partnership with CERN</strong>, does not access CERN
          computing infrastructure or telemetry, and makes <strong>no claim of quantum advantage</strong>. All datasets,
          network links, and job queues are synthetic reproducible test scenarios.
        </p>
      </div>

      <div className="grid-2">
        <div className="panel">
          <div className="panel-header">
            <div className="panel-title">1. Mathematical Placement Objective</div>
          </div>
          <p className="mono" style={{ fontSize: 11.5, background: '#120B18', padding: 10, border: '1px solid var(--border-subtle)' }}>
            minimize  ∑<sub>d,n</sub> c<sub>d,n</sub> · x<sub>d,n</sub>    (x<sub>d,n</sub> ∈ &#123;0, 1&#125;)
            <br /><br />
            c<sub>d,n</sub> = α·L<sub>d,n</sub> + β·T<sub>d,n</sub> + γ·S<sub>d,n</sub> + δ·R<sub>d,n</sub>
          </p>
          <ul style={{ margin: '8px 0 0', paddingLeft: 18, color: 'var(--text-secondary)', fontSize: 12.5 }}>
            <li><strong>L<sub>d,n</sub>:</strong> Expected Dijkstra access latency weighted by dataset consumer profile and request rate.</li>
            <li><strong>T<sub>d,n</sub>:</strong> Migration cost from closest active current replica along minimum-cost path.</li>
            <li><strong>S<sub>d,n</sub>:</strong> Storage lease cost + energy footprint per TB on node n.</li>
            <li><strong>R<sub>d,n</sub>:</strong> Preferred-region locality penalty scaled by dataset priority.</li>
            <li><strong>Constraints:</strong> ∑<sub>n</sub> x<sub>d,n</sub> = r<sub>d</sub> (replication factor), ∑<sub>d</sub> s<sub>d</sub> x<sub>d,n</sub> ≤ C<sub>n</sub> (storage capacity), and x<sub>d,n</sub> = 0 if offline.</li>
          </ul>
        </div>

        <div className="panel">
          <div className="panel-header">
            <div className="panel-title">2. QUBO & Ising Hamiltonian Formulation</div>
          </div>
          <p className="mono" style={{ fontSize: 11.5, background: '#120B18', padding: 10, border: '1px solid var(--border-subtle)' }}>
            H<sub>QUBO</sub>(x) = ∑<sub>d,n</sub> c<sub>d,n</sub> x<sub>d,n</sub>
            + λ<sub>assign</sub> ∑<sub>d</sub> (∑<sub>n</sub> x<sub>d,n</sub> - r<sub>d</sub>)²
            + λ<sub>cap</sub> ∑<sub>n, d1&lt;d2 : s1+s2&gt;C_n</sub> x<sub>d1,n</sub> x<sub>d2,n</sub>
            <br /><br />
            Ising map: x<sub>i</sub> = (1 − z<sub>i</sub>) / 2,  z<sub>i</sub> ∈ &#123;−1, +1&#125;
          </p>
          <p style={{ margin: '8px 0 0', color: 'var(--text-secondary)', fontSize: 12.5 }}>
            Using pure-quadratic pairwise capacity exclusion avoids binary slack-qubit blowup, keeping compact 3×3 (9 qubits)
            and 4×3 (12 qubits) benchmarks directly simulatable on Qiskit&apos;s exact <code className="mono">Statevector</code> simulator.
            Multi-dataset cumulative overflows (3+ datasets) are explicitly checked during candidate ranking and evaluation.
          </p>
        </div>
      </div>

      <div className="panel">
        <div className="panel-header">
          <div className="panel-title">3. Honest Computational Solver Taxonomy</div>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Solver</th>
                <th>Category</th>
                <th>Implementation</th>
                <th>Guarantees & Limitations</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="mono">Greedy</td>
                <td><span className="badge amber">Classical</span></td>
                <td>Deterministic capacity-aware pass sorted by freq × size</td>
                <td>Fastest baseline; no global optimality guarantee.</td>
              </tr>
              <tr>
                <td className="mono">Simulated Annealing</td>
                <td><span className="badge amber">Classical</span></td>
                <td>Metropolis-Hastings relocations & pairwise swaps</td>
                <td>Stochastic; depends on cooling schedule & seed.</td>
              </tr>
              <tr>
                <td className="mono">Exact MILP</td>
                <td><span className="badge amber">Classical (Exact)</span></td>
                <td><code className="mono">scipy.optimize.milp</code> (HiGHS branch-and-bound)</td>
                <td>Proven global optimum for linear objective; exponential worst-case scaling.</td>
              </tr>
              <tr>
                <td className="mono">SQA / PIMC</td>
                <td><span className="badge purple">Quantum-Inspired</span></td>
                <td>Path-Integral Monte Carlo with M Trotter slices on CPU</td>
                <td>Emulates transverse-field tunneling classically. NOT quantum hardware.</td>
              </tr>
              <tr>
                <td className="mono">QAOA (p=1..3)</td>
                <td><span className="badge lime">Quantum Simulator</span></td>
                <td>Real Qiskit <code className="mono">QuantumCircuit</code> + COBYLA + <code className="mono">Statevector</code></td>
                <td>Noiseless exact emulation ≤12 qubits. Exponential 2<sup>N</sup> RAM; NOT physical QPU.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div className="panel">
        <div className="panel-header">
          <div className="panel-title">4. Running Locally (Windows PowerShell)</div>
        </div>
        <pre
          className="mono"
          style={{
            margin: 0,
            padding: 12,
            background: '#120B18',
            border: '1px solid var(--border-subtle)',
            fontSize: 11,
            overflowX: 'auto',
            color: '#DCCAE9',
          }}
        >
{`# Terminal 1 — FastAPI Backend (Python 3.12 + SciPy + Qiskit + ReportLab)
cd backend
python -m uvicorn app.main:app --reload --port 8010

# Terminal 2 — React + Vite + Three.js Frontend
cd frontend
npm run dev

# Run Backend Test Suite (10 tests incl. MILP optimality & QUBO-Ising equivalence)
cd backend
python -m pytest -v`}
        </pre>
      </div>
    </div>
  );
};
