#!/bin/bash
# Start TradingAgents UI in the background and open it in a standalone app window.
set -euo pipefail

# Unset global PYTHONPATH to avoid Hermes-Agent cli.py shadowing tradingagents' cli package.
unset PYTHONPATH

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PORT="${TRADINGAGENTS_UI_PORT:-8501}"
HOST="${TRADINGAGENTS_UI_HOST:-localhost}"
URL="http://${HOST}:${PORT}"
LOG_DIR="${HOME}/Library/Logs/tradingagents-ui"
PID_FILE="${LOG_DIR}/server.pid"
LOG_FILE="${LOG_DIR}/server.log"
mkdir -p "${LOG_DIR}"
source "${PROJECT_DIR}/scripts/local-server.sh"
source "${PROJECT_DIR}/scripts/python-env.sh"
ui_tool_path

if ! ui_server_health "$PORT"; then
  if ui_port_is_busy "$PORT"; then
    log_python_env "Port ${PORT} is occupied by a different service."
    exit 1
  fi

  cd "${PROJECT_DIR}"
  : >"${LOG_FILE}"
  PYTHON_BIN="$(resolve_tradingagents_ui_python)"
  ensure_frontend
  nohup "${PYTHON_BIN}" -m trade_ui.cli --port "${PORT}" </dev/null >>"${LOG_FILE}" 2>&1 &
  server_pid=$!
  printf '%s\n' "$server_pid" >"${PID_FILE}"

  # Some systems take longer to import FastAPI, but fail immediately when
  # the child dies. Never sleep after the server has already answered.
  ready=false
  for ((attempt=0; attempt<150; attempt++)); do
    if ui_server_health "$PORT"; then ready=true; break; fi
    if ! kill -0 "$server_pid" 2>/dev/null; then break; fi
    sleep 0.1
  done
  if [[ "$ready" != true ]]; then
    log_python_env "TradingAgents UI did not become ready on port ${PORT}."
    exit 1
  fi
fi

if [ -d "/Applications/Google Chrome.app" ]; then
  chrome_has_ui_window="$(osascript \
    -e 'tell application "Google Chrome" to return (exists (some window whose URL of active tab contains "'"${HOST}:${PORT}"'"))' \
    2>/dev/null || true)"
  if [[ "${chrome_has_ui_window}" == "true" ]]; then
    osascript \
      -e 'tell application "Google Chrome" to set index of (some window whose URL of active tab contains "'"${HOST}:${PORT}"'") to 1' \
      >/dev/null 2>&1 || true
    open -a "Google Chrome"
  else
    open -na "Google Chrome" --args --app="${URL}" --user-data-dir="${LOG_DIR}/chrome-profile"
  fi
elif [ -d "/Applications/Microsoft Edge.app" ]; then
  open -na "Microsoft Edge" --args --app="${URL}" --user-data-dir="${LOG_DIR}/edge-profile"
else
  open "${URL}"
fi
