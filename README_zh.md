# TradingAgents UI

[English](README.md) · [安装详情](docs/installation.md) · [引擎兼容性](COMPATIBILITY.md)

**一个在本机运行的 [TradingAgents](https://github.com/TauricResearch/TradingAgents) 研究工作台。** 输入标的和问题，查看研究过程，之后还能找回那一次报告。上游引擎负责分析，本项目负责交互、展示和归档。不连接券商，也不下单。

## 一行启动

在 **macOS 或 Linux** 的 Bash / Zsh 终端粘贴：

```bash
(p="$(mktemp)" && trap 'rm -f -- "$p"' EXIT && curl -fsSL https://raw.githubusercontent.com/Kevoyuan/tradingagents-ui/main/scripts/quickstart.sh -o "$p" && bash "$p")
```

首次启动会下载应用和专用运行环境，然后打开浏览器。无需登录 GitHub、无需 sudo，也不用先装 Git、Python 或 Node。以后运行同一条命令即可打开。没有桌面的 Linux 会打印访问地址。[系统要求与排查](docs/installation.md#one-command-quick-start)。

- **先试用：** 点 **试用模拟数据**，不用填 API Key。
- **开始真实研究：** 点 **配置真实研究**，选择 DeepSeek、OpenAI 或 Anthropic，再填写模型 ID 和对应的 API Key。仅保存不会触发付费请求。可以输入 **AAPL**，问「哪些证据支持这个投资判断？什么情况会推翻它？」
- **想双击启动：** 可选 [Apple 芯片 Mac 独立预览版](docs/installation.md#standalone-apple-silicon-mac-app-preview)，不必先走终端流程。该预览版未做 Apple 公证。Windows 用户可用 [Classic 模拟启动器](docs/installation.md#windows)。

## 研究工作台

![研究工作台展示 AAPL 报告、运行记录和追问入口](images/readme-v1.3/research-desk-zh.png)

*新版界面实拍。所有截图均使用离线演示数据，不是实时市场报告。*

| 我想做什么 | 怎么用 |
| --- | --- |
| 选择研究日期 | 新任务默认用浏览器时区的今天。点 **今日** 只更新截止日期，不会启动任务。截止日期不等于历史回测。 |
| 看进度或取消 | 运行期间实时显示进度。取消后先显示等待确认，服务端确认停止才显示已取消。 |
| 找回某次报告 | 按标的或问题搜历史。同一个标的、同一个日期的不同任务也会分开保存。 |
| 重跑或追问 | **重跑**复用问题和参数，不带旧答案。**追问**保留标的与截止日期，最多把所选已完成报告的 12,000 个字符发给模型作参考。 |
| 查来源或留存 | 打开完整报告查看来源，也可下载 Markdown。若触及运行上限并保存了答案，会标为部分结果，不能作为追问来源。 |

顶部 **中文 / EN** 和 **设置** 都能切换语言。首次跟随浏览器语言，之后会记住选择；已生成的报告保持原文。

## Classic 报告

不用安装旧引擎也能阅读已有的 Classic 报告，原来的图表、可折叠章节和主题 HTML 导出都保留。想运行旧版五阶段分析，再按需安装 [Classic Python 引擎](docs/installation.md#classic-engine)。

![Classic 报告阅读器展示章节目录和 HTML 导出入口](images/readme-v1.3/classic-reader.png)

<details>
<summary>展开查看 HTML 导出示例</summary>

![Classic 模式导出的主题 HTML 报告](images/readme-v1.3/exported-html-report.png)

</details>

## 引擎、密钥和数据

- **Research v1** 默认用上游 `@tauric/tradingagents@1.0.3` CLI，输出研究和来源，不输出 Classic 的买卖判定。本地运行不等于离线：托管模型和市场数据仍需要联网，模型 Key 也不会自动开启 Tauric 数据。[配置 Tauric 或兼容模型端点](docs/installation.md#enable-real-research)。
- **默认只在本机访问。** 一行启动和桌面版只监听本机。Research 的 Key 存在当前用户可读的本地文件，运行时用于所选服务商；Classic 凭据另存。报告和运行记录默认在 `~/.tradingagents/logs/` 和 `~/.tradingagents/runs/`。[源码版局域网访问](docs/lan-access.md)仅适用于可信网络，并有额外限制。
- **引擎自动更新默认关闭。** 源码版可[手动开启 v1 更新](docs/installation.md#optional-v1-engine-updates)。一行启动和桌面版使用固定版本；更新器不更新 UI 或 Classic。

在使用结论前，请先核对报告来源。

<details>
<summary>开发者：从源码启动</summary>

先安装 Git、[uv](https://docs.astral.sh/uv/) 和 Node.js 22+（含 npm），再运行：

```bash
git clone https://github.com/Kevoyuan/tradingagents-ui.git
cd tradingagents-ui
./run.sh
```

打开 [localhost:8501](http://localhost:8501)。没有 Key 可选择 **经典分析 → 模拟运行**。更多见[源码安装和引擎配置](docs/installation.md#source-checkout-developer-setup)和[开发与测试](docs/development.md)。

</details>
