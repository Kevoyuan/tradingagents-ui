"""The packaged first-run setup is local, private, and never needs a terminal."""

from fastapi.testclient import TestClient

from trade_ui.server.app import create_app
from trade_ui.server.desktop_setup import DesktopSetup

ORIGIN = "http://127.0.0.1:8501"


def test_first_run_store_and_api(tmp_path, monkeypatch):
    engine = tmp_path / "tradingagents"
    engine.write_text("test fixture")
    engine.chmod(0o700)
    monkeypatch.setenv("TRADINGAGENTS_RESEARCH_CLI", str(engine))
    monkeypatch.setenv("TRADINGAGENTS_LOGS_DIR", str(tmp_path / "logs"))
    setup = DesktopSetup(tmp_path / "credentials.json")
    app = create_app(runs_dir=tmp_path / "runs", desktop_setup=setup)
    with TestClient(app, base_url=ORIGIN, client=("127.0.0.1", 50000)) as client:
        status = client.get("/api/engines").json()
        assert status["desktop_setup"] and not status["research_v1"]
        assert client.get("/api/desktop/setup").json()["configured"] is False
        payload = {"model": "deepseek/deepseek-v4-flash", "api_key": "test-key-not-returned"}
        foreign = client.put("/api/desktop/setup", headers={"Origin": "https://example.com"}, json=payload)
        assert foreign.status_code == 403
        assert client.put("/api/desktop/setup", json=payload).status_code == 403
        assert not setup.path.exists()
        saved = client.put("/api/desktop/setup", headers={"Origin": ORIGIN}, json=payload)
        assert saved.status_code == 200 and saved.json()["configured"] is True
        assert "test-key-not-returned" not in saved.text
        assert "test-key-not-returned" not in client.get("/api/desktop/setup").text
        assert client.get("/api/engines").json()["research_v1"] is True
        assert setup.path.stat().st_mode & 0o777 == 0o600
        assert setup.snapshot()[1] == {"DEEPSEEK_API_KEY": "test-key-not-returned"}


def test_setup_is_not_exposed_in_the_regular_launch(tmp_path, monkeypatch):
    monkeypatch.setenv("TRADINGAGENTS_LOGS_DIR", str(tmp_path / "logs"))
    app = create_app(runs_dir=tmp_path / "runs")
    with TestClient(app, client=("127.0.0.1", 50000)) as client:
        assert client.get("/api/desktop/setup").status_code == 404
        assert "desktop_setup" not in client.get("/api/engines").json()
