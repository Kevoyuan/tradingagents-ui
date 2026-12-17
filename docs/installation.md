# Installation

## Try it without an API key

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

Follow the provider and official TradingAgents v1 configuration in the [README](../README.md#enable-real-research). A model API key is needed for hosted models. To test a different configuration, stop the running UI first: reopening a launcher reuses its existing process and environment.

After pulling changes to the frontend, run `bash scripts/build-frontend.sh` before restarting. The launcher avoids fetching dependencies and rebuilding existing assets on every start. Classic and Bedrock extras are installed separately; for example `uv pip install --python .venv/bin/python -e ".[bedrock]"`.
