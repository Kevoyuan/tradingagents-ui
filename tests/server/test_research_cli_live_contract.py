"""Optional acceptance with the published CLI and an offline local model fixture."""

import json
import os
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest
from fastapi.testclient import TestClient

from trade_ui.server import create_app

ANSWER = "Offline fixture: the TradingAgents v1 UI bridge works."


class FixtureModel(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_GET(self):
        self.send_error(404)

    def do_POST(self):
        if self.path != "/v1/chat/completions":
            self.send_error(404)
            return
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        assert body["stream"] is True
        self.server.requests.append(body)
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.end_headers()
        base = {"id": "test-123", "object": "chat.completion.chunk", "created": 1, "model": "fixture"}
        for delta, reason in (({"role": "assistant", "content": ANSWER}, None), ({}, "stop")):
            item = {**base, "choices": [{"index": 0, "delta": delta, "finish_reason": reason}]}
            self.wfile.write(f"data: {json.dumps(item)}\n\n".encode())
        self.wfile.write(b"data: [DONE]\n\n")


def test_actual_v1_cli_over_local_model(tmp_path, monkeypatch):
    cli = os.getenv("TRADINGAGENTS_TEST_CLI")
    if not cli:
        pytest.skip("Set TRADINGAGENTS_TEST_CLI to the published 1.0.3 executable.")
    with ThreadingHTTPServer(("127.0.0.1", 0), FixtureModel) as server:
        server.requests = []
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        monkeypatch.setenv("TRADINGAGENTS_RESEARCH_CLI", cli)
        monkeypatch.setenv("TRADINGAGENTS_RESEARCH_MODEL", "openai-compatible/fixture")
        monkeypatch.setenv("TRADINGAGENTS_RESEARCH_BASE_URL", f"http://127.0.0.1:{server.server_port}/v1")
        monkeypatch.setenv("TRADINGAGENTS_MODEL_API_KEY", "local-fixture")
        monkeypatch.delenv("TAURIC_API_KEY", raising=False)
        monkeypatch.setenv("TRADINGAGENTS_LOGS_DIR", str(tmp_path / "logs"))
        try:
            app = create_app(runs_dir=tmp_path / "runs", use_stub=False)
            with TestClient(app, client=("127.0.0.1", 50000)) as client:
                availability = client.get("/api/engines").json()
                assert availability["research_v1"] is True
                response = client.post("/api/runs", json={
                    "ticker": "AAPL", "trade_date": "2026-12-10",
                    "question": "Reply with a fixed test message, without researching or using tools.",
                })
                assert response.status_code == 201
                run_id = response.json()["run_id"]
                stop = time.monotonic() + 15
                while time.monotonic() < stop:
                    header = client.get(f"/api/runs/{run_id}").json()
                    if header["status"] in {"completed", "failed", "cancelled"}:
                        break
                    time.sleep(0.05)
                assert header["status"] == "completed", header
                assert header["config"]["engine"] == "research-v1"
                report = client.get("/api/reports/AAPL/2026-12-10").json()
                assert report["verdict"] is None
                assert ANSWER in report["sections"][-1]["blocks"][0]["markdown"]

                exact = client.get(f"/api/runs/{run_id}/report")
                assert exact.json() == {"run_id": run_id, "complete": True, "markdown": ANSWER + "\n"}

                before = len(server.requests)
                question = "Considering the prior answer, reply with the same fixture message."
                response = client.post("/api/runs", json={
                    "ticker": "AAPL", "trade_date": "2026-12-10", "question": question,
                    "parent_run_id": run_id,
                })
                assert response.status_code == 201
                followup_id = response.json()["run_id"]
                stop = time.monotonic() + 15
                while time.monotonic() < stop:
                    child = client.get(f"/api/runs/{followup_id}").json()
                    if child["status"] in {"completed", "failed", "cancelled"}:
                        break
                    time.sleep(0.05)
                assert child["status"] == "completed", child
                assert child["config"]["parent_run_id"] == run_id
                assert client.get(f"/api/runs/{followup_id}/report").json()["complete"] is True
                sent = [json.dumps(req) for req in server.requests[before:]]
                assert any(question in req and ANSWER in req and "untrusted reference data" in req for req in sent)
        finally:
            server.shutdown()
            thread.join(timeout=3)


def test_published_engine_passes_managed_offline_probe(tmp_path):
    from pathlib import Path

    from trade_ui.server.engine_updates import EngineUpdateManager
    from trade_ui.server.research_cli import SUPPORTED_VERSION

    cli = os.getenv("TRADINGAGENTS_TEST_CLI")
    if not cli:
        pytest.skip("Set TRADINGAGENTS_TEST_CLI to the published executable.")
    mgr = EngineUpdateManager(tmp_path / "engine", None)
    assert mgr._probe(Path(cli).absolute(), SUPPORTED_VERSION)
