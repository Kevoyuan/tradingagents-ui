"""Backend for the standalone macOS bundle. Finder starts the shell wrapper."""

from __future__ import annotations

import fcntl
import os
import socket
import sys
import tempfile
from pathlib import Path

import uvicorn

from trade_ui.cli import create_ui_app
from trade_ui.server.desktop_setup import DesktopSetup


def _publish_port(directory: Path, port: int) -> None:
    with tempfile.NamedTemporaryFile(dir=directory, mode="w", encoding="ascii", delete=False) as handle:
        marker = Path(handle.name)
        handle.write(f"{port}\n")
    try:
        marker.replace(directory / "port")
    finally:
        marker.unlink(missing_ok=True)


class DesktopServer(uvicorn.Server):
    def __init__(self, config: uvicorn.Config, directory: Path, port: int) -> None:
        super().__init__(config)
        self.directory, self.port = directory, port

    async def startup(self, sockets: list[socket.socket] | None = None) -> None:
        await super().startup(sockets=sockets)
        if self.started:
            _publish_port(self.directory, self.port)


def main() -> None:
    if sys.platform == "darwin":
        directory = Path.home() / "Library" / "Application Support" / "TradingAgents UI"
    else:
        directory = Path(os.environ.get("XDG_DATA_HOME") or Path.home() / ".local" / "share") / "tradingagents-ui"
    directory.mkdir(parents=True, mode=0o700, exist_ok=True)
    if sys.stdout is None or sys.stderr is None:
        log = (directory / "server.log").open("a", encoding="utf-8", buffering=1)
        if sys.stdout is None:
            sys.stdout = log
        if sys.stderr is None:
            sys.stderr = log
    with (directory / "instance.lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return

        engine = Path(getattr(sys, "_MEIPASS", Path(__file__).parent)) / "engine" / "tradingagents"
        if engine.is_file() and os.access(engine, os.X_OK):
            os.environ["TRADINGAGENTS_RESEARCH_CLI"] = str(engine)
        os.environ["TRADINGAGENTS_UI_LOCAL"] = "1"
        app = create_ui_app(desktop_setup=DesktopSetup(directory / "research.json"))
        # Bind only on loopback; let the OS choose a free port alongside any
        # pre-existing source install or application occupying port 8501.
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as listener:
            listener.bind(("127.0.0.1", 0))
            port = listener.getsockname()[1]
            config = uvicorn.Config(app, host="127.0.0.1", port=port, proxy_headers=False)
            try:
                DesktopServer(config, directory, port).run(sockets=[listener])
            finally:
                (directory / "port").unlink(missing_ok=True)


if __name__ == "__main__":
    main()
