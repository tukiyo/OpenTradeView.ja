# OpenView — 本地全功能 TradingView 复刻项目规格文档

## 1. 项目定位与目标

**OpenView** 是一个面向个人量化与多市场看盘的全功能本地 TradingView 复刻系统，默认接入 **Yahoo Finance 免费行情与基本面数据源**，最终通过 Docker Compose 部署在局域网 **PVE VM 102（Ubuntu 22.04，`192.168.100.130:8088`）** 上 24 小时运行。

### 1.1 覆盖市场与交易规则
- **美股与 ETF（含 2026-12-06 起 23/5 全天候交易新规）**
  - 时区基准：`America/New_York`（自动适配 EDT/EST 夏冬令时）
  - **夜盘（Overnight）**：周日至周四 `21:00 – 24:00 ET`（时间戳归属**次日交易日** `trade_date`）及周一至周五 `00:00 – 04:00 ET`（归属当日 `trade_date`）
  - **盘前（Pre-Market）**：周一至周五 `04:00 – 09:30 ET`
  - **常规盘（Regular / RTH）**：周一至周五 `09:30 – 16:00 ET`
  - **盘后（Post-Market）**：周一至周五 `16:00 – 20:00 ET`
  - **每日系统维护窗口**：周一至周四 `20:00 – 21:00 ET`（休市暂停 1 小时）
  - **周末休市**：周五 `20:00 ET` 至 周日 `21:00 ET`
- **大宗商品、股指期货、贵金属与外汇**：如 `ES=F`, `NQ=F`, `GC=F`, `SI=F`, `CL=F`, `EURUSD=X`（连续交易时段，不做美股 RTH 裁剪）
- **加密货币**：如 `BTC-USD`, `ETH-USD`, `SOL-USD`（`24x7` 连续交易）

---

## 2. 总体技术架构

```text
+-----------------------------------------------------------------------+
|                       浏览器 (TradingView Supercharts UI)               |
|  React 19 + TS + Tailwind v4 + Zustand + lightweight-charts v5        |
|  - 顶部栏 (标的搜索/周期/图表类型/指标/RTH-ETH/时段着色/时区/主题)      |
|  - 左侧栏 (专业画线工具箱 + 磁吸/锁定/删除)                              |
|  - 主图与多副图 Pane (K线 + 叠加指标 + Volume/MACD/RSI/KDJ/ATR)        |
|  - 右侧栏 (自选股分组/实时报价闪烁/基本面摘要/财务三表)                   |
|  - 底部抽屉 (PineTS 脚本编辑器 / 策略回测实验室 / 告警中心)             |
+-----------------------------------+-----------------------------------+
                                    | HTTP REST (/api/*) + WS (/ws/quotes)
                                    v
+-----------------------------------------------------------------------+
|                   Nginx / 统一入口 (:8088) + 认证开关中间件              |
+-----------------------------------+-----------------------------------+
                                    |
                                    v
+-----------------------------------------------------------------------+
|                FastAPI 后端服务 (Python 3.12 + Uvicorn)                |
|  - MarketDataProvider 抽象层 -> YahooProvider (yfinance + Chart v8)   |
|  - 美股 23/5 交易时段分类器 (sessions.py) + 4h/自定义周期合成            |
|  - 本地 SQLite WAL 时序缓存与增量归档器 (archiver.py)                    |
|  - WebSocket 实时报价推送器 (streamer.py)                               |
|  - [M4] Python 回测实验室 (quantjourney-bt / Backtesting.py)          |
|  - [M5] 24/7 后台告警引擎 (页面弹窗 + 声音 + 飞书 Webhook 签名卡片)      |
+-----------------------------------+-----------------------------------+
                                    |
                                    v
+-----------------------------------------------------------------------+
|                  SQLite WAL 持久化数据库 (/app/data/openview.db)       |
+-----------------------------------------------------------------------+
```

---

## 3. 数据库 Schema（SQLite WAL，覆盖 M1–M5）

### M1 已启用核心表
- `bars(symbol, interval, ts, open, high, low, close, volume, session, trade_date, updated_at)`
  - 主键：`(symbol, interval, ts)`；索引：`idx_bars_symbol_interval_ts`
- `watchlist(symbol, name, category, sort_order, added_at)`
  - 预置精选标的：美股/ETF、期货/贵金属/外汇、加密货币
- `drawings(id, symbol, layout_id, tool_type, points_json, style_json, locked, visible, created_at, updated_at)`
  - 索引：`idx_drawings_symbol_layout`

### M2–M5 预留扩展表
- `layouts(id, name, config_json, updated_at)` — 多图分屏与界面布局持久化（M2）
- `scripts(id, name, engine, code, params_json, updated_at)` — Pine Script / Python 策略脚本（M4）
- `backtest_runs(id, script_id, symbol, interval, metrics_json, trades_json, equity_json, created_at)` — 回测历史记录（M4）
- `alerts(id, symbol, interval, condition_json, channels_json, status, last_triggered_at, created_at)` — 24/7 告警规则（M5）
- `alert_logs(id, alert_id, symbol, message, payload_json, triggered_at)` — 告警触发日志（M5）

---

## 4. REST & WebSocket API 契约

### 4.1 鉴权与健康检查
- `GET /api/health` — 服务与数据库状态检查
- `GET /api/auth/status` — 返回 `{"auth_required": bool, "authenticated": bool}`
- `POST /api/auth/login` — 当 `OPENVIEW_ACCESS_PASSWORD` 非空时校验密码并签发 Token/Cookie

### 4.2 行情与缓存
- `GET /api/search?q=...` — 标的搜索联想（Yahoo Finance Search + 内置热门兜底）
- `GET /api/bars?symbol=AAPL&interval=5m&session_mode=eth&limit=800&refresh=false`
  - 返回 `{"symbol", "interval", "session_mode", "market_type", "cache_hit", "bars": [...]}`
- `GET /api/quote?symbol=AAPL` — 单标的实时快照报价与时段状态
- `GET /api/summary/{symbol}` — 标的基本面摘要（52周高低、市值、PE、交易所等）
- `GET /api/events/{symbol}` — 公司事件 E(财报)/D(分红)/S(拆股)
- `GET /api/fundamentals/{symbol}?period_type=annual|quarterly` — 财务三表、分析师评级与关联新闻
- `GET /api/cache/status` — 本地 SQLite 缓存条数、最后归档时间

### 4.3 自选股、画线与布局持久化
- `GET /api/watchlist` | `POST /api/watchlist` | `DELETE /api/watchlist/{symbol}` | `PUT /api/watchlist/reorder`
- `GET /api/drawings?symbol=AAPL&layout_id=default` | `POST /api/drawings` | `PUT /api/drawings/{id}` | `DELETE /api/drawings/{id}` | `DELETE /api/drawings?symbol=...`
- `GET /api/layouts` | `GET /api/layouts/{id}` | `PUT /api/layouts/{id}` | `DELETE /api/layouts/{id}`

### 4.4 脚本、回测与 24/7 告警推送（M4–M5）
- `GET /api/scripts` | `POST /api/scripts` | `PUT /api/scripts/{id}` | `DELETE /api/scripts/{id}`
- `POST /api/backtest/run` | `GET /api/backtest/runs` | `DELETE /api/backtest/runs/{id}`
- `GET /api/alerts` | `POST /api/alerts` | `PUT /api/alerts/{id}` | `DELETE /api/alerts/{id}` | `POST /api/alerts/{id}/evaluate`
- `GET /api/alerts/logs` | `POST /api/alerts/test-feishu`

### 4.5 WebSocket 实时订阅
- `WS /ws/quotes`
  - 客户端发送：`{"action": "subscribe", "symbols": ["AAPL", "BTC-USD"], "interval": "5m"}`
  - 服务端推送：`{"type": "quote", "data": {...}}`、`{"type": "bar", "symbol": "...", "interval": "...", "bar": {...}}` 与 `{"type": "alert", "data": {...}}`

---

## 5. 五期分阶段交付里程碑

| 阶段 | 里程碑名称 | 核心交付内容 | 验收标准 |
| :--- | :--- | :--- | :--- |
| **M1** | **底座 + Yahoo 23/5 引擎 + 核心看盘** | 项目骨架、SQLite 缓存与增量归档、`sessions.py` 23/5 时段分类、`lightweight-charts` v5 多 Pane（9 个指标 + K 线变换）、RTH/ETH 切换与时段背景着色、基础趋势/水平线画线持久化、自选股与搜索、Docker Compose `:8088` | 前后端单测全通过；真实 Yahoo AAPL/GC=F/BTC-USD 数据联调成功；Vite 生产构建零错误 |
| **M2** | **专业画线工具箱 + 多图分屏联动** | 平行通道、斐波那契回撤/扩展、矩形/文字标注、多头/空头头寸测算（Position Tool）、FRVP 固定范围筹码分布、波浪/谐波/江恩/锚定 VWAP、强弱磁吸与对象树、1–8 图分屏及十字光标/标的/周期同步 | 所有画线可保存/恢复/拖拽；多图同步无延迟卡顿 |
| **M3** | **K 线回放模拟交易 + 财报三表与事件** | Bar Replay 逐根/倍速回放 + 回放模拟下单练习统计；K 线底部 E/D/S 事件徽章；右侧完整财务三表图表、分析师评级与关联新闻 | 回放不泄露未来 K 线；财务数据正常拉取渲染 |
| **M4** | **双引擎自定义脚本与策略回测** | 前端集成 `LuxAlgo/PineTS` 跑 Pine v5/v6 指标与快速策略测试；后端 Python 集成 `quantjourney-bt` / `Backtesting.py` 并将买卖点与净值回显到 K 线 | Pine 与 Python 示例策略均可在图上渲染信号与回测绩效 |
| **M5** | **24/7 告警与飞书推送 + VM 102 部署** | 价格/画线/指标穿越后台监控、弹窗+声音+日志中心+飞书 Webhook 签名卡片、性能压测并部署上线到 `192.168.100.130:8088` | 触发告警 5 秒内送达页面与飞书；VM 102 重启自恢复 |
