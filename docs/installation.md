# Installation

## One-command quick start

On macOS or glibc Linux (arm64 or x86_64), paste into Terminal:

```bash
(p="$(mktemp)" && trap 'rm -f -- "$p"' EXIT && curl -fsSL https://raw.githubusercontent.com/Kevoyuan/tradingagents-ui/main/scripts/quickstart.sh -o "$p" && bash "$p")
```

This downloads the source and verified Node/uv runtimes into
`~/.cache/tradingagents-ui/quickstart` (or `$XDG_CACHE_HOME`), then opens a loopback
URL. No system install or manual tool setup. On headless Linux it prints the URL.
Run the same command to reopen. The app uses a pinned v1 engine; use the browser
setup for hosted research keys or choose the no-key demo. macOS stores settings
in Application Support; Linux uses `~/.local/share/tradingagents-ui` (or
`$XDG_DATA_HOME`). For startup errors, check `server.log` there.

## Source checkout (developer setup)

Install Git, [uv](https://docs.astral.sh/uv/) and Node.js 22+ (with npm), then clone the repository. No Streamlit or TradingAgents CLI is needed for the demo.

**macOS / Linux**
```bash
git clone https://github.com/Kevoyuan/tradingagents-ui.git
cd tradingagents-ui
./run.sh
```

Open [http://localhost:8501](http://localhost:8501) and select **Classic mode → Stub Run (Mock Data)**. On the first run the launcher creates a local environment if needed and builds missing assets. On later launches it reuses them. For a different port, run `./run.sh --port 9000`.

### macOS double-click launcher

If you want a native app icon instead of the terminal, also install Go (for example via Homebrew) and build the launcher once from the repository root:

```bash
./scripts/install-macos-app.sh
open "TradingAgents UI.app"
```

Double-click that app for subsequent launches. Keep it in the checkout (a desktop alias is fine). You do not need to open Terminal first. If you already built the older app, rebuild it once to replace the old native launcher. See `~/Library/Logs/tradingagents-ui/server.log` if startup fails.

### Windows

Double-click `scripts\launch-local-webapp.bat` inside the checkout after installing uv and Node.js. The batch launcher can build missing frontend assets and open the demo. The official v1 npm research CLI is published for macOS/Linux; use one of those platforms (or a suitable Linux environment) for v1 research.

## Enable real research

Follow the provider and official TradingAgents v1 configuration in the [README](../README.md#enable-real-research-in-a-source-checkout). A model API key is needed for hosted models. To test a different configuration, stop the running UI first: reopening a launcher reuses its existing process and environment.

After pulling changes to the frontend, run `bash scripts/build-frontend.sh` before restarting. The launcher avoids fetching dependencies and rebuilding existing assets on every start. Classic and Bedrock extras are installed separately; for example `uv pip install --python .venv/bin/python -e ".[bedrock]"`.

## Standalone Apple Silicon Mac app (preview)

The desktop CI workflow builds a DMG and ZIP from the same commit, with the
Python runtime, built interface and official TradingAgents v1 binary included.
Once the **macOS desktop download** check passes, download its
**TradingAgents-UI-macOS-Apple-Silicon** artifact from that run, open the DMG,
drag **TradingAgents UI** to **Applications**, and double-click it. The app
opens your default browser to a local address; it does not depend on a hosted
backend. No Git, Node.js, Python, npm or model API key is needed to try the demo.

Choose **Try demo** for sample data, or **Set up real research** to configure
DeepSeek, OpenAI or Anthropic. The key stays in an owner-readable file in your
Mac user account and is passed only to its configured model run. Saving it does
not run a paid query. The preview bundles a fixed v1 engine; the source
launcher's npm-based automatic engine updates are not part of this package.

The preview is ad-hoc signed, **not Apple-notarized**, and targets Apple Silicon
only. A downloaded preview can trigger Gatekeeper. For a trusted build, use
Apple's instructions to approve that one app in **System Settings → Privacy &
Security** if macOS asks; do not turn off Gatekeeper. Broad distribution
requires a Developer ID signing certificate and Apple notarization. Existing
source installs and Intel Macs can still use the terminal instructions above.
