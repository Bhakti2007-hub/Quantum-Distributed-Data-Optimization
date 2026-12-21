"""Data movement intelligence engine.

Calculates exact shortest-path transfer legs between source and destination
storage nodes, estimated transfer duration under residual link bandwidth,
monetary transfer cost, per-link aggregate load, and locality latency impact.
"""

from __future__ import annotations

import numpy as np

from app.schemas.domain import MovementAnalysisResponse, Scenario, TransferLeg
from app.services.network.topology import NetworkGraph


def _expected_latency_for_node(graph: NetworkGraph, profile: dict[str, float], node_id: str) -> float:
    if not profile:
        return 10.0
    valid = [(u, w) for u, w in profile.items() if u in graph.nodes and w > 0]
    total_w = sum(w for _, w in valid) or 1.0
    acc = 0.0
    for u, w in valid:
        pm = graph.shortest_path(u, node_id, metric="latency")
        acc += (w / total_w) * (pm.latency_ms if pm.reachable else 800.0)
    return acc


def analyze_data_movement(
    scenario: Scenario,
    target_assignment: dict[str, list[str]],
    source_assignment: dict[str, list[str]] | None = None,
) -> MovementAnalysisResponse:
    """Compute transfer legs required to move from current/source to target placement."""
    graph = NetworkGraph(scenario)
    transfers: list[TransferLeg] = []
    link_load_gbps: dict[str, float] = {lnk.id: 0.0 for lnk in scenario.links}
    unreachable: list[str] = []

    for ds in scenario.datasets:
        sources = source_assignment.get(ds.id, ds.current_nodes) if source_assignment else ds.current_nodes
        targets = target_assignment.get(ds.id, [])

        for dst in targets:
            if dst in sources:
                continue
            if not sources:
                continue

            # Pick the source replica with lowest cost path
            best_src = None
            best_pm = None
            for src in sources:
                pm = graph.shortest_path(src, dst, metric="cost")
                if pm.reachable and (best_pm is None or pm.cost_per_gb < best_pm.cost_per_gb):
                    best_src = src
                    best_pm = pm

            if best_pm is None or best_src is None:
                unreachable.append(f"{ds.id}: {sources} -> {dst} (no active route)")
                continue

            size_gb = ds.size_tb * 1024.0
            # Convert GB to Gigabits: 1 GB = 8 Gb
            size_gbits = size_gb * 8.0
            duration_sec = size_gbits / max(best_pm.effective_bandwidth_gbps, 0.5)
            cost_usd = size_gb * best_pm.cost_per_gb

            old_lat = _expected_latency_for_node(graph, ds.access_profile, best_src)
            new_lat = _expected_latency_for_node(graph, ds.access_profile, dst)
            locality_gain = old_lat - new_lat  # positive = improved locality

            # Attribute burst transfer load on each traversed edge
            for i in range(len(best_pm.path) - 1):
                lnk = graph.link_lookup(best_pm.path[i], best_pm.path[i + 1])
                if lnk:
                    link_load_gbps[lnk.id] = round(
                        link_load_gbps.get(lnk.id, 0.0) + best_pm.effective_bandwidth_gbps, 2
                    )

            transfers.append(
                TransferLeg(
                    dataset_id=ds.id,
                    dataset_name=ds.name,
                    source_node=best_src,
                    target_node=dst,
                    path=best_pm.path,
                    size_tb=round(ds.size_tb, 2),
                    estimated_duration_sec=round(duration_sec, 1),
                    transfer_cost=round(cost_usd, 2),
                    hop_count=best_pm.hop_count,
                    bottleneck_bandwidth_gbps=best_pm.bottleneck_bandwidth_gbps,
                    path_latency_ms=best_pm.latency_ms,
                    locality_gain_ms=round(locality_gain, 2),
                )
            )

    congested = []
    for lnk in scenario.links:
        projected_util = lnk.utilization_pct + (
            (link_load_gbps.get(lnk.id, 0.0) / lnk.bandwidth_gbps) * 100.0 if lnk.bandwidth_gbps > 0 else 0.0
        )
        if lnk.active and (lnk.utilization_pct >= 70.0 or projected_util >= 95.0):
            congested.append(lnk.id)

    total_tb = sum(t.size_tb for t in transfers)
    total_cost = sum(t.transfer_cost for t in transfers)
    total_dur = sum(t.estimated_duration_sec for t in transfers)
    mean_hops = float(np.mean([t.hop_count for t in transfers])) if transfers else 0.0

    return MovementAnalysisResponse(
        transfers=transfers,
        total_transfer_tb=round(total_tb, 2),
        total_transfer_cost=round(total_cost, 2),
        total_estimated_duration_sec=round(total_dur, 1),
        mean_hop_count=round(mean_hops, 2),
        link_load_gbps=link_load_gbps,
        congested_links=congested,
        unreachable_transfers=unreachable,
    )
