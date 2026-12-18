# TradingAgents UI

[简体中文](README_zh.md) · [Installation](docs/installation.md) · [Engine compatibility](COMPATIBILITY.md)

**A local research workspace for [TradingAgents](https://github.com/TauricResearch/TradingAgents).** Ask a question about a ticker, see what the research engine is doing, and return to the exact report later. This project provides the interface and keeps your research organized. The upstream TradingAgents engine runs the analysis. It does not connect to a brokerage or place orders.

## Start in one command

On **macOS or Linux**, paste this into a Bash or Zsh terminal:

```bash
(p="$(mktemp)" && trap 'rm -f -- "$p"' EXIT && curl -fsSL https://raw.githubusercontent.com/Kevoyuan/tradingagents-ui/main/scripts/quickstart.sh -o "$p" && bash "$p")
```

On the first run, it downloads the app and its own runtimes, then opens the browser. No GitHub login, sudo, or separate Git, Python, or Node installation. Run the same command to reopen. On Linux without a desktop, open the printed URL yourself. [Supported platforms and troubleshooting](docs/installation.md#one-command-quick-start).

- **Just looking?** Click **Try demo**. It uses sample data and needs no API key.
- **Research a real question?** Click **Set up real research**, choose DeepSeek, OpenAI, or Anthropic, and enter the model ID and its API key. Saving does not make a paid request. Enter a ticker such as **AAPL**, then ask e.g. “Which findings support the thesis, and what would invalidate it?”
- **Prefer double-click?** The [Apple Silicon desktop preview](docs/installation.md#standalone-apple-silicon-mac-app-preview) is an alternative, not a required step. It is not Apple-notarized. For Windows, see [the Classic demo launcher](docs/installation.md#windows).

## Research desk

![Research desk showing an AAPL report, run history, and follow-up controls](images/readme-v1.3/research-desk.png)

*Captured from the current UI. All screenshots use offline demo data, not live market reports.*

| What you want to do | How it works |
| --- | --- |
| Set a research date | New runs default to your browser's local date. **Today** resets the cutoff without starting a run. A cutoff is not a historical backtest. |
| See progress or stop a run | Research streams progress. Cancellation stays pending until the server confirms the run stopped. |
| Reopen a specific answer | Search history by ticker or question. Even with the same ticker and cutoff, each run keeps its own report. |
| Try again or follow up | **Rerun** reuses the question and inputs, without the prior answer. **Follow up** keeps the ticker and cutoff and sends up to 12,000 characters of the chosen completed report as context. |
| Read sources or save a copy | Open the complete report or download Markdown. If the run hits a limit and saves an answer, that answer is marked partial and cannot seed a follow-up. |

Use **中文 / EN** in the top bar or change the language in **Settings**. The first visit follows the browser language; your choice is remembered. Reports stay in the language in which they were generated.

## Classic reports

The **Classic** reader opens existing reports without the old engine. It keeps the original charts, collapsible sections, and themed HTML export. Running the older five-stage workflow requires the optional Python engine; see [Classic setup](docs/installation.md#classic-engine).

![Classic report viewer with an outline and HTML export](images/readme-v1.3/classic-reader.png)

<details>
<summary>See an example of the HTML export</summary>

![Themed Classic HTML report](images/readme-v1.3/exported-html-report.png)

</details>

## Engines, keys, and data

- **Research v1** uses the upstream `@tauric/tradingagents@1.0.3` CLI by default. It returns research and sources, not a Classic Buy/Sell verdict. Hosted models and market data still require network access. Some data requires additional credentials; a model key alone does not enable Tauric data. [Configure Tauric or a compatible endpoint](docs/installation.md#enable-real-research).
- **Local by default.** One-command and desktop launches listen on loopback. Your Research key is saved in a local user-only file and used for the selected provider at run time. Classic credentials are separate. Default report and run directories are `~/.tradingagents/logs/` and `~/.tradingagents/runs/`. [Trusted LAN access for source installations](docs/lan-access.md) has additional limitations.
- **Engine updates are opt-in.** Source installs can [enable upstream v1 updates](docs/installation.md#optional-v1-engine-updates). One-command and desktop launches use a pinned engine. The updater does not update the UI or Classic.

Check the sources before relying on any research result.

<details>
<summary>Developer quick start</summary>

Install Git, [uv](https://docs.astral.sh/uv/), and Node.js 22+ (includes npm), then run:

```bash
git clone https://github.com/Kevoyuan/tradingagents-ui.git
cd tradingagents-ui
./run.sh
```

Open [localhost:8501](http://localhost:8501). For a no-key run, choose **Classic → Stub Run (Mock Data)**. See [source setup and engine configuration](docs/installation.md#source-checkout-developer-setup) or [development and tests](docs/development.md).

</details>
