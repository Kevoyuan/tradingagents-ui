#!/bin/bash
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
STATE="${HOME}/Library/Application Support/TradingAgents UI"
mkdir -p -m 700 "$STATE"
LOG="$STATE/server.log"

running_url() {
  local port response
  [[ -r "$STATE/port" ]] || return 1
  read -r port <"$STATE/port" || return 1
  [[ "$port" =~ ^[0-9]{1,5}$ ]] || return 1
  response="$(/usr/bin/curl -fsi --noproxy '*' --max-time 1 "http://127.0.0.1:$port/health" 2>/dev/null)" || return 1
  [[ "$response" == *"x-tradingagents-ui: 1"* ]] || return 1
  printf 'http://127.0.0.1:%s/\n' "$port"
}

url="$(running_url || true)"
if [[ -z "$url" ]]; then
  /usr/bin/nohup "$HERE/TradingAgentsBackend" </dev/null >>"$LOG" 2>&1 &
  for ((i=0; i<100; i++)); do
    url="$(running_url || true)"
    [[ -z "$url" ]] || break
    sleep 0.1
  done
fi
if [[ -z "$url" ]]; then
  if [[ "${TRADINGAGENTS_DESKTOP_TEST:-}" != 1 ]]; then
    /usr/bin/osascript -e 'display alert "TradingAgents UI could not start" message "See server.log in Library/Application Support/TradingAgents UI." as critical' || true
  fi
  exit 1
fi
if [[ "${TRADINGAGENTS_DESKTOP_TEST:-}" == 1 ]]; then
  printf '%s\n' "$url"
else
  /usr/bin/open "$url"
fi
