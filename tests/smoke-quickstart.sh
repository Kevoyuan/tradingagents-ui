#!/bin/bash
# Test the public launcher from a clean home. Only the candidate source comes
# from the checked-out CI commit instead of the public default branch.
set -euo pipefail
cd "$(dirname "$0")/.."
temp="$(mktemp -d)"
trap 'rm -rf "$temp"' EXIT
mkdir -p "$temp/home" "$temp/bin"
git archive --prefix=quickstart-test/ --output="$temp/source.tgz" HEAD
export QUICKSTART_TEST_ARCHIVE="$temp/source.tgz"
cat > "$temp/bin/curl" <<'CURL'
#!/bin/bash
for arg in "$@"; do
  case "$arg" in
    https://api.github.com/repos/Kevoyuan/tradingagents-ui/commits/*)
      echo 0000000000000000000000000000000000000001; exit ;;
    https://codeload.github.com/Kevoyuan/tradingagents-ui/*)
      cp "$QUICKSTART_TEST_ARCHIVE" "${@: -1}"; exit ;;
  esac
done
exec /usr/bin/curl "$@"
CURL
# Avoid taking UI focus in CI.
printf '#!/bin/sh\nexit 0\n' > "$temp/bin/open"
chmod +x "$temp/bin/curl" "$temp/bin/open"
start() {
  env -u BASH_ENV HOME="$temp/home" XDG_CACHE_HOME="$temp/home/cache" XDG_DATA_HOME="$temp/home/data" \
    PATH="$temp/bin:/usr/bin:/bin" /bin/bash scripts/quickstart.sh
}
url="$(start | sed -n 's/^TradingAgents UI: //p')"
test -n "$url"
curl --noproxy '*' -fsS "$url" | grep -q '<title>TradingAgents UI</title>'
curl --noproxy '*' -fsS "${url}api/desktop/setup" | grep -q '"configured":false'
run="$(curl --noproxy '*' -fsS -H 'Content-Type: application/json' \
  -d '{"ticker":"AAPL","engine":"legacy","use_stub":true}' "${url}api/runs")"
run_id="$(printf '%s' "$run" | python3 -c 'import json,sys; print(json.load(sys.stdin)["run_id"])')"
for ((i=0;i<100;i++)); do
  if curl --noproxy '*' -fsS "${url}api/runs/$run_id" | grep -q '"status":"completed"'; then break; fi
  sleep .1
done
curl --noproxy '*' -fsS "${url}api/runs/$run_id" | grep -q '"status":"completed"'
test "$(start)" = "TradingAgents UI: $url"
echo "Quick start: clean install, no-key demo, and reuse verified."
