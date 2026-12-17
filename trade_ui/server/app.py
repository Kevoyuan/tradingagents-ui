"""FastAPI backend application factory and server entry point."""

from __future__ import annotations

import os
import threading
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Response
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.trustedhost import TrustedHostMiddleware

from trade_ui.server.api import router
from trade_ui.server.config import ServerSettings
from trade_ui.server.desktop_setup import DesktopSetup
from trade_ui.server.engine_updates import EngineUpdateManager
from trade_ui.server.registry import RunRegistry


def create_app(
    runs_dir: Path | str | None = None, use_stub: bool | None = None, *, auto_update_engine: bool = False,
    desktop_setup: DesktopSetup | None = None,
) -> FastAPI:
    """Create and configure the FastAPI application."""
    settings = ServerSettings(runs_dir=runs_dir, use_stub=use_stub)
    updater = None
    if auto_update_engine and not settings.use_stub and os.name == "posix":
        root = os.environ.get("TRADINGAGENTS_RESEARCH_ENGINE_DIR") or Path.home() / ".tradingagents" / "ui-engines"
        updater = EngineUpdateManager(Path(root), settings.research_cli)
    registry = RunRegistry(settings=settings, updater=updater, desktop_setup=desktop_setup)

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        stop = threading.Event()
        if updater is not None:
            threading.Thread(target=updater.watch, args=(stop,), name="research-engine-updater", daemon=True).start()
        try:
            yield
        finally:
            stop.set()

    app = FastAPI(
        lifespan=lifespan,
        title="TradingAgents API",
        version="1.3.0",
        description="FastAPI backend for TradingAgents run monitor and report viewer",
    )

    # Allow CORS for local frontend development (bound to localhost origins)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://localhost:8000",
            "http://127.0.0.1:8000",
            "http://localhost:8501",
            "http://127.0.0.1:8501",
        ],
        allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$",
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    if desktop_setup is not None:
        app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1"])

    # Attach registry to application state
    app.state.settings = settings
    app.state.registry = registry

    # Register API routes under /api
    app.include_router(router, prefix="/api")

    # Also expose /health at root for launchers
    @app.get("/health")
    def root_health(response: Response) -> dict[str, str]:
        response.headers["X-TradingAgents-UI"] = "1"
        return {"status": "ok"}

    return app


app = create_app()
