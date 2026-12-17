#!/usr/bin/env bash
# Shared local identity probe for terminal and desktop launchers.
ui_server_health() {
  local url="http://127.0.0.1:$1" response engines
  response="$(curl -fsS -i --noproxy '*' --connect-timeout 0.25 --max-time 1 "$url/health" 2>/dev/null)" || return 1
  [[ "$response" =~ '"status"'[[:space:]]*:[[:space:]]*'"ok"' ]] || return 1
  if [[ "$response" == *"x-tradingagents-ui: 1"* || "$response" == *"X-TradingAgents-UI: 1"* ]]; then
    return 0
  fi
  # Reuse already-running builds from before the app-specific health header.
  engines="$(curl -fsS --noproxy '*' --connect-timeout 0.25 --max-time 1 "$url/api/engines" 2>/dev/null)" || return 1
  [[ "$engines" =~ '"research_v1"'[[:space:]]*: && "$engines" =~ '"legacy"'[[:space:]]*: ]]
}

ui_port_is_busy() {
  command -v lsof >/dev/null 2>&1 && lsof -nP -iTCP:"$1" -sTCP:LISTEN >/dev/null 2>&1
}

# Standard tool locations are missing from PATH when a native macOS app is
# opened through Finder. Preserve any caller-provided PATH priority.
ui_tool_path() {
  export PATH="${PATH}:${HOME}/.local/bin:${HOME}/.cargo/bin:/opt/homebrew/bin:/usr/local/bin"
}
