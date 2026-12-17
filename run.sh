#!/bin/bash
# Run TradingAgents UI through the local launcher wrapper.
set -euo pipefail
unset PYTHONPATH

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
LOG_FILE="${TRADINGAGENTS_UI_LOG_FILE:-/dev/stderr}"
source "${PROJECT_DIR}/scripts/local-server.sh"
source "${PROJECT_DIR}/scripts/python-env.sh"
ui_tool_path

UI_PORT="${TRADINGAGENTS_UI_PORT:-8501}"
port_arg=false
reuse_local=true
previous=""
for arg in "$@"; do
  case "$arg" in
    --help|-h)
      cd "$PROJECT_DIR"
      PYTHON_BIN="$(resolve_tradingagents_ui_python)"
      exec "$PYTHON_BIN" -m trade_ui.cli --help
      ;;
    --lan) reuse_local=false ;;
  esac
  if [[ "$previous" == "--host" && "$arg" != "127.0.0.1" && "$arg" != "localhost" && "$arg" != "::1" ]]; then
    reuse_local=false
  fi
  if [[ "$previous" == "--port" ]]; then
    UI_PORT="$arg"
    port_arg=true
  fi
  previous="$arg"
done

if [[ "$reuse_local" == true ]] && ui_server_health "$UI_PORT"; then
  printf 'TradingAgents UI is already running at http://localhost:%s\n' "$UI_PORT"
  if command -v open >/dev/null 2>&1; then open "http://localhost:$UI_PORT" || true; fi
  exit 0
fi
if ui_port_is_busy "$UI_PORT"; then
  printf 'Port %s is already in use by another process. Use ./run.sh --port 8502.\n' "$UI_PORT" >&2
  exit 1
fi

cd "$PROJECT_DIR"
PYTHON_BIN="$(resolve_tradingagents_ui_python)"
ensure_frontend
if [[ "$port_arg" == false && -n "${TRADINGAGENTS_UI_PORT:-}" ]]; then
  set -- --port "$UI_PORT" "$@"
fi
exec "$PYTHON_BIN" -m trade_ui.cli "$@"
