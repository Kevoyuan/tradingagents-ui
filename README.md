# TradingAgents UI

[中文说明](README_zh.md) · [Compatibility](COMPATIBILITY.md)

A local research desk for [TradingAgents](https://github.com/TauricResearch/TradingAgents). **Ask a market question, follow the research, and reopen the exact report later.** The pinned upstream CLI does the research; this app runs it and organizes the results. It does not place trades or sync brokerage accounts.

![Research Desk showing two saved AAPL questions for the same date, a completed answer, and follow-up controls](images/trade-ui-research-desk.png)

*Research Desk with offline demo data, not a live market report.*

## Run it locally

### One-command quick start (macOS / Linux)

```bash
(p="$(mktemp)" && trap 'rm -f -- "$p"' EXIT && curl -fsSL https://raw.githubusercontent.com/Kevoyuan/tradingagents-ui/main/scripts/quickstart.sh -o "$p" && bash "$p")
```

Paste this into Terminal. The first run downloads private copies of the runtimes and opens the local app in your browser. No GitHub login, sudo, Git, Python, or Node setup required. Choose **Try demo** without a key, or **Set up real research** to enter a supported provider, model, and key in the app. No paid request is made just by saving.

Prefer double-click? See the [standalone Apple Silicon Mac preview](docs/installation.md#standalone-apple-silicon-mac-app-preview). Windows and developer options are in [Installation](docs/installation.md).

### Developer setup from source

Install Git, [uv](https://docs.astral.sh/uv/) and Node.js 22+ (includes npm). On macOS or Linux:

```bash
git clone https://github.com/Kevoyuan/tradingagents-ui.git
cd tradingagents-ui
./run.sh
```

Open [localhost:8501](http://localhost:8501) and choose **Classic mode → Stub Run (Mock Data)**. First launch prepares the Python environment and builds the UI; later launches reuse them. No Streamlit, TradingAgents CLI, or API key is needed for the demo. For the [macOS double-click launcher or Windows](docs/installation.md), see the platform instructions.

### Enable real research in a source checkout

For real research, install the pinned CLI and choose a model. This example uses DeepSeek. Export `DEEPSEEK_API_KEY` in the same terminal before launching; optionally export `TAURIC_API_KEY` to enable Tauric data.

```bash
npm install -g @tauric/tradingagents@1.0.3
export TRADINGAGENTS_RESEARCH_CLI="$(command -v tradingagents)"
export TRADINGAGENTS_RESEARCH_MODEL="deepseek/deepseek-v4-flash"
./run.sh
```

Open [localhost:8501](http://localhost:8501). Try ticker **AAPL** and the question “What are the strongest arguments for and against the current valuation?” New research defaults to your browser’s local date. You can pick a different cutoff or use **Today** to fill it again without starting a run. It tells the engine what date to use for its research; it does not turn the run into a historical backtest.

Use **中文 / EN** in the top bar, or switch the interface language in **Settings**. The first visit follows the browser language; your later choice is remembered. Report content stays in its original language.

### Keep the v1 research engine updated

On macOS or Linux, start the UI with `trade-ui --auto-update-engine`, or set `TRADINGAGENTS_RESEARCH_AUTO_UPDATE=1` in the environment used by your launcher. The option requires npm and is off unless enabled. It checks the official `@tauric/tradingagents` npm package at startup and every 24 hours while the local UI is running. It never updates the Python Classic engine or the UI itself.

The updater stages a newer stable v1 release without npm install scripts, checks its JSONL output against an offline model fixture (no API keys or paid calls), and uses it only for **new** research runs. Existing runs, archives, and your manually installed CLI stay untouched. Failed, incompatible, prerelease, and v2 updates do not replace the working engine. Managed versions are stored separately in `~/.tradingagents/ui-engines` by default; set `TRADINGAGENTS_RESEARCH_ENGINE_DIR` to place them on another drive. Reopen with `--no-update` (or disable the environment flag) to use the original CLI again. Auto-update is not enabled for LAN launches.

## From a question to a report

| What you want to do | Where to do it |
| --- | --- |
| See what the engine is doing | **Research desk** streams specialist activity. If you cancel, the UI shows the request as pending until the server confirms the run stopped. |
| Get back to one answer | Search **Research history** by ticker or question. Different runs for the same ticker and cutoff stay separate. |
| Ask the same question again | **Rerun** pre-fills the original question, ticker, and cutoff without including the previous answer. |
| Build on earlier research | **Follow up** keeps the ticker and cutoff and sends up to 12,000 characters of the selected completed report as reference context. |
| Read or save the result | Open the full report to review sources or **Download Markdown**. Partial answers are labeled and cannot seed follow-ups. |

A v1 report contains research and sources, not a Classic Buy/Sell verdict. Check the original sources before relying on the result.

## Classic reports and analysis

You can open existing reports without installing the legacy engine. The Classic reader keeps the original charts, collapsible sections, and themed HTML export. To run the older five-stage Python workflow, install the optional `uv pip install -e ".[legacy]"` extra in the same environment. It pins TradingAgents v0.5.0. Configure Classic providers and models in **Settings**.

![Classic report viewer with an outline and HTML export controls](images/trade-ui-classic-reader.png)

<details>
<summary>Preview the Classic HTML export</summary>

![Themed HTML report exported from Classic](images/trade-ui-exported-html-report.png)

</details>

## Providers, storage, and network access

- **Research v1:** one-command and packaged launches let you configure a model in the UI. In a developer checkout, the executable, model and provider are configured in the server environment. The CLI receives the chosen model provider's key and optionally the Tauric data key. It does not read the Classic credential file or reuse a TradingAgents login. For a compatible endpoint, use `openai-compatible/model-id` with `TRADINGAGENTS_RESEARCH_BASE_URL` and, if required, `TRADINGAGENTS_MODEL_API_KEY`.
- **Classic:** saved provider keys are stored in `~/.tradingagents/.env` with user-only permissions where supported. Reports default to `~/.tradingagents/logs/`; run metadata defaults to `~/.tradingagents/runs/`. Running locally does not make hosted model or data requests offline.
- **Network:** `trade-ui` binds to localhost by default. Use `trade-ui --port 9000` to change the port. [LAN mode](docs/lan-access.md) is for trusted networks only; v1 run creation and exact-run report reading still require localhost.

## More

[Installation, including macOS and Windows](docs/installation.md) · [Classic providers](docs/providers.md) · [Development and tests](docs/development.md)
