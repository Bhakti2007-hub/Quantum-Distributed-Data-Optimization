"""Distributed network topology utilities and shortest-path routing."""

from __future__ import annotations

import heapq
from dataclasses import dataclass

from app.schemas.domain import NetworkLink, NetworkNode, Scenario


@dataclass(frozen=True)
class PathMetrics:
    path: list[str]
    latency_ms: float
    cost_per_gb: float
    bottleneck_bandwidth_gbps: float
    effective_bandwidth_gbps: float
    hop_count: int
    reachable: bool


class NetworkGraph:
    """Undirected weighted graph representing active storage/compute nodes and links."""

    def __init__(self, scenario: Scenario):
        self.nodes: dict[str, NetworkNode] = {n.id: n for n in scenario.nodes}
        self.links: list[NetworkLink] = scenario.links
        self.adj: dict[str, list[tuple[str, NetworkLink]]] = {n.id: [] for n in scenario.nodes}
        for link in scenario.links:
            if not link.active:
                continue
            src = self.nodes.get(link.source)
            dst = self.nodes.get(link.target)
            if not src or not dst or not src.online or not dst.online:
                continue
            self.adj[link.source].append((link.target, link))
            self.adj[link.target].append((link.source, link))

    def storage_capable_nodes(self, only_online: bool = True) -> list[NetworkNode]:
        return [
            n
            for n in self.nodes.values()
            if n.storage_capacity_tb > 0 and (n.online or not only_online)
        ]

    def compute_capable_nodes(self, only_online: bool = True) -> list[NetworkNode]:
        return [
            n
            for n in self.nodes.values()
            if n.compute_cores > 0 and (n.online or not only_online)
        ]

    def shortest_path(
        self,
        source: str,
        target: str,
        metric: str = "latency",
    ) -> PathMetrics:
        """Dijkstra shortest path on active, online links.

        metric: 'latency' optimizes cumulative latency_ms; 'cost' optimizes cost_per_gb.
        """
        if source == target:
            src = self.nodes.get(source)
            online = src.online if src else False
            return PathMetrics(
                path=[source] if online else [],
                latency_ms=0.5 if online else 1e6,
                cost_per_gb=0.0,
                bottleneck_bandwidth_gbps=1000.0 if online else 0.0,
                effective_bandwidth_gbps=1000.0 if online else 0.0,
                hop_count=0,
                reachable=online,
            )

        if source not in self.adj or target not in self.adj:
            return PathMetrics([], 1e6, 1e3, 0.0, 0.0, 0, False)

        # Priority queue: (weight, node_id, path, total_lat, total_cost, min_bw, min_eff_bw)
        pq: list[tuple[float, str, list[str], float, float, float, float]] = [
            (0.0, source, [source], 0.0, 0.0, float("inf"), float("inf"))
        ]
        best_weight: dict[str, float] = {source: 0.0}

        while pq:
            w, u, path, lat, cost, min_bw, min_eff_bw = heapq.heappop(pq)
            if u == target:
                return PathMetrics(
                    path=path,
                    latency_ms=round(lat, 3),
                    cost_per_gb=round(cost, 6),
                    bottleneck_bandwidth_gbps=round(min_bw, 3),
                    effective_bandwidth_gbps=round(max(min_eff_bw, 0.5), 3),
                    hop_count=max(0, len(path) - 1),
                    reachable=True,
                )
            if w > best_weight.get(u, float("inf")) + 1e-12:
                continue

            for v, link in self.adj.get(u, []):
                if v in path:
                    continue
                edge_w = link.latency_ms if metric == "latency" else link.cost_per_gb * 1000.0
                nw = w + edge_w
                if nw < best_weight.get(v, float("inf")):
                    best_weight[v] = nw
                    # Reserve minimum 10% headroom if link is saturated so transfers remain finite.
                    eff_bw = link.bandwidth_gbps * max(0.10, 1.0 - link.utilization_pct / 100.0)
                    heapq.heappush(
                        pq,
                        (
                            nw,
                            v,
                            path + [v],
                            lat + link.latency_ms,
                            cost + link.cost_per_gb,
                            min(min_bw, link.bandwidth_gbps),
                            min(min_eff_bw, eff_bw),
                        ),
                    )

        return PathMetrics([], 1e6, 1e3, 0.0, 0.0, 0, False)

    def link_lookup(self, a: str, b: str) -> NetworkLink | None:
        for link in self.links:
            if not link.active:
                continue
            if (link.source == a and link.target == b) or (link.source == b and link.target == a):
                return link
        return None
