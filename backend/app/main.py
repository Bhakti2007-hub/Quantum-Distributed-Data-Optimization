"""FastAPI application entrypoint for QGridOpt."""

from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import router as api_router
from app.core.config import settings
from app.core.logging import logger
from app.database.session import init_db


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    logger.info("Initialized SQLite database and started %s v%s", settings.app_name, settings.app_version)
    yield


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description=(
        "Independent academic computational platform exploring classical, quantum-inspired (SQA/PIMC), "
        "and local Qiskit Statevector QAOA optimization for distributed scientific data placement."
    ),
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router, prefix=settings.api_prefix)


@app.get("/")
def root():
    return {
        "title": settings.app_name,
        "api_docs": "/docs",
        "health": f"{settings.api_prefix}/health",
    }
