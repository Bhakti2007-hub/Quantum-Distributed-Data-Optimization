"""REST API endpoints for QGridOpt computational platform."""

from __future__ import annotations

import json
import uuid
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.logging import logger
from app.database.session import get_db
from app.models.entities import ExperimentRecord
from app.schemas.domain import (
    ComparisonEntry,
    ComparisonRequest,
    ComparisonResponse,
    MovementAnalysisResponse,
    ObjectiveWeights,
    OptimizationRequest,
    OptimizationResult,
    QuboBuildRequest,
    QuboModelResponse,
    QuantumExecutionResponse,
    Scenario,
    SchedulingRequest,
    SchedulingResult,
)
from app.services.data_movement.analyzer import analyze_data_movement
from app.services.optimization.classical import (
    solve_greedy,
    solve_milp,
    solve_simulated_annealing,
)
from app.services.placement.objective import (
    evaluate_placement,
    initial_assignment_from_scenario,
)
from app.services.quantum.qubo import build_qubo, qubo_to_schema
from app.services.quantum.solvers import solve_qaoa, solve_sqa
from app.services.reporting.exporter import (
    compute_repro_hash,
    export_experiment_csv,
    export_experiment_pdf,
)
from app.services.scheduling.scheduler import schedule_workloads
from datasets.synthetic_grid import get_scenario, list_scenarios

router = APIRouter()


def _resolve_scenario(scenario_id: str | None, scenario: Scenario | None) -> Scenario:
    if scenario is not None:
        return scenario
    if scenario_id:
        found = get_scenario(scenario_id)
        if found is not None:
            return found
        raise HTTPException(status_code=404, detail=f"Unknown scenario_id: {scenario_id}")
    return list_scenarios()[0]


def _persist_experiment(
    db: Session,
    *,
    name: str,
    method: str,
    category: str,
    scenario_id: str,
    seed: int,
    objective_value: float | None,
    execution_time_ms: float,
    feasible: bool,
    constraint_violations: int,
    repro_hash: str,
    config: dict[str, Any],
    result: dict[str, Any],
    limitations: str,
) -> str:
    exp_id = f"EXP-{uuid.uuid4().hex[:8].upper()}"
    rec = ExperimentRecord(
        id=exp_id,
        reproducibility_hash=repro_hash,
        name=name,
        method=method,
        category=category,
        scenario_id=scenario_id,
        seed=seed,
        objective_value=objective_value,
        execution_time_ms=execution_time_ms,
        feasible=feasible,
        constraint_violations=constraint_violations,
        config_json=json.dumps(config, default=str),
        result_json=json.dumps(result, default=str),
        limitations=limitations,
    )
    db.add(rec)
    db.commit()
    return exp_id


@router.get("/health")
def health_check():
    """Return runtime status and genuine quantum simulator capabilities."""
    qiskit_ver = None
    qiskit_ok = False
    try:
        import qiskit
        from qiskit.quantum_info import Statevector  # noqa: F401
        qiskit_ver = qiskit.__version__
        qiskit_ok = True
    except Exception:
        pass

    return {
        "status": "ok",
        "app": settings.app_name,
        "version": settings.app_version,
        "qiskit_installed": qiskit_ok,
        "qiskit_version": qiskit_ver,
        "max_qaoa_qubits": settings.max_qaoa_qubits,
        "quantum_hardware_connected": False,
        "disclaimer": (
            "Independent academic research platform. Not affiliated with CERN. "
            "Quantum-inspired solvers run classically on CPU; QAOA runs on Qiskit's "
            "noiseless local Statevector simulator, not physical quantum hardware."
        ),
    }


@router.get("/scenarios", response_model=list[Scenario])
def api_list_scenarios():
    return list_scenarios()


@router.get("/scenarios/{scenario_id}", response_model=Scenario)
def api_get_scenario(scenario_id: str):
    sc = get_scenario(scenario_id)
    if sc is None:
        raise HTTPException(status_code=404, detail=f"Scenario '{scenario_id}' not found")
    return sc


@router.post("/placement/evaluate")
def api_evaluate_placement(payload: dict[str, Any]):
    """Evaluate a user-supplied placement assignment against the exact mathematical objective."""
    sc_data = payload.get("scenario")
    sc_id = payload.get("scenario_id")
    scenario = _resolve_scenario(sc_id, Scenario.model_validate(sc_data) if sc_data else None)
    weights = ObjectiveWeights.model_validate(payload.get("weights", {}))
    assignment = payload.get("assignment") or initial_assignment_from_scenario(scenario)
    ev = evaluate_placement(scenario, assignment, weights)
    movement = analyze_data_movement(scenario, assignment)
    return {"evaluation": ev, "movement": movement}


@router.post("/movement/analyze", response_model=MovementAnalysisResponse)
def api_analyze_movement(payload: dict[str, Any]):
    """Compute Dijkstra data transfer legs and link congestion for a target placement."""
    sc_data = payload.get("scenario")
    sc_id = payload.get("scenario_id")
    scenario = _resolve_scenario(sc_id, Scenario.model_validate(sc_data) if sc_data else None)
    target = payload.get("target_assignment") or initial_assignment_from_scenario(scenario)
    source = payload.get("source_assignment")
    return analyze_data_movement(scenario, target, source)


@router.post("/optimize/classical", response_model=OptimizationResult)
def api_run_classical(req: OptimizationRequest, db: Session = Depends(get_db)):
    """Execute a genuine classical optimization algorithm (Greedy, SA, or Exact MILP)."""
    scenario = _resolve_scenario(req.scenario_id, req.scenario)
    baseline = req.baseline_assignment or initial_assignment_from_scenario(scenario)
    initial_eval = evaluate_placement(scenario, baseline, req.weights)

    if req.method == "greedy":
        assignment, conv, elapsed_ms, meta = solve_greedy(scenario, req.weights)
        method_label = "Greedy Capacity-Aware Heuristic"
        limitations = (
            "Fast constructive heuristic; does not guarantee global optimality and is sensitive "
            "to dataset processing order when capacities are tight."
        )
    elif req.method == "milp":
        assignment, conv, elapsed_ms, meta = solve_milp(scenario, req.weights)
        method_label = "Exact MILP (SciPy / HiGHS)"
        limitations = (
            "Finds the proven global optimum for the linearized placement objective, but "
            "worst-case branch-and-bound runtime scales exponentially on very large NP-hard instances."
        )
    elif req.method == "simulated_annealing":
        assignment, conv, elapsed_ms, meta = solve_simulated_annealing(
            scenario,
            req.weights,
            seed=req.seed,
            iterations=req.sa_iterations,
            initial_temp=req.sa_initial_temp,
            cooling_rate=req.sa_cooling_rate,
            penalty_capacity=req.penalty_capacity,
        )
        method_label = "Classical Simulated Annealing"
        limitations = (
            "Stochastic metaheuristic; solution quality depends on cooling schedule, iteration budget, "
            "and random seed. No optimality guarantee."
        )
    else:
        raise HTTPException(status_code=400, detail=f"Use /quantum/run for method '{req.method}'")

    opt_eval = evaluate_placement(scenario, assignment, req.weights)
    movement = analyze_data_movement(scenario, assignment, baseline)
    improvement = (
        ((initial_eval.total_objective - opt_eval.total_objective) / initial_eval.total_objective * 100.0)
        if initial_eval.total_objective > 1e-9
        else 0.0
    )

    repro_hash = compute_repro_hash({
        "scenario_id": scenario.id,
        "method": req.method,
        "seed": req.seed,
        "weights": req.weights.model_dump(),
        "sa_iterations": req.sa_iterations,
    })

    result = OptimizationResult(
        reproducibility_hash=repro_hash,
        method=req.method,
        method_label=method_label,
        category="classical",
        execution_mode="Classical CPU (Python / NumPy / SciPy)",
        seed=req.seed,
        execution_time_ms=elapsed_ms,
        initial_evaluation=initial_eval,
        optimized_evaluation=opt_eval,
        improvement_pct=round(improvement, 2),
        convergence=conv,
        movement=movement,
        limitations=limitations,
        metadata=meta,
    )

    if req.save_experiment:
        exp_id = _persist_experiment(
            db,
            name=req.experiment_name or f"{method_label} · {scenario.id}",
            method=req.method,
            category="classical",
            scenario_id=scenario.id,
            seed=req.seed,
            objective_value=opt_eval.total_objective,
            execution_time_ms=elapsed_ms,
            feasible=opt_eval.feasible,
            constraint_violations=opt_eval.violation_count,
            repro_hash=repro_hash,
            config=req.model_dump(exclude={"scenario"}),
            result=result.model_dump(),
            limitations=limitations,
        )
        result.experiment_id = exp_id

    return result


@router.post("/quantum/qubo", response_model=QuboModelResponse)
def api_build_qubo(req: QuboBuildRequest):
    """Build exact QUBO matrix and Ising Hamiltonian representation."""
    scenario = _resolve_scenario(req.scenario_id, req.scenario)
    inst = build_qubo(scenario, req.weights, req.penalty_assignment, req.penalty_capacity)
    return qubo_to_schema(inst)


@router.post("/quantum/run", response_model=QuantumExecutionResponse)
def api_run_quantum(req: OptimizationRequest, db: Session = Depends(get_db)):
    """Execute quantum-inspired SQA (PIMC) or genuine Qiskit Statevector QAOA simulator."""
    scenario = _resolve_scenario(req.scenario_id, req.scenario)
    baseline = req.baseline_assignment or initial_assignment_from_scenario(scenario)
    initial_eval = evaluate_placement(scenario, baseline, req.weights)

    if req.method == "sqa":
        inst, best_cand, top_cands, conv, elapsed_ms = solve_sqa(
            scenario,
            req.weights,
            seed=req.seed,
            penalty_assignment=req.penalty_assignment,
            penalty_capacity=req.penalty_capacity,
            trotter_slices=req.sqa_trotter_slices,
            sweeps=req.sqa_sweeps,
            beta=req.sqa_beta,
            gamma_start=req.sqa_gamma_start,
            gamma_end=req.sqa_gamma_end,
        )
        category = "quantum_inspired"
        exec_mode = "Classical CPU — Path-Integral Monte Carlo (Simulated Quantum Annealing)"
        circuit_summary = None
        limitations = (
            "SQA is a quantum-inspired classical Monte Carlo algorithm emulating transverse-field "
            "tunneling via Suzuki-Trotter slices. It does NOT execute on quantum hardware and does "
            "not constitute evidence of quantum advantage."
        )
    elif req.method == "qaoa":
        try:
            inst, best_cand, top_cands, conv, circuit_summary, elapsed_ms = solve_qaoa(
                scenario,
                req.weights,
                seed=req.seed,
                penalty_assignment=req.penalty_assignment,
                penalty_capacity=req.penalty_capacity,
                layers=req.qaoa_layers,
                maxiter=req.qaoa_maxiter,
            )
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        category = "quantum_simulator"
        exec_mode = "Qiskit Statevector Simulator (Noiseless Local Emulation, NOT Hardware)"
        limitations = (
            "Genuine Qiskit QuantumCircuit (H, RZ, RZZ, RX) executed on a noiseless local "
            "statevector simulator. Exponential memory scaling restricts simulation to <= "
            f"{settings.max_qaoa_qubits} qubits. Real NISQ hardware introduces gate noise, decoherence, "
            "and SWAP overhead not modeled here."
        )
    else:
        raise HTTPException(status_code=400, detail=f"Unsupported quantum method '{req.method}'")

    opt_eval = evaluate_placement(scenario, best_cand.assignment, req.weights)
    movement = analyze_data_movement(scenario, best_cand.assignment, baseline)
    repro_hash = compute_repro_hash({
        "scenario_id": scenario.id,
        "method": req.method,
        "seed": req.seed,
        "weights": req.weights.model_dump(),
        "penalty_assignment": req.penalty_assignment,
        "penalty_capacity": req.penalty_capacity,
    })

    resp = QuantumExecutionResponse(
        reproducibility_hash=repro_hash,
        method=req.method,
        category=category,
        execution_mode=exec_mode,
        seed=req.seed,
        execution_time_ms=elapsed_ms,
        qubo=qubo_to_schema(inst),
        best_solution=best_cand,
        top_candidates=top_cands,
        optimized_evaluation=opt_eval,
        initial_evaluation=initial_eval,
        movement=movement,
        convergence=conv,
        circuit_summary=circuit_summary,
        limitations=limitations,
    )

    if req.save_experiment:
        label = "SQA (Quantum-Inspired)" if req.method == "sqa" else "QAOA (Qiskit Statevector)"
        exp_id = _persist_experiment(
            db,
            name=req.experiment_name or f"{label} · {scenario.id}",
            method=req.method,
            category=category,
            scenario_id=scenario.id,
            seed=req.seed,
            objective_value=opt_eval.total_objective,
            execution_time_ms=elapsed_ms,
            feasible=opt_eval.feasible,
            constraint_violations=opt_eval.violation_count,
            repro_hash=repro_hash,
            config=req.model_dump(exclude={"scenario"}),
            result=resp.model_dump(),
            limitations=limitations,
        )
        resp.experiment_id = exp_id

    return resp


@router.post("/scheduler/run", response_model=SchedulingResult)
def api_run_scheduler(req: SchedulingRequest):
    scenario = _resolve_scenario(req.scenario_id, req.scenario)
    return schedule_workloads(
        scenario,
        strategy=req.strategy,
        placement_override=req.placement_override,
        extra_jobs=req.extra_jobs,
    )


@router.post("/compare", response_model=ComparisonResponse)
def api_compare_methods(req: ComparisonRequest, db: Session = Depends(get_db)):
    """Run all available classical, quantum-inspired, and simulator solvers on identical inputs."""
    scenario = _resolve_scenario(req.scenario_id, req.scenario)
    baseline = initial_assignment_from_scenario(scenario)
    initial_eval = evaluate_placement(scenario, baseline, req.weights)
    base_obj = initial_eval.total_objective or 1.0

    entries: list[ComparisonEntry] = []

    def _pct_imp(val: float) -> float:
        return round(((base_obj - val) / base_obj) * 100.0, 2) if base_obj > 1e-9 else 0.0

    # 1. Greedy
    assign, conv, ms, _ = solve_greedy(scenario, req.weights)
    ev = evaluate_placement(scenario, assign, req.weights)
    entries.append(ComparisonEntry(
        method="greedy",
        method_label="Greedy Heuristic",
        category="classical",
        execution_mode="Classical CPU",
        available=True,
        objective_value=ev.total_objective,
        access_latency_cost=ev.access_latency_cost,
        transfer_cost=ev.transfer_cost,
        storage_energy_cost=ev.storage_energy_cost,
        avg_latency_ms=ev.estimated_avg_latency_ms,
        total_transfer_tb=ev.total_transfer_tb,
        mean_utilization_pct=ev.mean_utilization_pct,
        execution_time_ms=ms,
        feasible=ev.feasible,
        violation_count=ev.violation_count,
        improvement_vs_initial_pct=_pct_imp(ev.total_objective),
        assignment=ev.assignment,
        convergence=conv,
        limitations="Fast heuristic; no global optimality guarantee.",
    ))

    # 2. Simulated Annealing
    assign, conv, ms, _ = solve_simulated_annealing(
        scenario, req.weights, seed=req.seed, iterations=req.sa_iterations, penalty_capacity=req.penalty_capacity
    )
    ev = evaluate_placement(scenario, assign, req.weights)
    entries.append(ComparisonEntry(
        method="simulated_annealing",
        method_label="Simulated Annealing",
        category="classical",
        execution_mode="Classical CPU",
        available=True,
        objective_value=ev.total_objective,
        access_latency_cost=ev.access_latency_cost,
        transfer_cost=ev.transfer_cost,
        storage_energy_cost=ev.storage_energy_cost,
        avg_latency_ms=ev.estimated_avg_latency_ms,
        total_transfer_tb=ev.total_transfer_tb,
        mean_utilization_pct=ev.mean_utilization_pct,
        execution_time_ms=ms,
        feasible=ev.feasible,
        violation_count=ev.violation_count,
        improvement_vs_initial_pct=_pct_imp(ev.total_objective),
        assignment=ev.assignment,
        convergence=conv,
        limitations="Stochastic classical metaheuristic; seed-dependent.",
    ))

    # 3. Exact MILP (HiGHS)
    assign, conv, ms, _ = solve_milp(scenario, req.weights)
    ev = evaluate_placement(scenario, assign, req.weights)
    entries.append(ComparisonEntry(
        method="milp",
        method_label="Exact MILP (HiGHS)",
        category="classical",
        execution_mode="Classical CPU (Exact)",
        available=True,
        objective_value=ev.total_objective,
        access_latency_cost=ev.access_latency_cost,
        transfer_cost=ev.transfer_cost,
        storage_energy_cost=ev.storage_energy_cost,
        avg_latency_ms=ev.estimated_avg_latency_ms,
        total_transfer_tb=ev.total_transfer_tb,
        mean_utilization_pct=ev.mean_utilization_pct,
        execution_time_ms=ms,
        feasible=ev.feasible,
        violation_count=ev.violation_count,
        improvement_vs_initial_pct=_pct_imp(ev.total_objective),
        assignment=ev.assignment,
        convergence=conv,
        limitations="Global optimum baseline for linearized objective.",
    ))

    # 4. Quantum-Inspired SQA
    _, best_sqa, _, conv, ms = solve_sqa(
        scenario,
        req.weights,
        seed=req.seed,
        penalty_assignment=req.penalty_assignment,
        penalty_capacity=req.penalty_capacity,
        trotter_slices=req.sqa_trotter_slices,
        sweeps=req.sqa_sweeps,
    )
    ev = evaluate_placement(scenario, best_sqa.assignment, req.weights)
    entries.append(ComparisonEntry(
        method="sqa",
        method_label="SQA (Path-Integral MC)",
        category="quantum_inspired",
        execution_mode="Classical CPU (Quantum-Inspired)",
        available=True,
        objective_value=ev.total_objective,
        access_latency_cost=ev.access_latency_cost,
        transfer_cost=ev.transfer_cost,
        storage_energy_cost=ev.storage_energy_cost,
        avg_latency_ms=ev.estimated_avg_latency_ms,
        total_transfer_tb=ev.total_transfer_tb,
        mean_utilization_pct=ev.mean_utilization_pct,
        execution_time_ms=ms,
        feasible=ev.feasible,
        violation_count=ev.violation_count,
        improvement_vs_initial_pct=_pct_imp(ev.total_objective),
        assignment=ev.assignment,
        convergence=conv,
        limitations="Quantum-inspired classical emulation; not physical quantum hardware.",
    ))

    # 5. Qiskit Statevector QAOA (if enabled and qubit count fits)
    n_qubits = len(scenario.datasets) * len([n for n in scenario.nodes if n.storage_capacity_tb > 0])
    if req.include_qaoa:
        if n_qubits <= settings.max_qaoa_qubits:
            try:
                _, best_qaoa, _, conv, _, ms = solve_qaoa(
                    scenario,
                    req.weights,
                    seed=req.seed,
                    penalty_assignment=req.penalty_assignment,
                    penalty_capacity=req.penalty_capacity,
                    layers=req.qaoa_layers,
                    maxiter=req.qaoa_maxiter,
                )
                ev = evaluate_placement(scenario, best_qaoa.assignment, req.weights)
                entries.append(ComparisonEntry(
                    method="qaoa",
                    method_label=f"QAOA p={req.qaoa_layers} (Qiskit)",
                    category="quantum_simulator",
                    execution_mode="Local Statevector Simulator",
                    available=True,
                    objective_value=ev.total_objective,
                    access_latency_cost=ev.access_latency_cost,
                    transfer_cost=ev.transfer_cost,
                    storage_energy_cost=ev.storage_energy_cost,
                    avg_latency_ms=ev.estimated_avg_latency_ms,
                    total_transfer_tb=ev.total_transfer_tb,
                    mean_utilization_pct=ev.mean_utilization_pct,
                    execution_time_ms=ms,
                    feasible=ev.feasible,
                    violation_count=ev.violation_count,
                    improvement_vs_initial_pct=_pct_imp(ev.total_objective),
                    assignment=ev.assignment,
                    convergence=conv,
                    limitations="Noiseless local Qiskit Statevector simulation; not hardware QPU.",
                ))
            except Exception as exc:
                logger.warning("QAOA failed during compare: %s", exc)
                entries.append(ComparisonEntry(
                    method="qaoa",
                    method_label=f"QAOA p={req.qaoa_layers} (Qiskit)",
                    category="quantum_simulator",
                    execution_mode="Local Statevector Simulator",
                    available=False,
                    unavailable_reason=str(exc),
                ))
        else:
            entries.append(ComparisonEntry(
                method="qaoa",
                method_label="QAOA (Qiskit Statevector)",
                category="quantum_simulator",
                execution_mode="Local Statevector Simulator",
                available=False,
                unavailable_reason=(
                    f"Scenario needs {n_qubits} qubits (2^{n_qubits} amplitudes); local exact "
                    f"simulator limit is {settings.max_qaoa_qubits} qubits."
                ),
            ))

    repro_hash = compute_repro_hash({
        "scenario_id": scenario.id,
        "seed": req.seed,
        "weights": req.weights.model_dump(),
        "include_qaoa": req.include_qaoa,
        "penalty_assignment": req.penalty_assignment,
        "penalty_capacity": req.penalty_capacity,
    })

    honesty = (
        "All methods were evaluated on identical scenario inputs, objective weights, and seed. "
        "Measured wall-clock times reflect local Python CPU execution (including exact statevector "
        "emulation overhead for QAOA). On small linear instances, exact MILP provides a proven "
        "optimal baseline — no quantum advantage is claimed or inferred from these measurements."
    )

    resp = ComparisonResponse(
        reproducibility_hash=repro_hash,
        scenario_id=scenario.id,
        seed=req.seed,
        initial_evaluation=initial_eval,
        results=entries,
        honesty_statement=honesty,
    )

    if req.save_experiment:
        best_avail = min(
            (e for e in entries if e.available and e.feasible and e.objective_value is not None),
            key=lambda e: e.objective_value,
            default=None,
        )
        exp_id = _persist_experiment(
            db,
            name=req.experiment_name or f"Multi-Solver Comparison · {scenario.id}",
            method="comparison",
            category="comparison",
            scenario_id=scenario.id,
            seed=req.seed,
            objective_value=best_avail.objective_value if best_avail else None,
            execution_time_ms=round(sum((e.execution_time_ms or 0.0) for e in entries if e.available), 3),
            feasible=best_avail is not None,
            constraint_violations=0 if best_avail else 1,
            repro_hash=repro_hash,
            config=req.model_dump(exclude={"scenario"}),
            result=resp.model_dump(),
            limitations=honesty,
        )
        resp.experiment_id = exp_id

    return resp


@router.get("/experiments")
def api_list_experiments(db: Session = Depends(get_db)):
    records = db.query(ExperimentRecord).order_by(desc(ExperimentRecord.created_at)).limit(100).all()
    return [
        {
            "id": r.id,
            "reproducibility_hash": r.reproducibility_hash,
            "name": r.name,
            "method": r.method,
            "category": r.category,
            "scenario_id": r.scenario_id,
            "seed": r.seed,
            "objective_value": r.objective_value,
            "execution_time_ms": r.execution_time_ms,
            "feasible": r.feasible,
            "constraint_violations": r.constraint_violations,
            "limitations": r.limitations,
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }
        for r in records
    ]


@router.get("/experiments/{exp_id}")
def api_get_experiment(exp_id: str, db: Session = Depends(get_db)):
    rec = db.query(ExperimentRecord).filter(ExperimentRecord.id == exp_id).first()
    if not rec:
        raise HTTPException(status_code=404, detail=f"Experiment '{exp_id}' not found")
    return {
        "id": rec.id,
        "reproducibility_hash": rec.reproducibility_hash,
        "name": rec.name,
        "method": rec.method,
        "category": rec.category,
        "scenario_id": rec.scenario_id,
        "seed": rec.seed,
        "objective_value": rec.objective_value,
        "execution_time_ms": rec.execution_time_ms,
        "feasible": rec.feasible,
        "constraint_violations": rec.constraint_violations,
        "config": json.loads(rec.config_json),
        "result": json.loads(rec.result_json),
        "limitations": rec.limitations,
        "created_at": rec.created_at.isoformat() if rec.created_at else None,
    }


@router.delete("/experiments/{exp_id}")
def api_delete_experiment(exp_id: str, db: Session = Depends(get_db)):
    rec = db.query(ExperimentRecord).filter(ExperimentRecord.id == exp_id).first()
    if not rec:
        raise HTTPException(status_code=404, detail=f"Experiment '{exp_id}' not found")
    db.delete(rec)
    db.commit()
    return {"deleted": exp_id}


@router.get("/experiments/{exp_id}/export/csv")
def api_export_csv(exp_id: str, db: Session = Depends(get_db)):
    data = api_get_experiment(exp_id, db)
    csv_text = export_experiment_csv(data)
    return Response(
        content=csv_text,
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{exp_id}.csv"'},
    )


@router.get("/experiments/{exp_id}/export/pdf")
def api_export_pdf(exp_id: str, db: Session = Depends(get_db)):
    data = api_get_experiment(exp_id, db)
    pdf_bytes = export_experiment_pdf(data)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{exp_id}.pdf"'},
    )
