"""Reproducible synthetic scientific grid computing scenarios.

All topologies, dataset sizes, capacities, and workloads in this file are
SYNTHETIC academic test cases designed for algorithmic benchmarking and
education. They do NOT represent CERN production data or infrastructure.
"""

from __future__ import annotations

from app.schemas.domain import (
    DatasetItem,
    NetworkLink,
    NetworkNode,
    Scenario,
    ScientificJob,
    Vec3,
)


def _compact_qaoa_scenario() -> Scenario:
    nodes = [
        NetworkNode(
            id="STG-EU-01",
            name="Geneva Lab Storage (Synthetic)",
            region="EU-Central",
            tier="T1",
            role="hybrid",
            storage_capacity_tb=120,
            storage_used_tb=0,
            compute_cores=64,
            memory_gb=256,
            online=True,
            energy_per_tb_kwh=0.32,
            storage_cost_per_tb=10.5,
            position=Vec3(x=-4.5, y=1.4, z=0.8),
        ),
        NetworkNode(
            id="STG-NA-01",
            name="North America Archive (Synthetic)",
            region="NA-East",
            tier="T1",
            role="hybrid",
            storage_capacity_tb=110,
            storage_used_tb=0,
            compute_cores=96,
            memory_gb=384,
            online=True,
            energy_per_tb_kwh=0.45,
            storage_cost_per_tb=13.0,
            position=Vec3(x=4.5, y=1.0, z=-1.0),
        ),
        NetworkNode(
            id="STG-AP-01",
            name="Asia-Pacific Vault (Synthetic)",
            region="AP-East",
            tier="T2",
            role="hybrid",
            storage_capacity_tb=95,
            storage_used_tb=0,
            compute_cores=48,
            memory_gb=192,
            online=True,
            energy_per_tb_kwh=0.41,
            storage_cost_per_tb=11.8,
            position=Vec3(x=0.2, y=-1.6, z=4.2),
        ),
        NetworkNode(
            id="CMP-EU-02",
            name="EU Analysis Cluster (Synthetic)",
            region="EU-Central",
            tier="T2",
            role="compute",
            storage_capacity_tb=0,
            storage_used_tb=0,
            compute_cores=128,
            memory_gb=512,
            online=True,
            energy_per_tb_kwh=0.0,
            storage_cost_per_tb=0.0,
            position=Vec3(x=-2.2, y=2.6, z=-3.2),
        ),
    ]
    links = [
        NetworkLink(id="L-1", source="STG-EU-01", target="STG-NA-01", bandwidth_gbps=100, latency_ms=82, cost_per_gb=0.025, utilization_pct=34),
        NetworkLink(id="L-2", source="STG-EU-01", target="STG-AP-01", bandwidth_gbps=60, latency_ms=138, cost_per_gb=0.036, utilization_pct=41),
        NetworkLink(id="L-3", source="STG-NA-01", target="STG-AP-01", bandwidth_gbps=80, latency_ms=112, cost_per_gb=0.031, utilization_pct=28),
        NetworkLink(id="L-4", source="CMP-EU-02", target="STG-EU-01", bandwidth_gbps=200, latency_ms=6, cost_per_gb=0.004, utilization_pct=22),
        NetworkLink(id="L-5", source="CMP-EU-02", target="STG-NA-01", bandwidth_gbps=80, latency_ms=88, cost_per_gb=0.026, utilization_pct=19),
    ]
    datasets = [
        DatasetItem(
            id="DS-COLL-01",
            name="Detector Event Batch A (Synthetic)",
            domain="High-Energy Physics",
            size_tb=48,
            access_frequency=18.0,
            replication_factor=1,
            preferred_region="EU-Central",
            current_nodes=["STG-AP-01"],
            priority=5,
            access_pattern="hot",
            access_profile={"CMP-EU-02": 0.65, "STG-EU-01": 0.25, "STG-NA-01": 0.10},
        ),
        DatasetItem(
            id="DS-SIM-02",
            name="Monte Carlo Calibration (Synthetic)",
            domain="High-Energy Physics",
            size_tb=42,
            access_frequency=12.0,
            replication_factor=1,
            preferred_region="NA-East",
            current_nodes=["STG-EU-01"],
            priority=4,
            access_pattern="hot",
            access_profile={"STG-NA-01": 0.70, "CMP-EU-02": 0.20, "STG-AP-01": 0.10},
        ),
        DatasetItem(
            id="DS-GEN-03",
            name="Radiative Transfer Cube (Synthetic)",
            domain="Climate Science",
            size_tb=36,
            access_frequency=7.5,
            replication_factor=1,
            preferred_region="AP-East",
            current_nodes=["STG-NA-01"],
            priority=3,
            access_pattern="warm",
            access_profile={"STG-AP-01": 0.65, "STG-NA-01": 0.20, "STG-EU-01": 0.15},
        ),
    ]
    jobs = [
        ScientificJob(id="JOB-101", name="Reconstruction Pass 1", dataset_ids=["DS-COLL-01"], compute_cores=48, memory_gb=128, priority=5, estimated_runtime_min=45, target_region="EU-Central", arrival_time_min=0),
        ScientificJob(id="JOB-102", name="MC Unfolding Sweep", dataset_ids=["DS-SIM-02"], compute_cores=36, memory_gb=96, priority=4, estimated_runtime_min=60, target_region="NA-East", arrival_time_min=5),
        ScientificJob(id="JOB-103", name="Albedo Inversion", dataset_ids=["DS-GEN-03"], compute_cores=32, memory_gb=64, priority=3, estimated_runtime_min=35, target_region="AP-East", arrival_time_min=10),
        ScientificJob(id="JOB-104", name="Joint Cross-Check", dataset_ids=["DS-COLL-01", "DS-SIM-02"], compute_cores=64, memory_gb=192, priority=5, estimated_runtime_min=50, target_region="EU-Central", arrival_time_min=15),
    ]
    return Scenario(
        id="qaoa-compact-3x3",
        name="Compact QAOA Benchmark (3×3 = 9 Qubits)",
        description=(
            "Three scientific datasets placed across three storage-capable nodes (plus one compute-only cluster). "
            "With 9 binary decision variables, this scenario supports genuine local Qiskit Statevector QAOA "
            "execution alongside exact MILP, Greedy, Simulated Annealing, and quantum-inspired SQA."
        ),
        nodes=nodes,
        links=links,
        datasets=datasets,
        jobs=jobs,
    )


def _multi_tier_grid_scenario() -> Scenario:
    nodes = [
        NetworkNode(id="DC-EU-01", name="Zurich Core DC (Synthetic)", region="EU-Central", tier="T0", role="datacenter", storage_capacity_tb=320, storage_used_tb=0, compute_cores=256, memory_gb=1024, online=True, energy_per_tb_kwh=0.28, storage_cost_per_tb=9.8, position=Vec3(x=0.0, y=2.6, z=0.0)),
        NetworkNode(id="STG-EU-02", name="Paris Tier-1 Vault", region="EU-West", tier="T1", role="storage", storage_capacity_tb=260, storage_used_tb=0, compute_cores=0, memory_gb=0, online=True, energy_per_tb_kwh=0.34, storage_cost_per_tb=10.6, position=Vec3(x=-4.8, y=0.6, z=1.5)),
        NetworkNode(id="STG-UK-01", name="Oxford Tier-1 Store", region="EU-West", tier="T1", role="hybrid", storage_capacity_tb=220, storage_used_tb=0, compute_cores=96, memory_gb=384, online=True, energy_per_tb_kwh=0.37, storage_cost_per_tb=11.4, position=Vec3(x=-5.4, y=1.8, z=-2.8)),
        NetworkNode(id="STG-NA-01", name="Chicago Grid Archive", region="NA-Central", tier="T1", role="hybrid", storage_capacity_tb=300, storage_used_tb=0, compute_cores=160, memory_gb=640, online=True, energy_per_tb_kwh=0.44, storage_cost_per_tb=12.8, position=Vec3(x=5.6, y=1.2, z=-2.4)),
        NetworkNode(id="STG-NA-02", name="Boston Compute Storage", region="NA-East", tier="T2", role="storage", storage_capacity_tb=190, storage_used_tb=0, compute_cores=0, memory_gb=0, online=True, energy_per_tb_kwh=0.46, storage_cost_per_tb=13.5, position=Vec3(x=4.6, y=-0.4, z=2.6)),
        NetworkNode(id="STG-AP-01", name="Tokyo Research Vault", region="AP-East", tier="T1", role="hybrid", storage_capacity_tb=240, storage_used_tb=0, compute_cores=128, memory_gb=512, online=True, energy_per_tb_kwh=0.39, storage_cost_per_tb=12.1, position=Vec3(x=1.2, y=-2.4, z=5.2)),
        NetworkNode(id="CMP-EU-03", name="Munich GPU Cluster", region="EU-Central", tier="T2", role="compute", storage_capacity_tb=0, storage_used_tb=0, compute_cores=320, memory_gb=1280, online=True, energy_per_tb_kwh=0.0, storage_cost_per_tb=0.0, position=Vec3(x=-2.4, y=2.2, z=-4.2)),
        NetworkNode(id="CMP-NA-03", name="Berkeley HPC Site", region="NA-West", tier="T2", role="compute", storage_capacity_tb=0, storage_used_tb=0, compute_cores=224, memory_gb=896, online=True, energy_per_tb_kwh=0.0, storage_cost_per_tb=0.0, position=Vec3(x=3.2, y=2.4, z=-5.0)),
        NetworkNode(id="CMP-AP-02", name="Singapore Analytics", region="AP-South", tier="T2", role="compute", storage_capacity_tb=0, storage_used_tb=0, compute_cores=128, memory_gb=512, online=True, energy_per_tb_kwh=0.0, storage_cost_per_tb=0.0, position=Vec3(x=-2.8, y=-2.0, z=4.6)),
    ]
    links = [
        NetworkLink(id="GL-1", source="DC-EU-01", target="STG-EU-02", bandwidth_gbps=200, latency_ms=11, cost_per_gb=0.008, utilization_pct=38),
        NetworkLink(id="GL-2", source="DC-EU-01", target="STG-UK-01", bandwidth_gbps=160, latency_ms=18, cost_per_gb=0.011, utilization_pct=32),
        NetworkLink(id="GL-3", source="DC-EU-01", target="CMP-EU-03", bandwidth_gbps=400, latency_ms=7, cost_per_gb=0.004, utilization_pct=45),
        NetworkLink(id="GL-4", source="DC-EU-01", target="STG-NA-01", bandwidth_gbps=100, latency_ms=92, cost_per_gb=0.028, utilization_pct=58),
        NetworkLink(id="GL-5", source="STG-EU-02", target="STG-UK-01", bandwidth_gbps=120, latency_ms=14, cost_per_gb=0.009, utilization_pct=24),
        NetworkLink(id="GL-6", source="STG-EU-02", target="CMP-AP-02", bandwidth_gbps=60, latency_ms=148, cost_per_gb=0.039, utilization_pct=41),
        NetworkLink(id="GL-7", source="STG-UK-01", target="STG-NA-02", bandwidth_gbps=100, latency_ms=74, cost_per_gb=0.024, utilization_pct=49),
        NetworkLink(id="GL-8", source="STG-NA-01", target="STG-NA-02", bandwidth_gbps=200, latency_ms=19, cost_per_gb=0.010, utilization_pct=31),
        NetworkLink(id="GL-9", source="STG-NA-01", target="CMP-NA-03", bandwidth_gbps=240, latency_ms=26, cost_per_gb=0.012, utilization_pct=35),
        NetworkLink(id="GL-10", source="STG-NA-01", target="STG-AP-01", bandwidth_gbps=80, latency_ms=116, cost_per_gb=0.032, utilization_pct=52),
        NetworkLink(id="GL-11", source="STG-NA-02", target="STG-AP-01", bandwidth_gbps=60, latency_ms=132, cost_per_gb=0.036, utilization_pct=27),
        NetworkLink(id="GL-12", source="STG-AP-01", target="CMP-AP-02", bandwidth_gbps=160, latency_ms=34, cost_per_gb=0.014, utilization_pct=29),
        NetworkLink(id="GL-13", source="CMP-EU-03", target="CMP-NA-03", bandwidth_gbps=80, latency_ms=108, cost_per_gb=0.031, utilization_pct=18),
        NetworkLink(id="GL-14", source="DC-EU-01", target="STG-AP-01", bandwidth_gbps=80, latency_ms=141, cost_per_gb=0.038, utilization_pct=44),
    ]
    datasets = [
        DatasetItem(id="DS-HEP-01", name="Hadron Jet Run-4 (Synthetic)", domain="High-Energy Physics", size_tb=115, access_frequency=22.0, replication_factor=1, preferred_region="EU-Central", current_nodes=["STG-AP-01"], priority=5, access_pattern="hot", access_profile={"CMP-EU-03": 0.55, "DC-EU-01": 0.30, "STG-UK-01": 0.15}),
        DatasetItem(id="DS-HEP-02", name="Muon Track Reconstruction", domain="High-Energy Physics", size_tb=90, access_frequency=15.0, replication_factor=1, preferred_region="EU-West", current_nodes=["STG-NA-01"], priority=4, access_pattern="hot", access_profile={"STG-UK-01": 0.45, "CMP-EU-03": 0.35, "STG-EU-02": 0.20}),
        DatasetItem(id="DS-AST-03", name="Radio Interferometry Cube", domain="Astrophysics", size_tb=130, access_frequency=14.0, replication_factor=1, preferred_region="NA-Central", current_nodes=["STG-EU-02"], priority=4, access_pattern="hot", access_profile={"CMP-NA-03": 0.60, "STG-NA-01": 0.30, "STG-NA-02": 0.10}),
        DatasetItem(id="DS-CLM-04", name="Ocean-Atmos Coupled Grid", domain="Climate Science", size_tb=95, access_frequency=11.0, replication_factor=1, preferred_region="AP-East", current_nodes=["DC-EU-01"], priority=3, access_pattern="warm", access_profile={"CMP-AP-02": 0.50, "STG-AP-01": 0.35, "CMP-NA-03": 0.15}),
        DatasetItem(id="DS-GEN-05", name="Metagenome Cohort v2", domain="Genomics", size_tb=70, access_frequency=9.5, replication_factor=1, preferred_region="NA-East", current_nodes=["STG-AP-01"], priority=3, access_pattern="warm", access_profile={"STG-NA-01": 0.45, "CMP-NA-03": 0.35, "STG-UK-01": 0.20}),
        DatasetItem(id="DS-MAT-06", name="DFT Band-Structure Atlas", domain="Materials Science", size_tb=62, access_frequency=7.0, replication_factor=1, preferred_region="EU-West", current_nodes=["STG-NA-02"], priority=2, access_pattern="warm", access_profile={"CMP-EU-03": 0.40, "DC-EU-01": 0.40, "STG-UK-01": 0.20}),
        DatasetItem(id="DS-FUS-07", name="Tokamak Turbulence Trace", domain="Plasma Physics", size_tb=105, access_frequency=12.5, replication_factor=1, preferred_region="NA-Central", current_nodes=["DC-EU-01"], priority=5, access_pattern="hot", access_profile={"CMP-NA-03": 0.50, "STG-NA-01": 0.35, "CMP-EU-03": 0.15}),
        DatasetItem(id="DS-ARC-08", name="Historical Calibration Tape", domain="High-Energy Physics", size_tb=84, access_frequency=2.5, replication_factor=1, preferred_region="EU-Central", current_nodes=["STG-NA-02"], priority=1, access_pattern="cold", access_profile={"DC-EU-01": 0.65, "STG-EU-02": 0.35}),
    ]
    jobs = [
        ScientificJob(id="JOB-201", name="Jet Flavor Tagging", dataset_ids=["DS-HEP-01"], compute_cores=128, memory_gb=384, priority=5, estimated_runtime_min=55, target_region="EU-Central", arrival_time_min=0),
        ScientificJob(id="JOB-202", name="Radio Visibility Deconv", dataset_ids=["DS-AST-03"], compute_cores=96, memory_gb=320, priority=4, estimated_runtime_min=70, target_region="NA-Central", arrival_time_min=5),
        ScientificJob(id="JOB-203", name="Monsoon Ensemble Run", dataset_ids=["DS-CLM-04"], compute_cores=64, memory_gb=256, priority=3, estimated_runtime_min=45, target_region="AP-East", arrival_time_min=8),
        ScientificJob(id="JOB-204", name="Muon Vertex Fitting", dataset_ids=["DS-HEP-02"], compute_cores=80, memory_gb=256, priority=4, estimated_runtime_min=50, target_region="EU-West", arrival_time_min=10),
        ScientificJob(id="JOB-205", name="Gyrokinetic Solver", dataset_ids=["DS-FUS-07"], compute_cores=112, memory_gb=384, priority=5, estimated_runtime_min=65, target_region="NA-Central", arrival_time_min=12),
        ScientificJob(id="JOB-206", name="Variant Call Pipeline", dataset_ids=["DS-GEN-05"], compute_cores=48, memory_gb=192, priority=3, estimated_runtime_min=40, target_region="NA-East", arrival_time_min=18),
        ScientificJob(id="JOB-207", name="Phonon Screening", dataset_ids=["DS-MAT-06"], compute_cores=64, memory_gb=128, priority=2, estimated_runtime_min=30, target_region="EU-West", arrival_time_min=22),
        ScientificJob(id="JOB-208", name="Cross-Dataset QA Audit", dataset_ids=["DS-HEP-01", "DS-ARC-08"], compute_cores=96, memory_gb=256, priority=2, estimated_runtime_min=35, target_region="EU-Central", arrival_time_min=25),
    ]
    return Scenario(
        id="hep-synthetic-tier",
        name="Multi-Tier Scientific Grid (Synthetic, 8×6)",
        description=(
            "Nine-node synthetic scientific grid spanning EU, North America, and Asia-Pacific with "
            "six storage-capable vaults/datacenters and three compute-only clusters. Exceeds local "
            "statevector QAOA limits (48 qubits), motivating classical MILP/SA and quantum-inspired SQA."
        ),
        nodes=nodes,
        links=links,
        datasets=datasets,
        jobs=jobs,
    )


def _constrained_wan_scenario() -> Scenario:
    nodes = [
        NetworkNode(id="STG-A", name="Alpha Storage Hub", region="EU-Central", tier="T1", role="hybrid", storage_capacity_tb=140, storage_used_tb=0, compute_cores=128, memory_gb=512, online=True, energy_per_tb_kwh=0.31, storage_cost_per_tb=10.0, position=Vec3(x=-4.2, y=1.6, z=0.0)),
        NetworkNode(id="STG-B", name="Beta Archive Node", region="NA-East", tier="T1", role="hybrid", storage_capacity_tb=135, storage_used_tb=0, compute_cores=96, memory_gb=384, online=True, energy_per_tb_kwh=0.47, storage_cost_per_tb=14.2, position=Vec3(x=4.2, y=1.2, z=-0.8)),
        NetworkNode(id="STG-C", name="Gamma Edge Store", region="AP-East", tier="T2", role="storage", storage_capacity_tb=120, storage_used_tb=0, compute_cores=0, memory_gb=0, online=True, energy_per_tb_kwh=0.38, storage_cost_per_tb=11.0, position=Vec3(x=0.0, y=-1.8, z=3.8)),
        NetworkNode(id="CMP-X", name="Delta Compute Pool", region="EU-Central", tier="T2", role="compute", storage_capacity_tb=0, storage_used_tb=0, compute_cores=192, memory_gb=768, online=True, energy_per_tb_kwh=0.0, storage_cost_per_tb=0.0, position=Vec3(x=-1.6, y=2.5, z=-3.6)),
    ]
    links = [
        NetworkLink(id="WL-1", source="STG-A", target="STG-B", bandwidth_gbps=40, latency_ms=105, cost_per_gb=0.055, utilization_pct=78),
        NetworkLink(id="WL-2", source="STG-A", target="STG-C", bandwidth_gbps=35, latency_ms=162, cost_per_gb=0.068, utilization_pct=71),
        NetworkLink(id="WL-3", source="STG-B", target="STG-C", bandwidth_gbps=50, latency_ms=128, cost_per_gb=0.049, utilization_pct=62),
        NetworkLink(id="WL-4", source="CMP-X", target="STG-A", bandwidth_gbps=160, latency_ms=8, cost_per_gb=0.005, utilization_pct=34),
        NetworkLink(id="WL-5", source="CMP-X", target="STG-B", bandwidth_gbps=45, latency_ms=112, cost_per_gb=0.058, utilization_pct=66),
    ]
    datasets = [
        DatasetItem(id="DS-W1", name="Neutrino Burst Stream", domain="Astroparticle", size_tb=58, access_frequency=24.0, replication_factor=1, preferred_region="EU-Central", current_nodes=["STG-C"], priority=5, access_pattern="hot", access_profile={"CMP-X": 0.70, "STG-A": 0.25, "STG-B": 0.05}),
        DatasetItem(id="DS-W2", name="Seismic Inversion Array", domain="Geophysics", size_tb=52, access_frequency=15.0, replication_factor=1, preferred_region="NA-East", current_nodes=["STG-A"], priority=4, access_pattern="hot", access_profile={"STG-B": 0.75, "CMP-X": 0.15, "STG-A": 0.10}),
        DatasetItem(id="DS-W3", name="Molecular Dynamics Trajectory", domain="Biophysics", size_tb=49, access_frequency=13.0, replication_factor=1, preferred_region="AP-East", current_nodes=["STG-B"], priority=4, access_pattern="warm", access_profile={"STG-C": 0.55, "CMP-X": 0.25, "STG-B": 0.20}),
        DatasetItem(id="DS-W4", name="Atmospheric Lidar Sweep", domain="Climate Science", size_tb=46, access_frequency=9.0, replication_factor=1, preferred_region="EU-Central", current_nodes=["STG-B"], priority=3, access_pattern="warm", access_profile={"CMP-X": 0.60, "STG-A": 0.30, "STG-C": 0.10}),
    ]
    jobs = [
        ScientificJob(id="JOB-301", name="Burst Alert Correlation", dataset_ids=["DS-W1"], compute_cores=64, memory_gb=192, priority=5, estimated_runtime_min=30, target_region="EU-Central", arrival_time_min=0),
        ScientificJob(id="JOB-302", name="Tomography Pass", dataset_ids=["DS-W2"], compute_cores=48, memory_gb=128, priority=4, estimated_runtime_min=45, target_region="NA-East", arrival_time_min=4),
        ScientificJob(id="JOB-303", name="Protein Folding RMSD", dataset_ids=["DS-W3"], compute_cores=40, memory_gb=160, priority=3, estimated_runtime_min=50, target_region="AP-East", arrival_time_min=10),
        ScientificJob(id="JOB-304", name="Aerosol Flux Model", dataset_ids=["DS-W4"], compute_cores=56, memory_gb=128, priority=3, estimated_runtime_min=40, target_region="EU-Central", arrival_time_min=12),
    ]
    return Scenario(
        id="stressed-bandwidth",
        name="Constrained WAN Bandwidth (4×3 = 12 Qubits)",
        description=(
            "Four datasets across three tightly provisioned storage nodes connected by congested WAN links. "
            "At exactly 12 qubits, this scenario tests penalty tuning and exact vs heuristic trade-offs."
        ),
        nodes=nodes,
        links=links,
        datasets=datasets,
        jobs=jobs,
    )


SCENARIO_FACTORIES = {
    "qaoa-compact-3x3": _compact_qaoa_scenario,
    "hep-synthetic-tier": _multi_tier_grid_scenario,
    "stressed-bandwidth": _constrained_wan_scenario,
}


def list_scenarios() -> list[Scenario]:
    return [factory() for factory in SCENARIO_FACTORIES.values()]


def get_scenario(scenario_id: str) -> Scenario | None:
    factory = SCENARIO_FACTORIES.get(scenario_id)
    return factory() if factory else None
