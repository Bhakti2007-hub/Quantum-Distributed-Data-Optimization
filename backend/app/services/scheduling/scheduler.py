"""Scientific workload scheduling engine.

Supports four distinct scheduling policies operating on real node core/memory
capacities and live dataset locality computed from the active placement:
- fifo: Arrival-order assignment to earliest-available feasible node.
- priority: Priority-descending assignment to earliest-available feasible node.
- locality_aware: Prioritizes jobs by priority, selects node minimizing
  (earliest_start + remote_data_transfer_penalty).
- load_balanced: Balances CPU utilization across eligible compute nodes.
"""

from __future__ import annotations

import time
from dataclasses import dataclass

from app.schemas.domain import (
    Scenario,
    ScheduledJobEntry,
    SchedulingResult,
    ScientificJob,
)
from app.services.network.topology import NetworkGraph


STRATEGY_LABELS = {
    "fifo": "FIFO (Arrival Order)",
    "priority": "Priority-First",
    "locality_aware": "Data Locality-Aware",
    "load_balanced": "Load-Balanced Compute",
}


@dataclass
class _Reservation:
    start: float
    end: float
    cores: int
    memory_gb: float


def _earliest_slot(
    reservations: list[_Reservation],
    total_cores: int,
    total_mem: float,
    req_cores: int,
    req_mem: float,
    arrival: float,
    duration: float,
) -> float:
    """Find earliest start time >= arrival where req_cores and req_mem fit continuously."""
    if req_cores > total_cores or req_mem > total_mem:
        return -1.0

    candidate_times = sorted({arrival} | {r.end for r in reservations if r.end >= arrival})
    for t in candidate_times:
        t_end = t + duration
        # Check resource usage at every event boundary inside [t, t_end)
        check_points = [t] + [r.start for r in reservations if t < r.start < t_end]
        fits = True
        for cp in check_points:
            used_c = sum(r.cores for r in reservations if r.start <= cp < r.end)
            used_m = sum(r.memory_gb for r in reservations if r.start <= cp < r.end)
            if used_c + req_cores > total_cores or used_m + req_mem > total_mem:
                fits = False
                break
        if fits:
            return t
    return arrival


def schedule_workloads(
    scenario: Scenario,
    strategy: str = "locality_aware",
    placement_override: dict[str, list[str]] | None = None,
    extra_jobs: list[ScientificJob] | None = None,
) -> SchedulingResult:
    """Schedule scientific jobs across online compute-capable nodes."""
    t0 = time.perf_counter()
    graph = NetworkGraph(scenario)
    compute_nodes = graph.compute_capable_nodes(only_online=True)
    ds_map = {ds.id: ds for ds in scenario.datasets}
    placement = placement_override if placement_override is not None else {
        ds.id: list(ds.current_nodes) for ds in scenario.datasets
    }

    jobs = list(scenario.jobs) + (list(extra_jobs) if extra_jobs else [])
    if strategy == "fifo":
        jobs.sort(key=lambda j: (j.arrival_time_min, j.id))
    else:
        jobs.sort(key=lambda j: (-j.priority, j.arrival_time_min, j.id))

    reservations: dict[str, list[_Reservation]] = {n.id: [] for n in compute_nodes}
    assigned_core_minutes: dict[str, float] = {n.id: 0.0 for n in compute_nodes}
    entries: list[ScheduledJobEntry] = []

    for job in jobs:
        best_choice = None
        best_score = float("inf")
        last_conflict = "No online compute node satisfies core/memory requirements."

        for node in compute_nodes:
            if job.compute_cores > node.compute_cores or job.memory_gb > node.memory_gb:
                last_conflict = (
                    f"{node.id} capacity ({node.compute_cores}c/{node.memory_gb:.0f}GB) "
                    f"insufficient for {job.compute_cores}c/{job.memory_gb:.0f}GB"
                )
                continue

            # Calculate dataset locality and remote staging time (minutes)
            local_count = 0
            transfer_penalty_min = 0.0
            for ds_id in job.dataset_ids:
                locs = placement.get(ds_id, [])
                if node.id in locs:
                    local_count += 1
                else:
                    ds = ds_map.get(ds_id)
                    if ds and locs:
                        best_sec = None
                        for src in locs:
                            pm = graph.shortest_path(src, node.id, metric="latency")
                            if pm.reachable:
                                # Scale staging transfer time into practical job-window minutes (1% partial streaming slice)
                                est_min = (ds.size_tb * 1024.0 * 8.0) / max(pm.effective_bandwidth_gbps, 1.0) / 60.0
                                # Apply 0.015x streaming factor so remote staging is meaningful yet comparable to runtime
                                pen = max(1.5, est_min * 0.015 + pm.latency_ms * 0.04)
                                if best_sec is None or pen < best_sec:
                                    best_sec = pen
                        transfer_penalty_min += best_sec if best_sec is not None else 45.0
                    elif ds:
                        transfer_penalty_min += 20.0

            locality_ratio = local_count / len(job.dataset_ids) if job.dataset_ids else 1.0
            total_dur = job.estimated_runtime_min + transfer_penalty_min
            start_t = _earliest_slot(
                reservations[node.id],
                node.compute_cores,
                node.memory_gb,
                job.compute_cores,
                job.memory_gb,
                job.arrival_time_min,
                total_dur,
            )
            if start_t < 0:
                continue

            end_t = start_t + total_dur
            wait_t = start_t - job.arrival_time_min

            if strategy == "fifo" or strategy == "priority":
                score = start_t * 10.0 + transfer_penalty_min * 0.05
            elif strategy == "locality_aware":
                score = start_t + transfer_penalty_min * 2.5 - locality_ratio * 25.0
            elif strategy == "load_balanced":
                load = assigned_core_minutes[node.id] / max(node.compute_cores, 1)
                score = load * 2.0 + start_t * 0.6 + transfer_penalty_min * 0.3
            else:
                score = end_t

            if score < best_score:
                best_score = score
                best_choice = (node, start_t, end_t, wait_t, transfer_penalty_min, locality_ratio)

        if best_choice is None:
            entries.append(
                ScheduledJobEntry(
                    job_id=job.id,
                    job_name=job.name,
                    assigned_node=None,
                    start_time_min=0.0,
                    end_time_min=0.0,
                    wait_time_min=0.0,
                    estimated_runtime_min=job.estimated_runtime_min,
                    data_transfer_penalty_min=0.0,
                    priority=job.priority,
                    compute_cores=job.compute_cores,
                    memory_gb=job.memory_gb,
                    dataset_ids=job.dataset_ids,
                    local_dataset_ratio=0.0,
                    status="unschedulable",
                    conflict_reason=last_conflict,
                )
            )
        else:
            node, start_t, end_t, wait_t, pen_min, loc_ratio = best_choice
            reservations[node.id].append(
                _Reservation(start=start_t, end=end_t, cores=job.compute_cores, memory_gb=job.memory_gb)
            )
            assigned_core_minutes[node.id] += job.compute_cores * (end_t - start_t)
            status = "delayed" if wait_t > 1e-3 else "scheduled"
            conflict_note = (
                f"Queued {wait_t:.1f} min waiting for {node.id} capacity" if status == "delayed" else None
            )
            entries.append(
                ScheduledJobEntry(
                    job_id=job.id,
                    job_name=job.name,
                    assigned_node=node.id,
                    start_time_min=round(start_t, 2),
                    end_time_min=round(end_t, 2),
                    wait_time_min=round(wait_t, 2),
                    estimated_runtime_min=round(job.estimated_runtime_min, 2),
                    data_transfer_penalty_min=round(pen_min, 2),
                    priority=job.priority,
                    compute_cores=job.compute_cores,
                    memory_gb=job.memory_gb,
                    dataset_ids=job.dataset_ids,
                    local_dataset_ratio=round(loc_ratio, 3),
                    status=status,
                    conflict_reason=conflict_note,
                )
            )

    active_entries = [e for e in entries if e.status != "unschedulable"]
    makespan = max((e.end_time_min for e in active_entries), default=0.0)
    avg_wait = sum(e.wait_time_min for e in active_entries) / len(active_entries) if active_entries else 0.0
    avg_loc = sum(e.local_dataset_ratio for e in active_entries) / len(active_entries) if active_entries else 0.0
    total_pen = sum(e.data_transfer_penalty_min for e in active_entries)

    util_pct: dict[str, float] = {}
    for node in compute_nodes:
        denom = node.compute_cores * max(makespan, 1.0)
        util_pct[node.id] = round(min(100.0, (assigned_core_minutes[node.id] / denom) * 100.0), 2)

    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    return SchedulingResult(
        strategy=strategy,
        strategy_label=STRATEGY_LABELS.get(strategy, strategy),
        entries=entries,
        makespan_min=round(makespan, 2),
        avg_wait_time_min=round(avg_wait, 2),
        avg_locality_ratio=round(avg_loc, 3),
        total_transfer_penalty_min=round(total_pen, 2),
        scheduled_count=sum(1 for e in entries if e.status == "scheduled"),
        delayed_count=sum(1 for e in entries if e.status == "delayed"),
        unschedulable_count=sum(1 for e in entries if e.status == "unschedulable"),
        node_core_utilization_pct=util_pct,
        execution_time_ms=round(elapsed_ms, 3),
    )
