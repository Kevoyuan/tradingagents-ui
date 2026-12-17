# TradingAgents UI

一个用于运行 [TradingAgents](https://github.com/TauricResearch/TradingAgents) 分析并阅读报告的本地 Web 应用。界面是由 FastAPI 后端提供的 React 单页应用，默认研究引擎是未做修改的上游 TradingAgents v1 CLI。

[English](README.md)

**支持 TradingAgents v1.0.3 研究模式；旧版 v0.5.0 可选。**

![经典模式分析监控台](images/trade-ui-monitor.png)

## 接入上游 v1 研究引擎

安装 Node.js 22+ 后执行：

```bash
npm install -g @tauric/tradingagents@1.0.3
export TRADINGAGENTS_RESEARCH_CLI="$(command -v tradingagents)"
export TRADINGAGENTS_RESEARCH_MODEL="deepseek/deepseek-v4-flash"
# 在启动 UI 的终端设置 DEEPSEEK_API_KEY；需要 Tauric 数据时也设置 TAURIC_API_KEY。
trade-ui
```

在首页 **Research desk** 输入问题和股票代码，也可以点示例填入问题。运行中可看进度、取消；结果先显示答案和来源。研究历史可按 ticker 或问题精确找回每次运行，即使标的与截止日期相同。**Rerun** 仅带回原问题和参数；**Follow up** 以选中的已完成报告作为有限参考上下文。完整研究报告可下载 Markdown。研究报告不生成旧版 Buy/Sell 判定，也不会下单或同步账号。达到限制但已生成的答案会明确标为部分结果。
日期只是交给引擎的研究截止提示，不等于真实历史回测。
旧报告可直接阅读；在 **Classic mode** 里可以试跑模拟数据。如需运行旧版 Python 五阶段流程，安装
`uv pip install -e ".[legacy]"`。完整配置见[英文接入说明](README.md#tradingagents-v1-research-recommended)。

## 快速开始

需要 Python 3.10+、[uv](https://docs.astral.sh/uv/) 和 Node.js 18+（用于构建前端）。

```bash
git clone https://github.com/Kevoyuan/tradingagents-ui.git
cd tradingagents-ui
uv venv --python 3.11
uv pip install -e .
bash scripts/build-frontend.sh
trade-ui
```

应用启动在 <http://localhost:8501>。

### 启动选项

已安装的命令支持自定义端口和局域网绑定：

```bash
trade-ui --port 9000   # 自定义端口
trade-ui --lan         # 绑定 0.0.0.0，供手机/平板访问
```

详见[局域网访问](docs/lan-access.md)。

### 构建前端

前端使用 React、Vite 和 TypeScript 构建。运行界面或打包前，请先构建静态资源：

```bash
bash scripts/build-frontend.sh
```

编译产物写入 `trade_ui/static/`，并直接打包进 wheel，因此 UI 不需要在运行时重新构建前端；新版研究引擎本身仍需要 Node.js 22+。

### macOS

```bash
./scripts/install-macos-app.sh
open "TradingAgents UI.app"
```

首次设置完成后，直接打开 `TradingAgents UI.app` 即可。

### Windows

双击 `scripts\launch-local-webapp.bat`。启动器会在需要时创建本地环境并在浏览器中打开应用。

## 第一次运行

默认进入 **Research desk**。按上方的 v1 接入说明配置 CLI 后，输入标的与问题，点击 **Start research**。v1 发起运行和按次读取报告仅限 localhost。

如果要运行旧版 Python 五阶段流程，从 **Classic mode** 进入，再在 **Settings** 配置模型和 API Key。旧版特别渲染、图表、可折叠章节和主题 HTML 导出仍保留。

## 界面截图

### 导出的 HTML 报告

![导出的 HTML 报告](images/trade-ui-exported-html-report.png)

### 报告阅读器

![报告阅读器](images/trade-ui-report-viewer.png)

### 历史报告

![历史报告](images/trade-ui-history-reports.png)

### Provider 配置

![Provider 配置](images/trade-ui-providers.png)

## 核心功能

- 实时多 Agent 分析进度，包含流式消息与工具调用证据
- 根据 Agent 引用的数据生成价格与指标图表
- 股票与加密货币分析路径
- TradingAgents checkpoint/resume
- 原生及自定义 LLM Provider
- Markdown 报告阅读器，一键导出主题化 HTML
- 本地报告历史和模型专属报告文件
- 基于生成价格表的 Token 与成本统计
- 可选的本地 API Key 保存

## API Key 与隐私

本地启动器会启用本地模式。保存偏好或运行分析时，API Key 保存在：

```text
~/.tradingagents/.env
```

在系统支持时，该文件仅允许当前用户读取（mode 600）。Key 不会写入本仓库，只会传给本次运行所选择的 Provider。

报告保存在：

```text
~/.tradingagents/logs/
```

系统允许创建符号链接时，最新完整报告也会链接到 `~/.tradingagents/latest_report.md`。

## TradingAgents 兼容性

v1 研究模式使用独立 npm CLI。可选旧模式仍固定为 Python 上游 `v0.5.0`，不要通过旧模式的更新器尝试安装 1.x。

Provider 元数据和模型选项会尽量直接复用上游 v0.5.0 registry。仅 UI 专用的兼容端点由本项目单独维护。

完整的已验证上游版本与接口符号契约矩阵见 [COMPATIBILITY.md](COMPATIBILITY.md)。

## 文档

- [兼容性矩阵](COMPATIBILITY.md)
- [安装与其他启动方式](docs/installation.md)
- [Provider 与凭据](docs/providers.md)
- [局域网访问](docs/lan-access.md)
- [开发说明](docs/development.md)

## 开发

```bash
uv pip install -e ".[dev,legacy]"
bash scripts/build-frontend.sh
pytest tests/
pytest tradingagents_contract/
ruff check .
```

架构、环境变量和开发用法见 [docs/development.md](docs/development.md)。
