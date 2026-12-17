"""Managed engine updates do not overwrite or implicitly trust an installed CLI."""

from pathlib import Path

import pytest

from trade_ui.server.engine_updates import EngineUpdateManager
from trade_ui.server.research_cli import SUPPORTED_VERSION


def make_cli(path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("#!/bin/sh\n", encoding="utf-8")
    path.chmod(0o700)


@pytest.fixture
def updater(tmp_path, monkeypatch):
    baseline = tmp_path / "existing" / "tradingagents"
    make_cli(baseline)
    mgr = EngineUpdateManager(tmp_path / "managed", baseline)
    monkeypatch.setattr(mgr, "_latest", lambda: "1.0.4")

    def install(prefix, _version):
        make_cli(mgr.executable(prefix))

    monkeypatch.setattr(mgr, "_install", install)
    monkeypatch.setattr(mgr, "_probe", lambda path, _version: path.is_file())
    return mgr, baseline


def test_installs_exact_update_without_touching_original_and_never_downgrades(updater, monkeypatch):
    mgr, baseline = updater
    assert mgr.selected() == (baseline, SUPPORTED_VERSION)
    assert mgr.check() == "updated"
    path, version = mgr.selected()
    assert version == "1.0.4" and path != baseline and baseline.exists()
    assert mgr.check() == "current"
    monkeypatch.setattr(mgr, "_latest", lambda: "1.0.3")
    assert mgr.check() == "current"
    monkeypatch.setattr(mgr, "_latest", lambda: "1.0.10")
    assert mgr.check() == "updated"
    assert mgr.selected()[1] == "1.0.10"
    assert path.exists()  # A running task can still hold this immutable executable.


def test_bad_candidate_never_becomes_active(updater, monkeypatch):
    mgr, baseline = updater
    monkeypatch.setattr(mgr, "_probe", lambda *_: False)
    assert mgr.check() == "incompatible"
    assert mgr.selected() == (baseline, SUPPORTED_VERSION)
    assert not list(mgr.root.glob("v1.*-*"))


@pytest.mark.parametrize("version", ["2.0.0", "1.0.4-beta.1", "1.0.4;echo 1", "1.0.2"])
def test_only_newer_stable_v1_candidates_are_installed(updater, monkeypatch, version):
    mgr, baseline = updater
    monkeypatch.setattr(mgr, "_latest", lambda: version)
    monkeypatch.setattr(mgr, "_install", lambda *_: pytest.fail("Unsafe install"))
    assert mgr.check() in {"current", "unsupported"}
    assert mgr.selected() == (baseline, SUPPORTED_VERSION)


def test_failed_registry_check_preserves_working_managed_install(updater, monkeypatch):
    mgr, _ = updater
    assert mgr.check() == "updated"
    original = mgr.selected()

    def failure():
        raise OSError("network unavailable")

    monkeypatch.setattr(mgr, "_latest", failure)
    assert mgr.check() == "unavailable"
    assert mgr.selected() == original


def test_cli_probe_requires_matching_version_and_single_real_jsonl_answer():
    import json

    from trade_ui.server.engine_updates import PROBE_ANSWER, _valid_transcript

    def frame(kind, value, **extra):
        return json.dumps({"v": 1, **extra, "event": {"type": kind, **value}})

    hello = frame("session.started", {"version": "1.0.4"})
    answer = frame("turn.completed", {"answer": PROBE_ANSWER})
    assert _valid_transcript(hello + "\n" + answer, "1.0.4")
    assert not _valid_transcript(hello + "\n" + answer, "1.0.3")
    assert not _valid_transcript(answer, "1.0.4")
    assert not _valid_transcript(hello + "\n" + answer + "\n" + answer, "1.0.4")
    assert not _valid_transcript(
        hello + "\n" + frame("turn.completed", {"answer": PROBE_ANSWER}, parent="other"), "1.0.4",
    )


def test_shutting_down_during_install_does_not_activate_candidate(updater, monkeypatch):
    from threading import Event

    mgr, baseline = updater
    stopping = Event()
    install = mgr._install

    def install_and_stop(prefix, version):
        install(prefix, version)
        stopping.set()

    monkeypatch.setattr(mgr, "_install", install_and_stop)
    assert mgr.check(stopping) == "stopped"
    assert mgr.selected() == (baseline, SUPPORTED_VERSION)


def test_managed_engine_selects_verified_version_for_runtime_and_does_not_enable_lan(tmp_path, monkeypatch):
    from fastapi.testclient import TestClient

    from trade_ui.server.app import create_app

    monkeypatch.setenv("TRADINGAGENTS_RESEARCH_CLI", str(tmp_path / "not-installed"))
    monkeypatch.setenv("TRADINGAGENTS_RESEARCH_MODEL", "deepseek/fixture")
    monkeypatch.setenv("TRADINGAGENTS_RESEARCH_ENGINE_DIR", str(tmp_path / "managed"))
    monkeypatch.setenv("TRADINGAGENTS_LOGS_DIR", str(tmp_path / "logs"))
    application = create_app(runs_dir=tmp_path / "runs", use_stub=False, auto_update_engine=True)
    mgr = application.state.registry.updater
    prefix = mgr.root / "v1.0.4-01234567"
    make_cli(mgr.executable(prefix))
    mgr._activate(prefix)
    assert application.state.registry._research_engine() == (mgr.executable(prefix), "1.0.4")
    # Do not enter the lifespan in this test: no npm invocation.
    with_local_ip = TestClient(application, client=("127.0.0.1", 50001))
    assert with_local_ip.get("/api/engines").json()["research_auto_update"]
    on_lan = TestClient(application, client=("192.168.10.2", 50001))
    assert on_lan.get("/api/engines").json()["research_v1"] is False
    assert "research_auto_update" not in on_lan.get("/api/engines").json()
