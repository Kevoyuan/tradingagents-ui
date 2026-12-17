"""Shared launcher shell tests with no real downloads or browser exits."""

import os
import pathlib
import subprocess
import sys

REPO = pathlib.Path(__file__).resolve().parents[1]


def resolve(project, script, command="resolve_tradingagents_ui_python", **extra):
    env = {**os.environ, "PROJECT_DIR": str(project), "LOG_FILE": str(project / "launch.log"), **extra}
    env.pop("PYTHONPATH", None)
    if "PYTHON" not in extra:
        env.pop("PYTHON", None)
    return subprocess.run(
        ["bash", "-c", f'source "$1"; {command}', "launcher-test", str(script)],
        env=env, capture_output=True, text=True, timeout=30, cwd=project,
    )


def test_ready_environment_does_not_execute_python(tmp_path):
    env = tmp_path / ".venv"
    (env / "bin").mkdir(parents=True)
    (env / "pyvenv.cfg").touch()
    for name in ("python", "trade-ui"):
        file = env / "bin" / name
        file.write_text("#!/bin/sh\nexit 99\n")
        file.chmod(0o700)
    packages = env / "lib" / "python3.11" / "site-packages"
    for package in ("tradingagents_ui", "fastapi", "uvicorn", "pydantic", "python_dotenv"):
        (packages / f"{package}-1.0.dist-info").mkdir(parents=True)
        (packages / f"{package}-1.0.dist-info" / "METADATA").touch()
    result = resolve(tmp_path, REPO / "scripts" / "python-env.sh")
    assert result.returncode == 0, result.stderr
    assert result.stdout.strip() == str(env / "bin" / "python")


def test_custom_python_without_streamlit_is_accepted():
    result = resolve(REPO, REPO / "scripts" / "python-env.sh", PYTHON=sys.executable)
    assert result.returncode == 0, result.stderr
    assert result.stdout.strip() == sys.executable


def test_reuses_frontend_assets_without_rebuilding(tmp_path):
    assets = tmp_path / "trade_ui" / "static" / "assets"
    assets.mkdir(parents=True)
    (assets.parent / "index.html").write_text("<html>ready</html>")
    (assets / "app.js").write_text("export {};")
    result = resolve(tmp_path, REPO / "scripts" / "python-env.sh", "ensure_frontend")
    assert result.returncode == 0, result.stderr
    assert not (tmp_path / "launch.log").exists()


def test_only_builds_frontend_once(tmp_path):
    scripts = tmp_path / "scripts"
    scripts.mkdir()
    (scripts / "build-frontend.sh").write_text(
        '#!/bin/sh\nmkdir -p "$PROJECT_DIR/trade_ui/static/assets"\n'
        'echo html > "$PROJECT_DIR/trade_ui/static/index.html"\n'
        'echo js > "$PROJECT_DIR/trade_ui/static/assets/app.js"\n'
        'echo build >> "$PROJECT_DIR/build-count"\n'
    )
    cmd = "ensure_frontend && ensure_frontend"
    result = resolve(tmp_path, REPO / "scripts" / "python-env.sh", cmd)
    assert result.returncode == 0, result.stderr
    assert (tmp_path / "build-count").read_text() == "build\n"
