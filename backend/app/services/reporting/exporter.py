"""Experiment reproducibility hashing and CSV / PDF report export."""

from __future__ import annotations

import csv
import hashlib
import io
import json
from typing import Any

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


def compute_repro_hash(payload: dict[str, Any]) -> str:
    """Deterministic SHA-256 prefix capturing experiment config and seed."""
    canonical = json.dumps(payload, sort_keys=True, default=str)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()[:16]


def export_experiment_csv(record: dict[str, Any]) -> str:
    """Serialize experiment metadata, metrics, and dataset placement to CSV."""
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["Section", "Key", "Value"])
    writer.writerow(["Metadata", "Experiment ID", record.get("id", "")])
    writer.writerow(["Metadata", "Reproducibility Hash", record.get("reproducibility_hash", "")])
    writer.writerow(["Metadata", "Name", record.get("name", "")])
    writer.writerow(["Metadata", "Method", record.get("method", "")])
    writer.writerow(["Metadata", "Category", record.get("category", "")])
    writer.writerow(["Metadata", "Scenario ID", record.get("scenario_id", "")])
    writer.writerow(["Metadata", "Seed", record.get("seed", "")])
    writer.writerow(["Metadata", "Created At", record.get("created_at", "")])
    writer.writerow(["Metrics", "Objective Value", record.get("objective_value", "")])
    writer.writerow(["Metrics", "Execution Time (ms)", record.get("execution_time_ms", "")])
    writer.writerow(["Metrics", "Feasible", record.get("feasible", "")])
    writer.writerow(["Metrics", "Constraint Violations", record.get("constraint_violations", "")])
    writer.writerow(["Notice", "Limitations", record.get("limitations", "")])

    result = record.get("result", {})
    if isinstance(result, dict):
        # Placement assignments if single solver result
        opt_eval = result.get("optimized_evaluation", {})
        if isinstance(opt_eval, dict) and opt_eval.get("assignment"):
            writer.writerow([])
            writer.writerow(["Dataset ID", "Assigned Nodes", "Unit"])
            for ds_id, nodes in opt_eval["assignment"].items():
                writer.writerow([ds_id, "; ".join(nodes), "storage_node"])
        # Comparison table if comparison experiment
        comp_rows = result.get("results", [])
        if isinstance(comp_rows, list) and comp_rows:
            writer.writerow([])
            writer.writerow([
                "Method", "Category", "Execution Mode", "Available",
                "Objective", "Avg Latency (ms)", "Transfer (TB)",
                "Exec Time (ms)", "Feasible", "Violations",
            ])
            for row in comp_rows:
                writer.writerow([
                    row.get("method_label", row.get("method", "")),
                    row.get("category", ""),
                    row.get("execution_mode", ""),
                    row.get("available", ""),
                    row.get("objective_value", ""),
                    row.get("avg_latency_ms", ""),
                    row.get("total_transfer_tb", ""),
                    row.get("execution_time_ms", ""),
                    row.get("feasible", ""),
                    row.get("violation_count", ""),
                ])

    return buf.getvalue()


def export_experiment_pdf(record: dict[str, Any]) -> bytes:
    """Generate a structured scientific PDF report using ReportLab."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        leftMargin=16 * mm,
        rightMargin=16 * mm,
        topMargin=16 * mm,
        bottomMargin=16 * mm,
    )

    orchid = colors.HexColor("#422052")
    purple = colors.HexColor("#8152A3")
    ink = colors.HexColor("#170F20")
    muted = colors.HexColor("#5B4A68")
    light_bg = colors.HexColor("#F4EFF8")

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "QTitle",
        parent=styles["Heading1"],
        fontSize=15,
        leading=19,
        textColor=ink,
        spaceAfter=4,
    )
    subtitle_style = ParagraphStyle(
        "QSub",
        parent=styles["Normal"],
        fontSize=8.5,
        textColor=muted,
        spaceAfter=10,
    )
    h2_style = ParagraphStyle(
        "QH2",
        parent=styles["Heading2"],
        fontSize=11,
        textColor=orchid,
        spaceBefore=10,
        spaceAfter=4,
    )
    body_style = ParagraphStyle(
        "QBody",
        parent=styles["Normal"],
        fontSize=8.5,
        leading=12,
        textColor=ink,
    )

    story = []
    story.append(Paragraph("Quantum Computing for Distributed Scientific Data Placement", title_style))
    story.append(
        Paragraph(
            "Independent Academic Optimization Experiment Report — Electric Orchid Computational Platform. "
            "No CERN affiliation or production infrastructure claim.",
            subtitle_style,
        )
    )

    # Metadata table
    story.append(Paragraph("1. Experiment Metadata", h2_style))
    meta_rows = [
        ["Experiment ID", str(record.get("id", "N/A")), "Repro Hash", str(record.get("reproducibility_hash", "N/A"))],
        ["Name", str(record.get("name", "N/A")), "Scenario", str(record.get("scenario_id", "N/A"))],
        ["Method", str(record.get("method", "N/A")), "Category", str(record.get("category", "N/A"))],
        ["Seed", str(record.get("seed", "N/A")), "Created (UTC)", str(record.get("created_at", "N/A"))[:19]],
        ["Objective", str(record.get("objective_value", "N/A")), "Duration (ms)", str(record.get("execution_time_ms", "N/A"))],
        ["Feasible", str(record.get("feasible", "N/A")), "Violations", str(record.get("constraint_violations", 0))],
    ]
    t_meta = Table(meta_rows, colWidths=[30 * mm, 58 * mm, 30 * mm, 58 * mm])
    t_meta.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (0, -1), light_bg),
        ("BACKGROUND", (2, 0), (2, -1), light_bg),
        ("TEXTCOLOR", (0, 0), (-1, -1), ink),
        ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
        ("FONTNAME", (2, 0), (2, -1), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 8),
        ("GRID", (0, 0), (-1, -1), 0.4, purple),
        ("PADDING", (0, 0), (-1, -1), 4),
    ]))
    story.append(t_meta)

    result = record.get("result", {})
    if isinstance(result, dict):
        # Single optimization placement output
        opt_eval = result.get("optimized_evaluation")
        if isinstance(opt_eval, dict):
            story.append(Paragraph("2. Resulting Dataset Placement", h2_style))
            assign = opt_eval.get("assignment", {})
            rows = [["Dataset ID", "Assigned Storage Node(s)"]]
            for ds_id, nodes in assign.items():
                rows.append([ds_id, ", ".join(nodes) if nodes else "Unassigned"])
            t_assign = Table(rows, colWidths=[55 * mm, 121 * mm])
            t_assign.setStyle(TableStyle([
                ("BACKGROUND", (0, 0), (-1, 0), orchid),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("GRID", (0, 0), (-1, -1), 0.4, purple),
                ("PADDING", (0, 0), (-1, -1), 4),
            ]))
            story.append(t_assign)

        # Comparison table
        comp_rows = result.get("results")
        if isinstance(comp_rows, list) and comp_rows:
            story.append(Paragraph("2. Multi-Solver Benchmark Comparison", h2_style))
            rows = [["Method", "Category", "Objective", "Latency (ms)", "Exec (ms)", "Feasible"]]
            for r in comp_rows:
                rows.append([
                    str(r.get("method_label", r.get("method", "")))[:28],
                    str(r.get("category", "")),
                    str(r.get("objective_value", "N/A")) if r.get("available") else "Unavailable",
                    str(r.get("avg_latency_ms", "N/A")) if r.get("available") else "-",
                    str(r.get("execution_time_ms", "N/A")) if r.get("available") else "-",
                    str(r.get("feasible", "-")) if r.get("available") else "-",
                ])
            t_comp = Table(rows, colWidths=[52 * mm, 32 * mm, 24 * mm, 24 * mm, 22 * mm, 22 * mm])
            t_comp.setStyle(TableStyle([
                ("BACKGROUND", (0, 0), (-1, 0), orchid),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 7.5),
                ("GRID", (0, 0), (-1, -1), 0.4, purple),
                ("PADDING", (0, 0), (-1, -1), 4),
            ]))
            story.append(t_comp)

    # Limitations & Disclosure
    story.append(Paragraph("3. Algorithmic Scope, Limitations & Honesty Disclosure", h2_style))
    story.append(
        Paragraph(
            str(record.get("limitations", "")) or (
                "Classical, quantum-inspired (SQA/PIMC), and Qiskit local statevector QAOA simulator "
                "results were produced on synthetic datasets. No physical quantum hardware execution "
                "or quantum advantage is claimed."
            ),
            body_style,
        )
    )
    story.append(Spacer(1, 6 * mm))
    story.append(
        Paragraph(
            "Reference inspiration: CERN Quantum Technology Initiative (https://quantum.cern/quantum-optimisation-grid-computing). "
            "Independent academic implementation.",
            subtitle_style,
        )
    )

    doc.build(story)
    return buf.getvalue()
