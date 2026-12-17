# TradingAgents UI

A local web app for running [TradingAgents](https://github.com/TauricResearch/TradingAgents) analyses and reading the resulting reports. The interface is a React single-page app served by a FastAPI backend; the primary engine is the unmodified upstream TradingAgents v1 CLI.

[中文说明](README_zh.md)

**TradingAgents v1.0.3 research, plus optional classic v0.5.0 support.**

![Classic analysis monitor](images/trade-ui-monitor.png)

## Quick Start

Requirements: Python 3.10+, [uv](https://docs.astral.sh/uv/), and Node.js 18+ (to build the frontend).

```bash
git clone https://github.com/Kevoyuan/tradingagents-ui.git
cd tradingagents-ui
uv venv --python 3.11
uv pip install -e .
bash scripts/build-frontend.sh
trade-ui
```

The app starts on <http://localhost:8501>.

### Launch Options

The installed command accepts a custom port and a LAN binding:

```bash
trade-ui --port 9000   # custom port
trade-ui --lan         # bind 0.0.0.0 for phone/tablet access
```

See [LAN access](docs/lan-access.md) for details.

### Building the Frontend

The frontend is built with React, Vite, and TypeScript. Build the static assets before running the interface or packaging:

```bash
bash scripts/build-frontend.sh
```

Compiled assets are written to `trade_ui/static/` and packaged into wheels, so rendering the UI needs no frontend build tools at runtime. The v1 research engine itself needs Node.js 22+.

### macOS

```bash
./scripts/install-macos-app.sh
open "TradingAgents UI.app"
```

After the first setup, open `TradingAgents UI.app` normally.

### Windows

Double-click `scripts\launch-local-webapp.bat`. The launcher creates the local environment when needed and opens the app in your browser.

## First Run

1. Set up the [v1 CLI and provider](#tradingagents-v1-research-recommended).
2. On the **Research desk**, enter a ticker and a question, or click an example to start writing one. The cutoff date is optional.
3. Click **Start research**. Follow progress, cancel if needed, and read the answer and sources. Use searchable **Research history** to reopen an exact run, including multiple questions for the same ticker and cutoff. **Rerun** pre-fills the original question without prior context; **Follow up** uses the selected completed report as bounded reference context. Download Markdown from the full report.

**Classic mode** contains the optional Python analyst workflow and a demo with mock data. Configure its provider, models and preferences in **Settings**. Reports from either engine remain under **Reports**. The Classic reader still renders the original chart, report sections, and themed HTML export.

## Screenshots

### Exported HTML Report

![Exported HTML report](images/trade-ui-exported-html-report.png)

### Report Viewer

![Report viewer](images/trade-ui-report-viewer.png)

### Report History

![Report history](images/trade-ui-history-reports.png)

### Provider Configuration

![Provider configuration](images/trade-ui-providers.png)

## Core Features

- Live multi-agent analysis progress with streamed messages and tool evidence
- Price and indicator charts built from the data agents cite
- Stock and crypto analysis paths
- TradingAgents checkpoint/resume support
- Native and custom LLM providers
- Markdown report viewer with one-click themed HTML export
- Local report history and model-specific report files
- Token and cost accounting from a generated price table
- Optional local API key persistence

## API Keys and Privacy

Local launchers set local mode. When you save preferences or run an analysis, API keys are stored in:

```text
~/.tradingagents/.env
```

The file is created with user-only permissions (mode 600) where supported. Keys are never written to this repository by the UI; they live only on this machine and are passed only to the provider selected for the run.

Reports are stored under:

```text
~/.tradingagents/logs/
```

The latest complete report is linked at `~/.tradingagents/latest_report.md` when the operating system permits symlinks.

## TradingAgents v1 research (recommended)

Install Node.js 22+ and the pinned upstream CLI, then configure the supported model route
and the necessary keys in the environment that starts the UI:

```bash
npm install -g @tauric/tradingagents@1.0.3
export TRADINGAGENTS_RESEARCH_CLI="$(command -v tradingagents)"
export TRADINGAGENTS_RESEARCH_MODEL="deepseek/deepseek-v4-flash"
# Set DEEPSEEK_API_KEY in this shell. Set TAURIC_API_KEY to enable Tauric data.
trade-ui
```

Open the **Research desk** and enter a ticker and question. Optionally select a cutoff date.
The UI uses the public headless JSONL stream, displays specialist progress and saves the
answer with its evidence in **Reports**. The report is research, not a Buy/Sell signal.
A date is submitted to the engine as a research cutoff, not enforced as a historical
backtest; always check what the sources actually cover. A capped answer, if present,
is retained and explicitly marked partial. No order placement or account sync is added.

The CLI inherits only the selected host provider key and optionally the Tauric data key;
it does not read the classic UI credential file or reuse an upstream local session.
For an administrator-configured compatible model server use an
`openai-compatible/model-id` route, `TRADINGAGENTS_RESEARCH_BASE_URL` and
`TRADINGAGENTS_MODEL_API_KEY` if required. The server environment, not the web request,
controls the executable, provider and endpoint. Starting v1 runs is restricted to localhost.

To keep executing the old five-stage Python workflow, install the optional extra with
`uv pip install -e ".[legacy]"` (pinned to Python upstream `v0.5.0`).
Old report files are read without installing it. A research run uses a separate
file even if an old workflow already reported the same ticker and day.

## Documentation

- [Compatibility Matrix](COMPATIBILITY.md)
- [Installation and alternative launch methods](docs/installation.md)
- [Providers and credentials](docs/providers.md)
- [LAN access](docs/lan-access.md)
- [Development](docs/development.md)

## Development

```bash
uv pip install -e ".[dev,legacy]"
bash scripts/build-frontend.sh
pytest tests/
pytest tradingagents_contract/
ruff check .
```

See [docs/development.md](docs/development.md) for architecture, environment variables and development usage.
