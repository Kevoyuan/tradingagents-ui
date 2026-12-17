#!/bin/bash
# Developer/CI command: build a self-contained .app and a drag-to-Applications DMG.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"
[[ "$(uname -s)" == Darwin ]] || { echo "Build on macOS."; exit 1; }
ARCH="$(uname -m)"
case "$ARCH" in arm64|x86_64) ;; *) echo "Unsupported CPU: $ARCH"; exit 1 ;; esac
NPM_ARCH="$ARCH"
[[ "$ARCH" != x86_64 ]] || NPM_ARCH=x64
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

bash scripts/build-frontend.sh
npm install --prefix "$WORK/npm" --ignore-scripts --no-audit --no-fund --save-exact @tauric/tradingagents@1.0.3
ENGINE="$WORK/npm/node_modules/@tauric/tradingagents-darwin-$NPM_ARCH/bin/tradingagents"
test -x "$ENGINE"
"$ENGINE" --version | grep -Fx 1.0.3

python -m PyInstaller --noconfirm --clean --windowed --name TradingAgentsBackend \
  --osx-bundle-identifier com.kevoyuan.tradingagents-ui \
  --distpath "$WORK/pyinstaller" --workpath "$WORK/build" --specpath "$WORK" \
  --paths "$ROOT" --collect-submodules uvicorn --collect-data certifi \
  --add-data "$ROOT/trade_ui/static:trade_ui/static" --add-binary "$ENGINE:engine" \
  scripts/desktop/entrypoint.py

APP="$WORK/TradingAgents UI.app"
mv "$WORK/pyinstaller/TradingAgentsBackend.app" "$APP"
install -m 755 scripts/desktop/open-app.sh "$APP/Contents/MacOS/TradingAgents UI"
mkdir -p "$APP/Contents/Resources/Licenses"
cp "$WORK/npm/node_modules/@tauric/tradingagents/LICENSE" "$APP/Contents/Resources/Licenses/TradingAgents-LICENSE"
for notice in "$WORK"/npm/node_modules/@tauric/tradingagents*/NOTICE; do
  if [[ -f "$notice" ]]; then
    cp "$notice" "$APP/Contents/Resources/Licenses/$(basename "$(dirname "$notice")")-NOTICE"
  fi
done
/usr/libexec/PlistBuddy -c 'Set :CFBundleExecutable TradingAgents UI' "$APP/Contents/Info.plist"
/usr/libexec/PlistBuddy -c 'Set :CFBundleName TradingAgents UI' "$APP/Contents/Info.plist"
/usr/libexec/PlistBuddy -c 'Add :LSUIElement bool true' "$APP/Contents/Info.plist"
codesign --force --deep --sign - "$APP"
codesign --verify --deep --strict "$APP"

DEST="$ROOT/dist/desktop"
mkdir -p "$DEST"
ditto -c -k --sequesterRsrc --keepParent "$APP" "$DEST/TradingAgents-UI-macOS-$ARCH.zip"
STAGE="$WORK/disk"
mkdir "$STAGE"
ditto "$APP" "$STAGE/TradingAgents UI.app"
ln -s /Applications "$STAGE/Applications"
hdiutil create -quiet -ov -format UDZO -volname 'TradingAgents UI' -srcfolder "$STAGE" \
  "$DEST/TradingAgents-UI-macOS-$ARCH.dmg"
