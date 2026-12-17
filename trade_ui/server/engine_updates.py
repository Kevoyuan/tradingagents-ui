"""Opt-in updates for the official, independently installed v1 engine."""

from __future__ import annotations

import json
import logging
import os
import re
import shutil
import signal
import subprocess
import tempfile
import threading
from contextlib import suppress
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

from trade_ui.server.research_cli import SUPPORTED_VERSION

log = logging.getLogger(__name__)
PACKAGE = "@tauric/tradingagents"
NPM_REGISTRY = "https://registry.npmjs.org/"
STABLE_V1 = re.compile(r"1\.(?:0|[1-9][0-9]{0,5})\.(?:0|[1-9][0-9]{0,5})")
INSTALL_ID = re.compile(r"v(1\.[0-9]{1,6}\.[0-9]{1,6})-[a-z0-9_]{8}")
CHECK_INTERVAL = 24 * 60 * 60
PROBE_ANSWER = "TradingAgents UI compatibility check passed."


def _version_tuple(version: str) -> tuple[int, ...]:
    return tuple(map(int, version.split(".")))


def _environment(home: Path, *, for_npm: bool = False) -> dict[str, str]:
    keys = ["PATH", "LANG", "LC_ALL", "SSL_CERT_FILE", "SSL_CERT_DIR", "NODE_EXTRA_CA_CERTS"]
    if for_npm:
        keys += ["HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "http_proxy", "https_proxy", "no_proxy"]
    return {
        **{key: os.environ[key] for key in keys if key in os.environ},
        "HOME": str(home), "TRADINGAGENTS_HOME": str(home),
        "TRADINGAGENTS_SYNC": "off", "TRADINGAGENTS_NO_UPDATE_CHECK": "1",
    }


def _command(args: list[str], home: Path, env: dict[str, str], timeout: int) -> str:
    # The npm launcher spawns the native binary. Kill the group, not just
    # the wrapper, if either the download or offline probe runs out of time.
    with subprocess.Popen(
        args, cwd=home, env=env, stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
        text=True, encoding="utf-8", errors="replace", start_new_session=True,
    ) as process:
        try:
            stdout, _ = process.communicate(timeout=timeout)
        except subprocess.TimeoutExpired:
            with suppress(ProcessLookupError):
                os.killpg(process.pid, signal.SIGKILL)
            process.wait()
            raise
        if process.returncode:
            raise subprocess.CalledProcessError(process.returncode, args)
        return stdout


class _OfflineModel(BaseHTTPRequestHandler):
    def log_message(self, *_: Any) -> None:
        pass

    def do_POST(self) -> None:
        # The fixture has no forwarding capability, real data or credentials.
        size = int(self.headers.get("Content-Length", "0"))
        if self.path != "/v1/chat/completions" or not 0 < size <= 1024 * 1024:
            self.send_error(404)
            return
        self.rfile.read(size)
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.end_headers()
        base = {"id": "ui-probe", "object": "chat.completion.chunk", "created": 1, "model": "fixture"}
        for delta, reason in (({"role": "assistant", "content": PROBE_ANSWER}, None), ({}, "stop")):
            item = {**base, "choices": [{"index": 0, "delta": delta, "finish_reason": reason}]}
            self.wfile.write(f"data: {json.dumps(item)}\n\n".encode())
        self.wfile.write(b"data: [DONE]\n\n")


def _valid_transcript(output: str, version: str) -> bool:
    started = False
    answers = 0
    for line in output.splitlines():
        if not line:
            continue
        envelope = json.loads(line)
        if not isinstance(envelope, dict) or type(envelope.get("v")) is not int or envelope["v"] != 1:
            return False
        event = envelope.get("event")
        if not isinstance(event, dict):
            return False
        if event.get("type") == "session.started":
            if started or event.get("version") != version:
                return False
            started = True
        elif not started:
            return False
        elif event.get("type") == "turn.completed" and not envelope.get("parent"):
            if event.get("answer") != PROBE_ANSWER:
                return False
            answers += 1
    return started and answers == 1


class EngineUpdateManager:
    """Stage versioned installs and atomically select only a probed executable."""

    def __init__(self, root: Path, baseline: Path | None) -> None:
        self.root = root.expanduser().resolve()
        self.baseline = baseline

    @staticmethod
    def executable(prefix: Path) -> Path:
        return prefix / "node_modules" / ".bin" / "tradingagents"

    def selected(self) -> tuple[Path | None, str]:
        try:
            name = (self.root / "current").read_text(encoding="utf-8").strip()
            match = INSTALL_ID.fullmatch(name)
            if match:
                prefix = self.root / name
                candidate = self.executable(prefix)
                if (prefix.resolve() == prefix and candidate.resolve().is_relative_to(prefix)
                        and candidate.is_file() and os.access(candidate, os.X_OK)):
                    return candidate, match[1]
        except (OSError, ValueError, RuntimeError):
            pass
        return self.baseline, SUPPORTED_VERSION

    def _npm(self, home: Path, args: list[str], timeout: int) -> str:
        npm = shutil.which("npm")
        if npm is None:
            raise OSError("npm unavailable")
        return _command(
            [npm, *args, f"--registry={NPM_REGISTRY}", "--userconfig=/dev/null",
             f"--globalconfig={home / 'npm-global.rc'}", f"--cache={self.root / 'npm-cache'}",
             "--fetch-retries=1", "--loglevel=error",
             "--logs-max=0", "--update-notifier=false"],
            home, _environment(home, for_npm=True), timeout,
        )

    def _latest(self) -> str:
        with tempfile.TemporaryDirectory(prefix="trade-ui-npm-") as home:
            version = json.loads(self._npm(Path(home), ["view", f"{PACKAGE}@latest", "version", "--json"], 20))
        return version if isinstance(version, str) else ""

    def _install(self, prefix: Path, version: str) -> None:
        self._npm(prefix, ["install", "--prefix", str(prefix), "--ignore-scripts", "--no-audit",
                           "--no-fund", "--save-exact", f"{PACKAGE}@{version}"], 120)

    def _probe(self, cli: Path, version: str) -> bool:
        with tempfile.TemporaryDirectory(prefix="trade-ui-engine-probe-") as name:
            home = Path(name)
            env = _environment(home)
            env["TRADINGAGENTS_MODEL_API_KEY"] = "local-fixture"
            env["NO_PROXY"] = env["no_proxy"] = "127.0.0.1,localhost"
            with ThreadingHTTPServer(("127.0.0.1", 0), _OfflineModel) as server:
                env["TRADINGAGENTS_BASE_URL"] = f"http://127.0.0.1:{server.server_port}/v1"
                thread = threading.Thread(target=server.serve_forever, daemon=True)
                thread.start()
                try:
                    output = _command(
                        [str(cli), "--json", "--model=openai-compatible/fixture",
                         "--prompt=Reply with the fixture message without using tools.",
                         "--limit=question.time=45s", "--limit=question.tokens=20000"],
                        home, env, 35,
                    )
                    return _valid_transcript(output, version)
                finally:
                    server.shutdown()
                    thread.join(timeout=2)

    def _activate(self, prefix: Path) -> None:
        with tempfile.NamedTemporaryFile(dir=self.root, prefix=".current-", mode="w", encoding="utf-8",
                                         delete=False) as handle:
            marker = Path(handle.name)
            handle.write(prefix.name + "\n")
        try:
            marker.replace(self.root / "current")
        finally:
            marker.unlink(missing_ok=True)

    def check(self, stop: threading.Event | None = None) -> str:
        if os.name != "posix":
            return "unsupported"
        import fcntl

        prefix = None
        activated = False
        try:
            self.root.mkdir(parents=True, mode=0o700, exist_ok=True)
            with (self.root / "update.lock").open("a") as lock:
                try:
                    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                except BlockingIOError:
                    return "busy"
                version = self._latest()
                if not STABLE_V1.fullmatch(version):
                    return "unsupported"
                current, current_version = self.selected()
                if (_version_tuple(version) < _version_tuple(current_version)
                        or (version == current_version and current and current.is_file()
                            and os.access(current, os.X_OK))):
                    return "current"
                if stop and stop.is_set():
                    return "stopped"
                # Never alter a tree that a running task might still use.
                prefix = Path(tempfile.mkdtemp(dir=self.root, prefix=f"v{version}-"))
                self._install(prefix, version)
                if stop and stop.is_set():
                    return "stopped"
                if not self._probe(self.executable(prefix), version):
                    return "incompatible"
                if stop and stop.is_set():
                    return "stopped"
                self._activate(prefix)
                activated = True
                log.info("Installed verified TradingAgents CLI %s for new research runs", version)
                return "updated"
        except (OSError, RuntimeError, ValueError, subprocess.SubprocessError):
            log.warning("TradingAgents update check did not complete; keeping the existing engine")
            return "unavailable"
        finally:
            if prefix is not None and not activated:
                shutil.rmtree(prefix, ignore_errors=True)

    def watch(self, stop: threading.Event) -> None:
        while not stop.is_set():
            result = self.check(stop)
            if result == "incompatible":
                log.warning("TradingAgents candidate did not pass the offline check; keeping the existing engine")
            stop.wait(CHECK_INTERVAL)
