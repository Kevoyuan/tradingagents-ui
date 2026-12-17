# TradingAgents UI

[English](README.md) · [兼容性矩阵](COMPATIBILITY.md)

一个在本机运行的 [TradingAgents](https://github.com/TauricResearch/TradingAgents) 研究工作台。**提一个市场问题，查看研究过程，之后还能找回那一次报告。** 研究由固定版本的上游 CLI 执行，本项目负责启动、展示和归档。不下单，也不连接券商账户。

![新版研究台展示同一日期的两条 AAPL 研究、已完成的答案和追问入口](images/trade-ui-research-desk.png)

*新版研究台截图使用离线演示数据，不是实时市场报告。*

## 在本机运行

### 一行启动（macOS / Linux）

```bash
(p="$(mktemp)" && trap 'rm -f -- "$p"' EXIT && curl -fsSL https://raw.githubusercontent.com/Kevoyuan/tradingagents-ui/main/scripts/quickstart.sh -o "$p" && bash "$p")
```

复制到终端。第一次会下载应用专用的运行环境并自动打开本机网页，不用登录 GitHub、不用 sudo，也不用先装 Git、Python 或 Node。点击 **试用模拟数据** 无需 Key；要做真实研究，再在界面里配置模型和 API Key。仅保存 Key 不会触发付费请求。

想双击启动？可选 [Apple 芯片 Mac 独立预览版](docs/installation.md#standalone-apple-silicon-mac-app-preview)。Windows 和开发安装见[安装文档](docs/installation.md)。

### 从源码安装（开发者）

先装 Git、[uv](https://docs.astral.sh/uv/) 和 Node.js 22+（含 npm）。macOS 或 Linux：

```bash
git clone https://github.com/Kevoyuan/tradingagents-ui.git
cd tradingagents-ui
./run.sh
```

打开 [localhost:8501](http://localhost:8501)，进入 **经典分析 → 模拟运行**。首次启动会准备 Python 和构建界面，以后直接复用。试用不需要 Streamlit、TradingAgents CLI 或 API Key。[macOS 双击启动与 Windows 安装](docs/installation.md)另有说明。

### 源码安装：开启真实研究

要运行真实研究，再安装固定版本的 CLI 并选模型。下面用 DeepSeek 举例：启动前在同一个终端导出 `DEEPSEEK_API_KEY`；需要 Tauric 数据时，再导出 `TAURIC_API_KEY`。

```bash
npm install -g @tauric/tradingagents@1.0.3
export TRADINGAGENTS_RESEARCH_CLI="$(command -v tradingagents)"
export TRADINGAGENTS_RESEARCH_MODEL="deepseek/deepseek-v4-flash"
./run.sh
```

打开 [localhost:8501](http://localhost:8501)。可以先试试标的 **AAPL**，问「哪些证据支持或反对它目前的估值？」新研究默认使用本机时区的今天。可以手动选其他日期，也可以点 **今日** 恢复当天日期，不会自动启动研究。截止日期是交给引擎的研究时间截点，不等于历史回测。

顶部的 **中文 / EN** 按钮和 **设置** 都可以切换界面语言。首次打开跟随浏览器语言，之后会记住你的选择。已生成的报告保持原文。

### 自动更新 v1 研究引擎

macOS 或 Linux 可以用 `trade-ui --auto-update-engine` 开启，也可以在启动器的环境中设置 `TRADINGAGENTS_RESEARCH_AUTO_UPDATE=1`。需要 npm，默认不开启。开启后，应用启动时以及运行期间每 24 小时检查一次官方 npm 包 `@tauric/tradingagents`。只更新 v1 研究引擎，不更新 UI 本身或 Classic Python 引擎。

新版先独立安装，跳过 npm 安装脚本，再用本地模拟模型跑一次 JSONL 兼容性检查，不使用真实 API Key 或付费调用。只有通过检查才供**新任务**使用，已运行的任务、报告和手动安装的 CLI 都不动。检查失败、不兼容、预发布或 v2 都不会替换当前引擎。托管版本默认保存在 `~/.tradingagents/ui-engines`，可通过 `TRADINGAGENTS_RESEARCH_ENGINE_DIR` 指到外置盘。重新用 `--no-update` 启动，或取消环境变量，就会使用原先的手动安装版本。局域网模式不启用自动更新。

## 从问题到报告

| 我想做什么 | 在哪操作 |
| --- | --- |
| 查看进度或取消 | **Research desk** 实时显示各研究角色的进度。取消后会先显示请求已发出，等服务端确认才显示已取消。 |
| 找回某次报告 | 在 **Research history** 搜索标的或问题。即使标的和截止日期相同，不同运行也会独立保存。 |
| 把原问题再跑一遍 | **Rerun** 带回原问题和参数，不带上一次的答案。 |
| 沿着上一份报告追问 | **Follow up** 保留标的与截止日期，最多把所选已完成报告的 12,000 个字符发给模型作为参考。 |
| 阅读或下载 | 打开完整报告查看来源，或点 **Download Markdown**。部分结果会明确标注，不能作为追问的来源。 |

v1 输出的是带来源的研究报告，不会生成 Classic 的买卖判定。请在使用结论前核对原始来源。

## Classic 报告与分析

已有报告无需安装旧引擎就能阅读。Classic 阅读器保留原有图表、可折叠章节和主题 HTML 导出。要运行旧版 Python 五阶段分析，在同一个环境里执行 `uv pip install -e ".[legacy]"`，然后在 **Settings** 选择模型和服务商。该模式固定使用 TradingAgents v0.5.0。

![Classic 报告阅读器展示章节目录和 HTML 导出入口](images/trade-ui-classic-reader.png)

<details>
<summary>查看 Classic HTML 导出示例</summary>

![Classic 模式导出的主题 HTML 报告](images/trade-ui-exported-html-report.png)

</details>

## 模型服务商、存储和网络

- **v1 研究：** 一行启动和独立桌面版可在界面配置模型。源码运行时，CLI 路径、模型和服务商在启动环境中配置。CLI 只接收对应模型服务商的 Key 和可选的 Tauric 数据 Key，不会读 Classic 的凭据文件或复用 TradingAgents 登录状态。兼容端点用 `openai-compatible/model-id` 和 `TRADINGAGENTS_RESEARCH_BASE_URL`；需要鉴权时设 `TRADINGAGENTS_MODEL_API_KEY`。
- **Classic：** 保存的服务商 Key 存在 `~/.tradingagents/.env`，在系统支持时仅当前用户可访问。报告默认放在 `~/.tradingagents/logs/`，运行记录默认放在 `~/.tradingagents/runs/`。界面在本机运行，不代表托管模型和数据请求可以离线。
- **局域网：** `trade-ui` 默认只监听本机，可用 `trade-ui --port 9000` 改端口。[局域网模式](docs/lan-access.md) 只适合可信网络；发起 v1 运行及按次读取 v1 报告仍须从 localhost 访问。

## 更多文档

[安装说明（含 macOS 和 Windows）](docs/installation.md) · [Classic 服务商配置](docs/providers.md) · [开发与测试](docs/development.md)
