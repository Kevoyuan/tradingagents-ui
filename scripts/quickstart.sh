#!/bin/bash
# Public quick start. No sudo, global installs, or shell profile edits.
set -euo pipefail
umask 077
unset PYTHONPATH PYTHONHOME
REPO=Kevoyuan/tradingagents-ui
REF="${1:-main}"
[[ "$REF" =~ ^[A-Za-z0-9][A-Za-z0-9._/-]*$ ]] || { echo "Invalid GitHub ref." >&2; exit 1; }
case "$(uname -s):$(uname -m)" in
  Darwin:arm64|Darwin:aarch64)
    platform=darwin-arm64; target=aarch64-apple-darwin
    node_sha=3c50870c74752340f1413be9b5005f1b1d71dbbe8e1a890a9425568614a75b5b
    uv_sha=8f7fbf1708399b921857bce71e1d60f0d3ccf52a30caebc1c1a2f175dce13ab6 ;;
  Darwin:x86_64)
    platform=darwin-x64; target=x86_64-apple-darwin
    node_sha=c31d8e8e0312aa534472f9bbc08745cc00df11ec32038a29a52c34a486478741
    uv_sha=922b460202707dd5f4ccacbadbe7f6a546cc46e82a99bf50ca99a7977a78eddd ;;
  Linux:arm64|Linux:aarch64)
    platform=linux-arm64; target=aarch64-unknown-linux-gnu
    node_sha=c43161714546e5d65752727747aa2cec49248b03429bc26d406a8c1b097cee85
    uv_sha=befa1a59c91e96eb601b0fd9a97c03dd666f17baba644b2b4db9c59a767e387e ;;
  Linux:x86_64)
    platform=linux-x64; target=x86_64-unknown-linux-gnu
    node_sha=041b90ba23e6cdf953295aa9eb437e4eba1e161eb492d52b63c1860ae428a463
    uv_sha=6426a73c3837e6e2483ee344cbc00f36394d179afcba6183cb77437e67db4af0 ;;
  *) echo "Quick start supports macOS and glibc Linux (arm64 or x86_64)." >&2; exit 1 ;;
esac
root="${XDG_CACHE_HOME:-$HOME/.cache}/tradingagents-ui/quickstart"
case "$platform" in
  darwin-*) state="$HOME/Library/Application Support/TradingAgents UI" ;;
  linux-*) state="${XDG_DATA_HOME:-$HOME/.local/share}/tradingagents-ui" ;;
esac
mkdir -p "$root" "$state"
tmp="$(mktemp -d "$root/download.XXXXXXXX")"
lock=""
cleanup() {
  rm -rf -- "$tmp"
  if [[ -n "$lock" ]]; then rmdir "$lock"; fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
fetch() { curl --fail --silent --show-error --location --proto '=https' --retry 2 --connect-timeout 15 "$@"; }
unpack_verified() {
  local sum="$1" url="$2" dest="$3"
  fetch "$url" -o "$tmp/runtime.tar.gz"
  printf '%s  %s\n' "$sum" "$tmp/runtime.tar.gz" | shasum -a 256 -c - >/dev/null
  mkdir "$tmp/runtime"
  tar -xzf "$tmp/runtime.tar.gz" --strip-components=1 -C "$tmp/runtime"
  mv "$tmp/runtime" "$dest"
}
running_url() {
  local port headers
  [[ -r "$state/port" ]] && read -r port < "$state/port" || return 1
  [[ "$port" =~ ^[0-9]{1,5}$ ]] || return 1
  headers="$(curl --noproxy '*' -fsSi --max-time 1 "http://127.0.0.1:$port/health" 2>/dev/null)" || return 1
  grep -Eiq '^x-tradingagents-ui: 1[[:space:]]*$' <<<"$headers" || return 1
  printf 'http://127.0.0.1:%s/\n' "$port"
}
open_ui() {
  printf 'TradingAgents UI: %s\n' "$1"
  case "$platform" in
    darwin-*) open "$1" || true ;;
    linux-*) if [[ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]] && command -v xdg-open >/dev/null; then xdg-open "$1" >/dev/null 2>&1 || true; fi ;;
  esac
}
url="$(running_url || true)"
if [[ -n "$url" ]]; then open_ui "$url"; exit 0; fi

revision="$(fetch -H 'Accept: application/vnd.github.sha' "https://api.github.com/repos/$REPO/commits/$REF")"
[[ "$revision" =~ ^[0-9a-f]{40}$ ]] || { echo "GitHub did not return a commit for $REF." >&2; exit 1; }
app="$root/$revision"
engine="$app/engine/node_modules/@tauric/tradingagents-$platform/bin/tradingagents"
if [[ ! -f "$app/.ready" ]]; then
  candidate_lock="$root/install.lock"
  mkdir "$candidate_lock" 2>/dev/null || { echo "An install is already in progress. Try again after it finishes." >&2; exit 1; }
  lock="$candidate_lock"
  if [[ ! -f "$app/.ready" ]]; then
    echo "First launch: downloading and preparing TradingAgents UI. No system changes." >&2
    uv_dir="$root/uv-0.11.26-$target"
    node_dir="$root/node-22.24.0-$platform"
    if [[ ! -x "$uv_dir/uv" ]]; then
      unpack_verified "$uv_sha" "https://github.com/astral-sh/uv/releases/download/0.11.26/uv-$target.tar.gz" "$uv_dir"
    fi
    if [[ ! -x "$node_dir/bin/npm" ]]; then
      unpack_verified "$node_sha" "https://nodejs.org/dist/v22.24.0/node-v22.24.0-$platform.tar.gz" "$node_dir"
    fi
    export PATH="$node_dir/bin:$PATH"
    export UV_CACHE_DIR="$root/uv-cache" UV_PYTHON_INSTALL_DIR="$root/python"
    export npm_config_cache="$root/npm-cache" npm_config_ignore_scripts=true
    mkdir -p "$app"
    fetch "https://codeload.github.com/$REPO/tar.gz/$revision" -o "$tmp/app.tar.gz"
    tar -xzf "$tmp/app.tar.gz" --strip-components=1 -C "$app"
    "$uv_dir/uv" venv --python 3.12 --managed-python "$app/.venv"
    "$uv_dir/uv" pip install --python "$app/.venv/bin/python" -e "$app"
    bash "$app/scripts/build-frontend.sh"
    npm install --prefix "$app/engine" --ignore-scripts --no-audit --no-fund --save-exact @tauric/tradingagents@1.0.3
    "$engine" --version | grep -Fx 1.0.3
    touch "$app/.ready"
  fi
fi
cd "$app"
TRADINGAGENTS_RESEARCH_CLI="$engine" nohup "$app/.venv/bin/python" -m trade_ui.desktop </dev/null >>"$state/server.log" 2>&1 &
for ((i=0;i<150;i++)); do
  url="$(running_url || true)"
  if [[ -n "$url" ]]; then open_ui "$url"; exit 0; fi
  sleep .1
done
printf 'TradingAgents UI did not start. Log: %s\n' "$state/server.log" >&2
exit 1
