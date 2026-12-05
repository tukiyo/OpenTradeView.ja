# OpenTradeView

<p align="center">
  <strong>可自托管的全功能 TradingView 开源替代终端 — 支持美股 23×5 夜盘、期货/商品/外汇与 OKX 加密货币现货/永续合约。</strong>
</p>

<p align="center">
  <a href="./README.md">English</a> | 简体中文
</p>

<p align="center">
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT" /></a>
  <img src="https://img.shields.io/badge/Python-3.12%2B-3776AB?logo=python&logoColor=white" alt="Python 3.12+" />
  <img src="https://img.shields.io/badge/FastAPI-0.115%2B-009688?logo=fastapi&logoColor=white" alt="FastAPI" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black" alt="React 19" />
  <img src="https://img.shields.io/badge/lightweight--charts-v5-2962FF" alt="lightweight-charts v5" />
  <img src="https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white" alt="Docker Compose" />
</p>

---

**OpenTradeView** 是一款专为个人量化研究与多市场看盘打造的本地 / 自托管 Supercharts 看盘、脚本回测与 24/7 告警终端，接入免费公开数据源，**无需任何付费行情 API Key** 即可开箱运行。

> **兼容性说明**：项目对外开源仓库与界面展示名称为 **OpenTradeView**；为确保现有用户与线上环境零破坏平滑升级，底层环境变量前缀（`OPENVIEW_*`）、Docker 容器名（`openview-backend`、`openview-web`）与默认 SQLite 数据库文件名（`openview.db`）保持向后兼容。

---

## 核心功能

### 1. 多市场实时行情与美股 23×5 夜盘覆盖
- **美股与 ETF（23×5 全天候时段模型）**：接入 Yahoo Finance REST & WebSocket 实时行情流，基于 `America/New_York` 时区自动处理夏/冬令时并支持时段背景着色——夜盘（`21:00–04:00 ET`）、盘前（`04:00–09:30 ET`）、常规盘（`09:30–16:00 ET`）、盘后（`16:00–20:00 ET`），并精准过滤每日维护窗口（`20:00–21:00 ET`）。
- **夜盘历史缺口自动回补**：结合 TradingView Blue Ocean ATS（`BOATS:<SYMBOL>`）1 分钟 WebSocket 历史流与 Robinhood `24_5` 历史接口，自动补全自选美股夜盘 K 线并修复盘中连接断档。
- **股指期货、贵金属、能源与外汇**：连续跟踪 `ES=F`、`NQ=F`、`GC=F`、`SI=F`、`CL=F`、`EURUSD=X` 等 24 小时标的，支持快速周期同步与实时录制。
- **OKX 加密货币现货与永续合约**：原生接入 **OKX v5 Public REST & WebSocket**，支持现货交易对（`BTC-USDT`、`ETH-USDT` 以及兼容映射的 `BTC-USD` 等）与永续合约（`BTC-USDT-SWAP`、`ETH-USDT-SWAP`、`SOL-USDT-SWAP` 等），并在右侧栏详情卡实时展示 **资金费率、下次结算倒计时、标记价格、未平仓合约（USD）与 24 小时成交额**。

### 2. Supercharts 看盘引擎与内置技术指标
- **lightweight-charts v5 多 Pane 架构**：支持主图与多个独立副图叠加，行尾采用 O(1) 增量递推实时刷新。
- **21 种图表样式与坐标体系**：分组菜单完整覆盖美国线、K 线图、空心 K 线、成交量蜡烛、线形图、带标记线、阶梯线、面积图、HLC 区域、基准线、柱状图、高-低、成交量轨迹、时间价格机会（TPO）、交易时段成交量分布图、平均 K 线（Heikin Ashi）、砖形图、新价线、卡吉图、点数图与范围图；支持对数坐标、百分比坐标、倒置坐标及当前 K 线收盘倒计时。
- **15 个周期与自定义重采样**：涵盖 `1m`、`2m`、`3m`、`5m`、`10m`、`15m`、`30m`、`1h`、`2h`、`4h`、`6h`、`12h`、`1d`、`1wk`、`1mo`，支持收藏固定到顶部快捷栏。
- **42 项内置指标、TradingView 风格指标弹窗与可折叠图例**：涵盖趋势、震荡、波动率、成交量资金流与自动形态（`MA`、`EMA`、`ALMA`、`WMA`、`HMA`、`DEMA`、`TEMA`、`VWMA`、`VWAP`、`BOLL`、`KC`、`DC`、`Supertrend`、`Parabolic SAR`、`Ichimoku`、`Pivot Points`、`Auto Fib`、`Auto Trendlines`、`ZigZag`、`VOL`、`24h 成交量`、`A/D`、`OBV`、`CMF`、`MFI`、`MACD`、`RSI`、`KDJ`、`ATR`、`Aroon`、`ADX`、`AO`、`CCI`、`Stoch`、`Stoch RSI`、`Williams %R`、`Momentum`、`ROC`、`Choppiness`、`TRIX`、`BBW`、`StdDev`），支持按分类/标签搜索与星标收藏、左上角可折叠/展开实时数值图例，以及保存、一键切换与自由删除指标组合模板（持久化于 SQLite `indicator_templates`）。
- **辅助工具**：支持多标的同图对比叠加（`+`）、全屏看盘与高清 PNG 快照导出/复制。

### 3. 专业画线工具箱与多图联动
- **完整左侧绘图栏（62 项可持久化画线工具）**：趋势线、射线、延长线、平行通道、矩形/圆/椭圆/三角形、画笔/荧光笔/标注气泡、干草叉（Pitchfork）、XABCD/赛福/头肩/ABCD/三角/三驱图表形态、完整艾略特波浪家族（1-5 脉冲浪、ABC 修正浪、ABCDE 三角波、WXY 双重组合浪、WXYXZ 三重组合浪）、循环线/时间循环/正弦线、15 项斐波那契与江恩工具、仓位预测/K线形态/模拟K线/扇形、锚定 VWAP/固定范围成交量分布图（FRVP）/锚定成交量分布图、多空头寸 R:R 测算工具、价格/时间区间标尺与强弱磁吸。
- **高效看盘管理**：画线对象树（分层显隐/全锁）、连续绘图、Undo/Redo 撤销重做栈；支持 `1 / 2H / 2V / 3 / 4 / 6 / 8` 多图分屏，支持跨图联动（标的/周期/十字光标/时间范围）与布局持久化。

### 4. 双引擎脚本与策略回测实验室
- **浏览器端 Pine Script v5/v6（`LuxAlgo/PineTS`）**：运行在独立 ES Web Worker 中避免阻塞交互；支持本地 `.pine` 导入/拖拽与 GitHub URL 抓取、多脚本同图挂载、自动生成 `input.*` 中文参数面板、`request.security` 多周期数据注入、行情推送时静默防抖重算（零闪烁原地刷新与视口保持），完整渲染 `plot`、`plotshape`、`bgcolor`、`fill`、`hline`、`line`、`label`、`box` 与 HUD `table` 仪表盘。
- **后端 Python 受控沙箱（`Backtesting.py`）**：在 `spawn` 隔离工作进程与 AST 安全白名单下执行自定义 Python 策略，支持佣金/滑点建模、买卖点主图叠加及净值曲线分析。

### 5. K 线回放、纸面模拟交易与投研抽屉
- **零未来泄露 Bar Replay**：支持任意历史切点截取、逐根/倍速回放与回放中模拟下单（自动统计胜率、盈亏比、最大回撤）。
- **实时纸面模拟交易**：支持市价单、限价挂单、止损/止盈（SL/TP）管理并与主图持仓/挂单线实时联动。
- **右侧可折叠工具栏与大盘云图**：支持多分组拖拽排序/色标自选、实时数据窗口、告警抽屉、聚合新闻、财报/分红/拆股（`E/D/S`）徽章与日历、财务三表与分析师评级、市场筛选器、标的复盘笔记，以及覆盖标普/纳指核心池、我的自选与自定义预设的 **大盘云图（Treemap）**。

### 6. 24/7 告警推送、手机适配与数据安全
- **24/7 后台告警引擎**：支持价格阈值、画线趋势线插值突破、以及 `RSI`/`MA`/`MACD` 指标条件监控；触发后联动浏览器弹窗、Web Audio 声音提醒、触发日志中心与 **飞书自定义机器人 HMAC-SHA256 签名卡片推送**。
- **手机网页端自适应（`<1024px`）**：双层顶栏、底部 5 栏导航抽屉与基于 Pointer Events 的触控画线适配。
- **本地持久化与安全门禁**：SQLite WAL 连接池 + 后台增量归档与历史分页加载；URL 导入具备 SSRF 内网地址拦截；支持 `OPENVIEW_ACCESS_PASSWORD` 访问密码门禁。

---

## 快速开始

### 方式一：Docker Compose 一键部署（推荐）

```bash
git clone https://github.com/wangw0922/OpenTradeView.git
cd OpenTradeView
cp .env.example .env
# 按需编辑 .env 配置访问密码 OPENVIEW_ACCESS_PASSWORD 或飞书告警 Webhook
docker compose up -d --build
```

启动完成后访问 **`http://localhost:8088`**。所有历史 K 线、自选股、画线、布局、脚本、模拟交易与告警记录均持久化在 `./data/openview.db`。

### 方式二：本地源码开发启动

**1. 启动后端（Python 3.12+ / FastAPI）**

```bash
cd backend
uv venv --python 3.12
uv pip install -e ".[dev]"
.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8088 --reload
```

**2. 启动前端（React 19 + Vite + TypeScript）**

```bash
cd frontend
npm install
npm run dev
```

打开浏览器访问 **`http://localhost:5173`**（Vite 已配置将 `/api` 与 `/ws` 自动代理至 `:8088`）。

---

## 环境变量说明

可在 `.env` 中覆盖默认配置（参考 [`.env.example`](./.env.example)）：

| 变量名 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `OPENVIEW_PORT` | `8088` | Web 容器对外暴露的 HTTP 端口 |
| `OPENVIEW_ACCESS_PASSWORD` | `""` | 可选访问密码门禁；留空表示局域网/本地免密直接访问 |
| `OPENVIEW_DB_PATH` | `/app/data/openview.db` | 后端容器内 SQLite 数据库路径 |
| `OPENVIEW_ARCHIVE_INTERVAL_SEC` | `300` | 后台自选股增量归档与历史清理周期（秒） |
| `OPENVIEW_STREAM_INTERVAL_SEC` | `5` | 实时行情轮询兜底广播周期（秒） |
| `OPENVIEW_BAR_SYNC_INTERVAL_SEC` | `45` | 当前看盘标的 K 线后台同步间隔（秒） |
| `OPENVIEW_ALERT_INTERVAL_SEC` | `5` | 24/7 告警规则评估间隔（秒） |
| `OPENVIEW_ENABLE_YAHOO_WS` | `true` | 是否开启 Yahoo Finance 实时 WebSocket 行情流 |
| `OPENVIEW_ENABLE_OKX_WS` | `true` | 是否开启 OKX v5 加密货币现货/永续合约实时 WebSocket 行情流 |
| `OPENVIEW_ENABLE_OVERNIGHT_BACKFILL` | `true` | 是否开启美股夜盘历史回补（`BOATS` WS + Robinhood `24_5`） |
| `OPENVIEW_ENABLE_BACKGROUND_TASKS` | `true` | 后台归档、行情流与告警评估总开关 |
| `OPENVIEW_CORS_ORIGINS` | `*` | 允许的 CORS 来源（`*` 时默认放行本机及常见局域网源） |
| `FEISHU_WEBHOOK_URL` | `""` | 可选飞书自定义机器人 Webhook 地址 |
| `FEISHU_WEBHOOK_SECRET` | `""` | 可选飞书 Webhook HMAC-SHA256 签名密钥 |

---

## 架构与文档

- [Architecture v2 架构概览](./docs/ARCHITECTURE_V2.md)
- [性能基准与代码重构报告](./docs/BENCHMARK_REPORT.md)
- [全阶段功能与 API 规格文档](./docs/SPEC.md)

---

## 运行测试

```bash
# 后端单元与集成测试
cd backend && .venv/bin/pytest -v

# 前端类型检查、单元测试与生产构建
cd frontend && npx tsc -b && npm run test -- --run && npm run build
```

---

## 免责声明与开源协议

本项目接入的公开行情、夜盘历史、基本面及回测/模拟交易结果仅供量化学习、技术研究与个人看盘参考，**不构成任何投资或交易建议**。

项目采用 [MIT License](./LICENSE) 开源。
