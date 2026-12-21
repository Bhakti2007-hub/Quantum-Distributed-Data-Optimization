"""Application configuration for QGridOpt backend."""

from __future__ import annotations

import os
from pathlib import Path
from pydantic import BaseModel

BASE_DIR = Path(__file__).resolve().parents[2]
DATA_DIR = BASE_DIR / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)


class Settings(BaseModel):
    app_name: str = "Quantum Computing for Distributed Scientific Data Placement and Resource Optimization"
    app_version: str = "1.0.0"
    api_prefix: str = "/api/v1"
    database_url: str = os.getenv(
        "QGRID_DATABASE_URL",
        f"sqlite:///{(DATA_DIR / 'qgridopt.db').as_posix()}",
    )
    cors_origins: list[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
    ]
    # Hard limit for exact local Qiskit Statevector QAOA simulation (2^14 = 16,384 amplitudes).
    max_qaoa_qubits: int = 12
    default_seed: int = 42


settings = Settings()
