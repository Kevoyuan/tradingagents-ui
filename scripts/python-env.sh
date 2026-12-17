#!/usr/bin/env bash
# Resolve the app's Python and build only what's missing.
: "${PROJECT_DIR:?PROJECT_DIR must be set}"
: "${PYTHON_VERSION:=${TRADINGAGENTS_UI_PYTHON_VERSION:-3.11}}"
: "${LOG_FILE:=/dev/stderr}"

log_python_env() {
  printf '%s\n' "$*" >>"${LOG_FILE}"
}

# Fast path for a normal uv/pip project venv. Read installation metadata
# rather than starting Python and importing a web framework on every launch.
managed_python_ready() {
  local bin="$1" venv="${1%/bin/*}" site package dist present
  [[ -x "$bin" && -f "$venv/pyvenv.cfg" && -x "$venv/bin/trade-ui" ]] || return 1
  for site in "$venv"/lib/python*/site-packages; do
    [[ -d "$site" ]] || continue
    for package in tradingagents_ui fastapi uvicorn pydantic python_dotenv; do
      present=false
      for dist in "$site"/"$package"-*.dist-info/METADATA; do
        if [[ -f "$dist" ]]; then present=true; break; fi
      done
      [[ "$present" == true ]] || break
    done
    [[ "$present" == true ]] && return 0
  done
  return 1
}

python_ready() {
  if managed_python_ready "$1"; then return 0; fi
  [[ -x "$1" ]] && "$1" -I -c '
import sys
from importlib.metadata import distribution
from importlib.util import find_spec
distribution("tradingagents-ui")
raise SystemExit(not (sys.version_info >= (3, 10) and all(
    find_spec(m) for m in ("trade_ui", "fastapi", "uvicorn", "pydantic", "dotenv")
)))
' >/dev/null 2>&1
}

resolve_tradingagents_ui_python() {
  local candidate uv_bin venv="${PROJECT_DIR}/.venv"
  # App-local environments first; don't probe a list of unrelated Python installs.
  for candidate in "${PYTHON:-}" "$venv/bin/python" "${PROJECT_DIR}/venv/bin/python"; do
    if [[ -n "$candidate" ]] && python_ready "$candidate"; then
      printf '%s\n' "$candidate"
      return 0
    fi
  done
  # The previous launchers accepted a suitable python3 on PATH. Keep that
  # path, but never confuse a bare interpreter with an installed app.
  candidate="$(command -v python3 2>/dev/null || true)"
  if [[ -n "$candidate" ]] && python_ready "$candidate"; then
    printf '%s\n' "$candidate"
    return 0
  fi
  uv_bin="$(command -v uv 2>/dev/null || true)"
  if [[ -z "$uv_bin" ]]; then
    log_python_env "TradingAgents UI requires an installed Python environment or uv: https://docs.astral.sh/uv/"
    return 1
  fi
  log_python_env "Installing TradingAgents UI into ${venv}"
  if [[ ! -x "$venv/bin/python" ]]; then
    "$uv_bin" venv --python "$PYTHON_VERSION" "$venv" >>"$LOG_FILE" 2>&1 || return 1
  fi
  "$uv_bin" pip install --python "$venv/bin/python" -e "$PROJECT_DIR" >>"$LOG_FILE" 2>&1 || return 1
  if ! python_ready "$venv/bin/python"; then
    log_python_env "The installed FastAPI runtime could not be found in ${venv}."
    return 1
  fi
  printf '%s\n' "$venv/bin/python"
}

frontend_ready() {
  local root="${PROJECT_DIR}/trade_ui/static" asset
  [[ -s "$root/index.html" ]] || return 1
  for asset in "$root"/assets/*.js; do [[ -s "$asset" ]] && return 0; done
  return 1
}

ensure_frontend() {
  if frontend_ready; then return 0; fi
  log_python_env "Building the frontend once; Node.js and npm are required."
  bash "${PROJECT_DIR}/scripts/build-frontend.sh" >>"$LOG_FILE" 2>&1 || return 1
  if ! frontend_ready; then
    log_python_env "The frontend build did not produce the static app."
    return 1
  fi
}
