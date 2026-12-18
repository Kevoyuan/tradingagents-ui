"""Run registry enforcing single active run, persistence to run.json, and run indexing."""

from __future__ import annotations

import json
import logging
import os
import re
import threading
import time
import uuid
from datetime import date, datetime, timezone
from pathlib import Path

from trade_ui.server.config import ServerSettings
from trade_ui.server.desktop_setup import DesktopSetup
from trade_ui.server.engine_updates import EngineUpdateManager
from trade_ui.server.event_bus import EventBus
from trade_ui.server.models import RunConfig, RunHeader, RunReport, utc_now_iso
from trade_ui.server.research_cli import FRAME_BYTES, SUPPORTED_VERSION, ResearchCliRunner, valid_model
from trade_ui.server.runner import CancellationToken, StubRunner, UpstreamRunner
from tradingagents_compat import tradingagents_compatibility

logger = logging.getLogger(__name__)
RESEARCH_RUN_ID = re.compile(r"[a-f0-9]{8}")
RESEARCH_TICKER = re.compile(r"[A-Z0-9][A-Z0-9._^=-]{0,31}")


class ResearchUnavailableError(ValueError):
    """An explicitly requested engine is not available on this server."""


class RunConflictError(Exception):
    """Raised when starting a run while another is active (HTTP 409)."""


class RunNotFoundError(Exception):
    """Raised when a run ID does not exist (HTTP 404)."""


class RunNotRunningError(Exception):
    """Raised when attempting to cancel a run that is not running (HTTP 409)."""


class ActiveRun:
    """Encapsulates state for the currently executing run."""

    def __init__(
        self,
        run_id: str,
        header: RunHeader,
        event_bus: EventBus,
        cancel_token: CancellationToken,
        thread: threading.Thread,
    ) -> None:
        self.run_id = run_id
        self.header = header
        self.event_bus = event_bus
        self.cancel_token = cancel_token
        self.thread = thread

    def is_active(self) -> bool:
        """Return True if run is still executing."""
        return self.header.status in ("pending", "running") and self.thread.is_alive()


class RunRegistry:
    """Registry managing run lifecycle, single active constraint, and disk index."""

    def __init__(
        self, settings: ServerSettings | None = None, updater: EngineUpdateManager | None = None,
        desktop_setup: DesktopSetup | None = None,
    ) -> None:
        self.settings = settings or ServerSettings()
        self.updater = updater
        self.desktop_setup = desktop_setup
        self.runs_dir = self.settings.runs_dir
        self.runs_dir.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()
        self.active_run: ActiveRun | None = None
        self._reconcile_orphaned_runs()

    def _reconcile_orphaned_runs(self) -> None:
        """Close out runs left mid-flight by a previous server process.

        A run only exists inside the process that started it. When the server
        restarts, any run.json still marked running or pending is a zombie: it
        will never finish and never emit another event. The frontend prefers a
        running run when choosing what to display, so a single zombie would
        hijack the Monitor permanently - which is exactly what happened, the
        UI sat on a dead run from a previous process while the user pressed
        Start and nothing moved.

        Two limits on that, both learned from a real run:

        - The completion time is taken from the run's own last event, never from
          the clock at startup. Stamping "now" produced runs whose completed_at
          preceded their own final event by minutes, which is impossible and
          breaks anything that orders or measures runs by time.
        - A run whose log moved in the last minute is left alone. Its owning
          process is probably still alive (two servers sharing a runs
          directory); marking it failed would clobber a healthy run.
        """
        if not self.runs_dir.is_dir():
            return
        now = time.time()
        for child in self.runs_dir.iterdir():
            run_file = child / "run.json"
            if not run_file.is_file():
                continue
            try:
                header = RunHeader.model_validate_json(run_file.read_text(encoding="utf-8"))
            except Exception:
                continue
            if header.status not in ("running", "pending"):
                continue

            last_ts = self._last_event_timestamp(child / "events.jsonl")
            if last_ts is not None:
                try:
                    if now - datetime.fromisoformat(last_ts).timestamp() < 60:
                        continue
                except ValueError:
                    pass

            header.status = "failed"
            header.completed_at = last_ts or header.completed_at
            # Persist inline rather than via _save_header, which takes the lock
            # and is not yet safe to use from __init__.
            try:
                run_file.write_text(header.model_dump_json(indent=2), encoding="utf-8")
            except OSError:
                continue

    @staticmethod
    def _last_event_timestamp(events_file: Path) -> str | None:
        """Read the final event's timestamp without loading the whole log."""
        if not events_file.is_file():
            return None
        try:
            with open(events_file, "rb") as handle:
                handle.seek(0, os.SEEK_END)
                size = handle.tell()
                handle.seek(max(0, size - 8192))
                tail = handle.read().decode("utf-8", "replace").strip().splitlines()
        except OSError:
            return None
        for line in reversed(tail):
            try:
                value = json.loads(line).get("ts")
            except (json.JSONDecodeError, AttributeError):
                continue
            if isinstance(value, str) and value:
                return value
        return None

    def has_active_run(self) -> bool:
        """Check whether a run is currently in progress."""
        with self._lock:
            if self.active_run is not None:
                if self.active_run.is_active():
                    return True
                # Clean up inactive run reference
                self.active_run = None
            return False

    def get_active_run_id(self) -> str | None:
        """Return active run_id if one is running."""
        with self._lock:
            if self.active_run is not None and self.active_run.is_active():
                return self.active_run.run_id
            return None

    def _save_header(self, header: RunHeader) -> None:
        """Persist run.json to disk."""
        run_dir = self.runs_dir / header.run_id
        run_dir.mkdir(parents=True, exist_ok=True)
        run_file = run_dir / "run.json"
        temp_file = run_dir / "run.json.tmp"
        with open(temp_file, "w", encoding="utf-8") as f:
            f.write(header.model_dump_json(indent=2))
        temp_file.replace(run_file)

    def _research_profile(self) -> tuple[str, dict[str, str]]:
        if self.desktop_setup is not None:
            return self.desktop_setup.snapshot()
        return self.settings.research_model, {}

    def _research_engine(self, model: str | None = None) -> tuple[Path, str] | None:
        if model is None:
            model, _ = self._research_profile()
        if self.settings.use_stub or not valid_model(model, self.settings.research_base_url):
            return None
        path, version = self.updater.selected() if self.updater else (self.settings.research_cli, SUPPORTED_VERSION)
        if path and path.is_absolute() and path.is_file() and os.access(path, os.X_OK):
            return path, version
        return None

    @property
    def research_available(self) -> bool:
        return self._research_engine() is not None

    def research_summary(self) -> tuple[str, str]:
        """Return non-secret (model, version) metadata for the local v1 engine."""
        model, _ = self._research_profile()
        engine = self._research_engine(model)
        version = engine[1] if engine is not None else ""
        return model, version

    @property
    def legacy_available(self) -> bool:
        return self.settings.use_stub or tradingagents_compatibility().compatible

    def _research_result(self, run_id: str) -> tuple[RunHeader, RunReport] | None:
        """Read a terminal run's own archive; never guess based on ticker/date alone."""
        if not RESEARCH_RUN_ID.fullmatch(run_id):
            return None
        try:
            root = self.runs_dir.resolve()
            run_file = root / run_id / "run.json"
            if run_file.resolve() != run_file or not run_file.is_file():
                return None
            header = RunHeader.model_validate_json(run_file.read_bytes())
            if (
                header.run_id != run_id
                or header.config.get("engine") != "research-v1"
                or header.status not in {"completed", "failed"}
                or not RESEARCH_TICKER.fullmatch(header.ticker)
                or date.fromisoformat(header.trade_date).isoformat() != header.trade_date
            ):
                return None
            report_file = (
                self.settings.logs_dir.resolve() / header.ticker / header.trade_date
                / "reports" / f"research-v1-{run_id}.md"
            )
            if report_file.resolve() != report_file or not report_file.is_file():
                return None
            with report_file.open("rb") as handle:
                content = handle.read(2 * FRAME_BYTES + 1)
            if len(content) > 2 * FRAME_BYTES:
                return None
            markdown = content.decode("utf-8")
            if not markdown.strip():
                return None
        except (OSError, RuntimeError, ValueError):
            return None
        return header, RunReport(run_id=run_id, markdown=markdown, complete=header.status == "completed")

    def get_run_report(self, run_id: str) -> RunReport | None:
        result = self._research_result(run_id)
        return result[1] if result is not None else None

    def start_run(self, config: RunConfig) -> RunHeader:
        """Start a new run, enforcing single active run constraint."""
        with self._lock:
            if self.active_run is not None:
                if self.active_run.is_active():
                    raise RunConflictError(f"A run is already active: {self.active_run.run_id}")
                self.active_run = None

            # Snapshot the versioned executable before allocating the run. A
            # later update can only affect the next run, not this snapshot.
            research_model, credentials = self._research_profile()
            research_engine = self._research_engine(research_model)
            if config.engine is None:
                engine = "research-v1" if research_engine and not config.use_stub else "legacy"
                config = config.model_copy(update={"engine": engine})
            if config.parent_run_id is not None and config.engine != "research-v1":
                raise ValueError("A follow-up requires the TradingAgents v1 research engine.")
            if config.engine == "legacy" and not (self.settings.use_stub or config.use_stub or self.legacy_available):
                raise ResearchUnavailableError(
                    "Configure TradingAgents v1 or install the optional classic engine with pip install '.[legacy]'."
                )
            trade_date = config.trade_date or datetime.now(timezone.utc).strftime("%Y-%m-%d")
            ticker = config.ticker
            if config.engine == "research-v1":
                if research_engine is None or config.use_stub:
                    raise ResearchUnavailableError("TradingAgents v1 is not configured for this run.")
                ticker = ticker.strip().upper()
                if not RESEARCH_TICKER.fullmatch(ticker):
                    raise ValueError("Invalid ticker for TradingAgents v1.")
                if date.fromisoformat(trade_date).isoformat() != trade_date:
                    raise ValueError("Use an ISO date (YYYY-MM-DD) for TradingAgents v1.")

            parent_markdown = None
            if config.parent_run_id is not None:
                if not (config.question or "").strip():
                    raise ValueError("Enter a question for the follow-up.")
                prior = self._research_result(config.parent_run_id)
                if prior is None or not prior[1].complete:
                    raise ValueError("A follow-up requires an available, completed research report.")
                parent, report = prior
                if (parent.ticker, parent.trade_date) != (ticker, trade_date):
                    raise ValueError("A follow-up must keep the original ticker and analysis cutoff.")
                parent_markdown = report.markdown

            while True:
                run_id = uuid.uuid4().hex[:8]
                run_dir = self.runs_dir / run_id
                try:
                    run_dir.mkdir()
                    break
                except FileExistsError:
                    continue

            header = RunHeader(
                run_id=run_id,
                status="pending",
                ticker=ticker,
                trade_date=trade_date,
                created_at=utc_now_iso(),
                config=config.model_dump(exclude={"parent_run_id"} if config.parent_run_id is None else None),
            )
            self._save_header(header)

            event_bus = EventBus(run_dir=run_dir, run_id=run_id)
            cancel_token = CancellationToken()

            def on_header_update(updated_header: RunHeader) -> None:
                self._save_header(updated_header)
                with self._lock:
                    if self.active_run is not None and self.active_run.run_id == updated_header.run_id:
                        self.active_run.header = updated_header

            use_stub = config.use_stub or self.settings.use_stub
            if config.engine == "research-v1":
                assert research_engine is not None
                executable, version = research_engine
                runner = ResearchCliRunner(
                    header, config, event_bus, cancel_token, on_header_update,
                    self.settings.logs_dir, executable, research_model,
                    self.settings.research_base_url, parent_markdown=parent_markdown, expected_version=version,
                    credential_overrides=credentials,
                )
            elif use_stub:
                runner = StubRunner(
                    header=header,
                    config=config,
                    event_bus=event_bus,
                    cancel_token=cancel_token,
                    on_header_update=on_header_update,
                )
            else:
                runner = UpstreamRunner(
                    header=header,
                    config=config,
                    event_bus=event_bus,
                    cancel_token=cancel_token,
                    on_header_update=on_header_update,
                    logs_dir=self.settings.logs_dir,
                )

            thread = threading.Thread(target=runner.run, name=f"run-{run_id}", daemon=True)
            active = ActiveRun(
                run_id=run_id,
                header=header,
                event_bus=event_bus,
                cancel_token=cancel_token,
                thread=thread,
            )
            self.active_run = active
            thread.start()

            return header

    def get_run(self, run_id: str) -> RunHeader | None:
        """Retrieve run header from memory if active or from disk."""
        with self._lock:
            if self.active_run is not None and self.active_run.run_id == run_id:
                return self.active_run.header

        run_file = self.runs_dir / run_id / "run.json"
        if not run_file.is_file():
            return None

        try:
            with open(run_file, encoding="utf-8") as f:
                data = json.load(f)
            return RunHeader.model_validate(data)
        except Exception as err:
            logger.warning("Failed to parse %s: %s", run_file, err)
            return None

    def list_runs(self) -> list[RunHeader]:
        """Return history index of all runs from runs directory, newest first."""
        results: list[RunHeader] = []
        if not self.runs_dir.is_dir():
            return results

        for child in self.runs_dir.iterdir():
            if not child.is_dir():
                continue
            run_id = child.name
            with self._lock:
                if self.active_run is not None and self.active_run.run_id == run_id:
                    results.append(self.active_run.header)
                    continue
            run_file = child / "run.json"
            if run_file.is_file():
                try:
                    with open(run_file, encoding="utf-8") as f:
                        data = json.load(f)
                    results.append(RunHeader.model_validate(data))
                except Exception:
                    continue

        results.sort(key=lambda r: r.created_at, reverse=True)
        return results

    def cancel_run(self, run_id: str) -> bool:
        """Cooperatively cancel a running run. Returns True if cancelled, raises otherwise."""
        with self._lock:
            if self.active_run is not None and self.active_run.run_id == run_id:
                if self.active_run.is_active():
                    self.active_run.cancel_token.cancel()
                    return True
                raise RunNotRunningError("Run is not running")

        run = self.get_run(run_id)
        if run is None:
            raise RunNotFoundError(f"Run {run_id} not found")
        raise RunNotRunningError(f"Run {run_id} is not running (status: {run.status})")

    def get_event_bus(self, run_id: str) -> EventBus | None:
        """Get the EventBus for a run (either active or file-backed)."""
        with self._lock:
            if self.active_run is not None and self.active_run.run_id == run_id:
                return self.active_run.event_bus

        run_dir = self.runs_dir / run_id
        if run_dir.is_dir():
            return EventBus(run_dir=run_dir, run_id=run_id)
        return None
