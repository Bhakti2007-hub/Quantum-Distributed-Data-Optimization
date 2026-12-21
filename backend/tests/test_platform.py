"""Comprehensive tests for QGridOpt backend engines, mathematics, and API."""

from __future__ import annotations

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.database.session import init_db
from app.main import app
from app.schemas.domain import ObjectiveWeights
from app.services.data_movement.analyzer import analyze_data_movement
from app.services.network.topology import NetworkGraph
from app.services.optimization.classical import (
    solve_greedy,
    solve_milp,
    solve_simulated_annealing,
)
from app.services.placement.objective import evaluate_placement
from app.services.quantum.qubo import build_qubo
from app.services.quantum.solvers import solve_qaoa, solve_sqa
from app.services.scheduling.scheduler import schedule_workloads
from datasets.synthetic_grid import get_scenario

init_db()
client = TestClient(app)


def test_health_endpoint():
    r = client.get("/api/v1/health")
    assert r.status_code == 200
    data = r.json()
    assert data["status"] == "ok"
    assert data["quantum_hardware_connected"] is False
    assert data["qiskit_installed"] is True


def test_scenarios_endpoint():
    r = client.get("/api/v1/scenarios")
    assert r.status_code == 200
    scenarios = r.json()
    assert len(scenarios) == 3
    ids = {s["id"] for s in scenarios}
    assert "qaoa-compact-3x3" in ids
    assert "hep-synthetic-tier" in ids


def test_topology_offline_rerouting():
    sc = get_scenario("qaoa-compact-3x3")
    assert sc is not None
    g_online = NetworkGraph(sc)
    p1 = g_online.shortest_path("CMP-EU-02", "STG-AP-01", metric="latency")
    assert p1.reachable is True
    assert "STG-EU-01" in p1.path

    # Take STG-EU-01 offline and verify path reroutes via STG-NA-01
    for node in sc.nodes:
        if node.id == "STG-EU-01":
            node.online = False
    g_offline = NetworkGraph(sc)
    p2 = g_offline.shortest_path("CMP-EU-02", "STG-AP-01", metric="latency")
    assert p2.reachable is True
    assert "STG-NA-01" in p2.path
    assert "STG-EU-01" not in p2.path


def test_classical_solvers_and_milp_optimality():
    sc = get_scenario("hep-synthetic-tier")
    assert sc is not None
    w = ObjectiveWeights()

    greedy_assign, _, _, _ = solve_greedy(sc, w)
    sa_assign, _, _, _ = solve_simulated_annealing(sc, w, seed=42, iterations=800)
    milp_assign, _, _, meta = solve_milp(sc, w)

    g_ev = evaluate_placement(sc, greedy_assign, w)
    sa_ev = evaluate_placement(sc, sa_assign, w)
    m_ev = evaluate_placement(sc, milp_assign, w)

    assert meta["proven_optimal"] is True
    assert m_ev.feasible is True
    assert g_ev.feasible is True
    assert m_ev.total_objective <= g_ev.total_objective + 1e-4
    if sa_ev.feasible:
        assert m_ev.total_objective <= sa_ev.total_objective + 1e-4


def test_qubo_ising_exact_equivalence():
    sc = get_scenario("qaoa-compact-3x3")
    assert sc is not None
    w = ObjectiveWeights()
    inst = build_qubo(sc, w, penalty_assignment=180.0, penalty_capacity=220.0)
    assert inst.num_vars == 9

    rng = np.random.default_rng(123)
    for _ in range(40):
        x = rng.integers(0, 2, size=inst.num_vars).astype(float)
        z = 1.0 - 2.0 * x
        e_qubo = inst.constant_offset + float(x @ inst.Q @ x)
        e_ising = inst.ising_offset + float(np.dot(inst.h, z) + z @ inst.J @ z)
        assert abs(e_qubo - e_ising) < 1e-6


def test_sqa_reproducibility():
    sc = get_scenario("qaoa-compact-3x3")
    assert sc is not None
    w = ObjectiveWeights()
    _, b1, _, _, _ = solve_sqa(sc, w, seed=7, sweeps=60, trotter_slices=4)
    _, b2, _, _, _ = solve_sqa(sc, w, seed=7, sweeps=60, trotter_slices=4)
    assert b1.bitstring == b2.bitstring
    assert b1.qubo_energy == b2.qubo_energy


def test_qaoa_qiskit_simulator_execution():
    sc = get_scenario("qaoa-compact-3x3")
    assert sc is not None
    w = ObjectiveWeights()
    qubo, best, top, conv, summary, ms = solve_qaoa(sc, w, seed=42, layers=1, maxiter=15)
    assert qubo.num_vars == 9
    assert len(top) >= 1
    assert len(conv) >= 1
    assert summary["num_qubits"] == 9
    assert summary["total_gates"] > 0
    assert 0.0 <= summary["ground_state_probability"] <= 1.0
    assert ms >= 0.0
    assert best.probability is not None


def test_qaoa_rejects_oversized_scenario():
    r = client.post("/api/v1/quantum/run", json={
        "scenario_id": "hep-synthetic-tier",
        "method": "qaoa",
    })
    assert r.status_code == 422
    assert "qubits" in r.json()["detail"].lower()


def test_scheduler_and_movement():
    sc = get_scenario("qaoa-compact-3x3")
    assert sc is not None
    res = schedule_workloads(sc, strategy="locality_aware")
    assert res.scheduled_count + res.delayed_count + res.unschedulable_count == len(sc.jobs)
    assert res.makespan_min > 0

    mv = analyze_data_movement(sc, {"DS-COLL-01": ["STG-EU-01"], "DS-SIM-02": ["STG-NA-01"], "DS-GEN-03": ["STG-AP-01"]})
    assert mv.total_transfer_tb > 0
    assert len(mv.transfers) == 3


def test_compare_persist_and_export_csv_pdf():
    r = client.post("/api/v1/compare", json={
        "scenario_id": "qaoa-compact-3x3",
        "seed": 42,
        "include_qaoa": True,
        "qaoa_maxiter": 12,
        "sqa_sweeps": 50,
        "sa_iterations": 250,
        "save_experiment": True,
        "experiment_name": "Pytest Verification Run",
    })
    assert r.status_code == 200
    body = r.json()
    exp_id = body["experiment_id"]
    assert exp_id is not None
    assert len(body["results"]) == 5
    assert all(row["available"] for row in body["results"])

    r_csv = client.get(f"/api/v1/experiments/{exp_id}/export/csv")
    assert r_csv.status_code == 200
    assert "Pytest Verification Run" in r_csv.text

    r_pdf = client.get(f"/api/v1/experiments/{exp_id}/export/pdf")
    assert r_pdf.status_code == 200
    assert r_pdf.content.startswith(b"%PDF")

    # Clean up test record
    r_del = client.delete(f"/api/v1/experiments/{exp_id}")
    assert r_del.status_code == 200
