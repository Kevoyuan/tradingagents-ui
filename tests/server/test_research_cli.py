"""Public HTTP and subprocess contract tests for the TradingAgents v1 runner."""
import json
import sys
import time

from fastapi.testclient import TestClient

from trade_ui.server import create_app


def _app(tmp_path, monkeypatch, code=None):
    monkeypatch.setenv("TRADINGAGENTS_LOGS_DIR", str(tmp_path / "logs"))
    monkeypatch.delenv("TRADINGAGENTS_RESEARCH_CLI", raising=False)
    monkeypatch.delenv("TRADINGAGENTS_RESEARCH_MODEL", raising=False)
    if code is not None:
        cli = tmp_path / "research-cli"
        cli.write_text(f"#!{sys.executable}\n" + code)
        cli.chmod(0o700)
        monkeypatch.setenv("TRADINGAGENTS_RESEARCH_CLI", str(cli))
        monkeypatch.setenv("TRADINGAGENTS_RESEARCH_MODEL", "deepseek/deepseek-v4-flash")
    return create_app(runs_dir=tmp_path / "runs", use_stub=False)


def _start(client):
    return client.post("/api/runs", json={
        "ticker": "AAPL", "trade_date": "2026-12-10", "engine": "research-v1",
        "question": "Compare the available evidence.",
    })


def _wait(client, run_id):
    stop = time.monotonic() + 5
    while time.monotonic() < stop:
        value = client.get(f"/api/runs/{run_id}").json()
        if value["status"] in {"completed", "failed", "cancelled"}:
            return value
        time.sleep(0.02)
    raise AssertionError("Run did not reach a terminal state")


def _script(body="", exit_code=0):
    return f"""
import json, os, sys
assert '--json' in sys.argv and '--model=deepseek/deepseek-v4-flash' in sys.argv
assert any('Compare' in x for x in sys.argv)
assert os.environ['TRADINGAGENTS_SYNC'] == 'off'
assert os.environ['TRADINGAGENTS_NO_UPDATE_CHECK'] == '1'
assert os.environ['HOME'] == os.environ['TRADINGAGENTS_HOME']
assert 'UNRELATED_TEST_SECRET' not in os.environ
seq = 0
def emit(event, **envelope):
    global seq
    seq += 1
    print(json.dumps({{'v': 1, 'seq': seq, 'session': 's1', 'event': event, **envelope}}), flush=True)
emit({{'type':'session.started','version':'1.0.3','model':'deepseek-v4-flash'}})
{body}
sys.exit({exit_code})
"""


def test_disabled_engine_is_rejected_without_silent_legacy_fallback(tmp_path, monkeypatch):
    with TestClient(_app(tmp_path, monkeypatch), client=("127.0.0.1", 50000)) as client:
        assert client.get("/api/engines").json()["research_v1"] is False
        resp = _start(client)
        assert resp.status_code == 503
        assert client.get("/api/runs").json() == []


def test_research_cli_runs_and_archives_sources_without_inventing_a_verdict(tmp_path, monkeypatch):
    monkeypatch.setenv("UNRELATED_TEST_SECRET", "must not pass to child")
    code = _script("""
emit({'type':'agent.started','agent':'equity','label':'Equity Research'}, run='t1.equity.1', parent='t1.main')
emit({'type':'agent.completed','report':'Evidence found.'}, run='t1.equity.1', parent='t1.main')
emit({'type':'turn.completed','answer':'Revenue grew [e7].',
      'usage':{'inputTokens':11,'outputTokens':5},
      'sources':[{'id':'e7','n':1,'tool':'price_history','label':'AAPL','source':'Tauric'}]})
""")
    with TestClient(_app(tmp_path, monkeypatch, code), client=("127.0.0.1", 50000)) as client:
        assert client.get("/api/engines").json()["research_v1"] is True
        response = _start(client)
        assert response.status_code == 201
        run_id = response.json()["run_id"]
        header = _wait(client, run_id)
        assert header["status"] == "completed", header
        assert header["verdict"] is None
        report = client.get("/api/reports/AAPL/2026-12-10").json()
        assert report["verdict"] is None
        md = report["sections"][-1]["blocks"][0]["markdown"]
        assert "Revenue grew [1]." in md
        assert "price_history" in md
        events = [json.loads(line) for line in (tmp_path / "runs" / run_id / "events.jsonl").read_text().splitlines()]
        assert any(e["kind"] == "agent_status" for e in events)
        assert all(e["kind"] != "verdict" for e in events)


def test_partial_terminal_answer_is_labeled_and_never_reported_complete(tmp_path, monkeypatch):
    code = _script("emit({'type':'turn.completed','answer':'Preliminary evidence.'})", exit_code=3)
    with TestClient(_app(tmp_path, monkeypatch, code), client=("127.0.0.1", 50000)) as client:
        run_id = _start(client).json()["run_id"]
        assert _wait(client, run_id)["status"] == "failed"
        report = client.get("/api/reports/AAPL/2026-12-10").json()
        assert "Partial" in report["sections"][-1]["blocks"][0]["markdown"]


def test_wrong_cli_version_and_cancelled_run_do_not_create_reports(tmp_path, monkeypatch):
    unexpected = _script("emit({'type':'turn.completed','answer':'Should not be archived.'})")
    unexpected = unexpected.replace("'version':'1.0.3'", "'version':'1.1.0'")
    with TestClient(_app(tmp_path, monkeypatch, unexpected), client=("127.0.0.1", 50000)) as client:
        run_id = _start(client).json()["run_id"]
        header = _wait(client, run_id)
        assert header["status"] == "failed"
        assert "verified TradingAgents CLI version" in header["error"]["message"]
        assert client.get("/api/reports").json() == []

    code = _script("import time; time.sleep(20)")
    with TestClient(_app(tmp_path, monkeypatch, code), client=("127.0.0.1", 50000)) as client:
        run_id = _start(client).json()["run_id"]
        assert client.post(f"/api/runs/{run_id}/cancel").is_success
        assert _wait(client, run_id)["status"] == "cancelled"
        assert client.get("/api/reports").json() == []


def test_research_backend_cannot_be_started_by_remote_lan_client(tmp_path, monkeypatch):
    app = _app(tmp_path, monkeypatch, _script("raise AssertionError('must not start')"))
    with TestClient(app, client=("192.0.2.3", 50000)) as client:
        assert client.get("/api/engines").json()["research_v1"] is False
        assert _start(client).status_code == 403
        assert client.post("/api/runs", json={"ticker": "AAPL"}).status_code == 403
        assert client.get("/api/runs").json() == []
