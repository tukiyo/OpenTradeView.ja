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
|              浏览器 (TradingView Supercharts UI + 手机网页端适配)       |
|  React 19 + TS + Tailwind v4 + Zustand + lightweight-charts v5        |
|  - 桌面端三栏工作区 (>=1024px) & 手机端双层顶栏+底部5栏导航/Sheet (<1024px) |
|  - 顶部栏 (标的搜索/对比叠加(+)/自定义重采样周期/图表设置齿轮/K线倒计时/ |
|           指标模板/Undo-Redo/全屏/PNG截图/快捷买卖与实时纸面模拟交易)     |
|  - 左侧栏 (全套斐波/江恩15项+画笔/几何/形态/测量/放大镜/连续绘图/全锁/     |
|           分层显隐/收藏浮条 + Pointer Events 触控画线与双指捏合兼容)      |
|  - 主图与多副图 Pane (K线 + 多脚本Pine叠加[plot/shape/box/label/table]  |
|                     + 对数/百分比坐标 + 纸面持仓挂单可视化)              |
|  - 右侧可折叠图标栏 (多分组色标自选/数据窗口/警报抽屉/聚合新闻/财报日历/    |
|                     市场筛选器与热门榜/复盘笔记/大盘云图 Treemap)         |
|  - 底部抽屉 (Pine导入编辑器 & 参数设置 / 双引擎回测 / 24/7 告警中心)       |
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
|  - 美股 23/5 交易时段分类器 + 2m/3m/10m/2h/4h/6h/12h 周期聚合合成        |
|  - 本地 SQLite WAL 时序缓存与增量归档器 (archiver.py)                    |
|  - WebSocket 实时报价推送器 (streamer.py)                               |
|  - [M4] Python 回测实验室 (Backtesting.py)                              |
|  - [M5] 24/7 后台告警引擎 (页面弹窗 + 声音 + 飞书 Webhook 签名卡片)      |
|  - [M6] .pine GitHub/URL 安全代拉与多周期数据预取接口                    |
|  - [M8] 实时纸面模拟交易撮合与持仓/挂单状态管理 (paper_trading)          |
|  - [M9] 市场全景引擎 (大盘云图 Treemap / 筛选器 / 财报日历 / 聚合新闻)    |
+-----------------------------------+-----------------------------------+
                                    |
                                    v
+-----------------------------------------------------------------------+
|                  SQLite WAL 持久化数据库 (/app/data/openview.db)       |
+-----------------------------------------------------------------------+
```

---

## 3. 数据库 Schema（SQLite WAL，覆盖 M1–M9）

### M1–M5 已启用表
- `bars(symbol, interval, ts, open, high, low, close, volume, session, trade_date, updated_at)`
  - 主键：`(symbol, interval, ts)`；索引：`idx_bars_symbol_interval_ts`
- `watchlist(symbol, name, category, sort_order, added_at)`
  - 预置精选标的：美股/ETF、期货/贵金属/外汇、加密货币
- `drawings(id, symbol, layout_id, tool_type, points_json, style_json, locked, visible, created_at, updated_at)`
  - 索引：`idx_drawings_symbol_layout`
- `layouts(id, name, config_json, updated_at)` — 多图分屏与界面布局持久化（M2）
- `scripts(id, name, engine, code, params_json, updated_at)` — Pine Script / Python 策略脚本（M4；M6 扩展支持导入来源 URL 与用户 `input` 参数值持久化）
- `backtest_runs(id, script_id, symbol, interval, metrics_json, trades_json, equity_json, created_at)` — 回测历史记录（M4）
- `alerts(id, symbol, interval, condition_json, channels_json, status, last_triggered_at, created_at)` — 24/7 告警规则（M5）
- `alert_logs(id, alert_id, symbol, message, payload_json, triggered_at)` — 告警触发日志（M5）

### M6–M9 新增与扩展表
- `scripts` 字段扩展（兼容向后迁移）：新增 `source_url`（外部 GitHub/URL 导入来源）、`inputs_json`（脚本 `input.*` 解析结构与当前参数值）、`mounted` / 挂载序号持久化，支持多个已导入脚本独立保存参数并同时挂载到图表（M6）。
- `indicator_templates(id, name, indicators_json, updated_at)` — 技术指标组合模板持久化（M8）。
- `paper_accounts(id, name, initial_cash, cash, updated_at)` — 实时纸面模拟盘账户余额与初始资金（M8）。
- `paper_positions(id, account_id, symbol, side, qty, avg_price, stop_loss, take_profit, opened_at)` — 实时纸面模拟盘当前持仓（M8）。
- `paper_orders(id, account_id, symbol, side, order_type, qty, limit_price, stop_loss, take_profit, status, filled_price, realized_pnl, created_at, filled_at)` — 模拟盘委托单（市价/限价）与平仓成交记录（M8）。
- `watchlist_groups(id, name, sort_order, created_at)` 与 `watchlist` 新增 `group_id`、`flag_color` — 多分组自选列表及红/橙/绿/蓝四色旗标筛选（M9）。
- `symbol_notes(id, symbol, title, content, created_at, updated_at)` — 标的复盘交易笔记持久化（M9）。
- `heatmap_presets(id, name, kind, symbols_json, updated_at)` — 自定义大盘云图（Treemap）标的集合持久化（M9）。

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

### 4.6 M6–M9 扩展接口
- **M6（`.pine` 外部导入）**：
  - `POST /api/scripts/import-url` — 服务端代拉 GitHub（自动将 `github.com/<owner>/<repo>/blob/<branch>/<path>` 转换为 `raw.githubusercontent.com` 直链）或任意 `.pine` 文本 URL，做域名/编码/大小限制与基础校验后返回脚本文本与文件名，规避浏览器 CORS 限制。
- **M8（自定义周期重采样、指标模板与实时纸面模拟盘）**：
  - `GET /api/bars` 扩展支持自定义聚合周期：`2m`, `3m`, `10m`, `2h`, `6h`, `12h`（由 1m/5m/1h 基础 K 线在服务端按交易时段聚合生成并支持归档）。
  - `GET /api/indicator-templates` | `POST /api/indicator-templates` | `DELETE /api/indicator-templates/{id}` — 指标模板读写与删除。
  - `GET /api/paper/account` — 获取模拟盘账户资金、当前持仓与历史/挂单委托。
  - `POST /api/paper/reset` — 重置模拟盘初始资金与持仓订单。
  - `GET /api/paper/orders` | `POST /api/paper/orders` | `DELETE /api/paper/orders/{id}` — 下市价/限价单（含止损/止盈）与撤单；价格触发限价单/SL/TP 联动更新。
  - `POST /api/paper/positions/{symbol}/close` | `PATCH /api/paper/positions/{symbol}` — 一键平仓与修改持仓止损止盈。
- **M9（多分组自选、筛选器/热点/日历/聚合新闻、交易笔记与大盘云图 Treemap）**：
  - `GET /api/watchlist/groups` | `POST /api/watchlist/groups` | `PUT /api/watchlist/groups/{id}` | `DELETE /api/watchlist/groups/{id}` — 自选分组管理；`PATCH /api/watchlist/{symbol}` 更新所属分组与色标旗标（`red|orange|green|blue|null`）。
  - `GET /api/market/screener?pool=sp_core|watchlist|all&sort=change_percent&order=desc` — 基于自选股与内置 60–100 只标普/纳指/ETF/期货/加密核心标的池的筛选器与涨跌榜（服务端带 TTL 缓存防 Yahoo 限流）。
  - `GET /api/market/calendar?scope=watchlist|core` — 聚合并按日期分组的近期财报、除息日与拆股事件日历。
  - `GET /api/market/news?scope=watchlist|symbol&symbol=...` — 聚合新闻流（支持当前标的与全部自选池）。
  - `GET /api/notes?symbol=...` | `POST /api/notes` | `PUT /api/notes/{id}` | `DELETE /api/notes/{id}` — 标的复盘交易笔记持久化 CRUD。
  - `GET /api/market/heatmap?preset=sp_core|nasdaq_core|watchlist|<custom_id>` — 返回行业/板块分组、各标的现价、涨跌幅、市值、成交额数据供 Treemap 矩形树图渲染（带 TTL 缓存）。
  - `GET /api/heatmaps` | `POST /api/heatmaps` | `PUT /api/heatmaps/{id}` | `DELETE /api/heatmaps/{id}` — 用户自定义大盘云图/自选云图标的池持久化管理。

---

## 5. 分阶段交付里程碑（M1–M9）

| 阶段 | 状态 | 里程碑名称 | 核心交付内容 | 验收标准 |
| :--- | :--- | :--- | :--- | :--- |
| **M1** | **已完成** | **底座 + Yahoo 23/5 引擎 + 核心看盘** | 项目骨架、SQLite 缓存与增量归档、`sessions.py` 23/5 时段分类、`lightweight-charts` v5 多 Pane（9 个指标 + K 线变换）、RTH/ETH 切换与时段背景着色、基础趋势/水平线画线持久化、自选股与搜索、Docker Compose `:8088` | 前后端单测全通过；真实 Yahoo AAPL/GC=F/BTC-USD 数据联调成功；Vite 生产构建零错误 |
| **M2** | **已完成** | **专业画线工具箱 + 多图分屏联动** | 平行通道、斐波那契回撤/扩展、矩形/文字标注、多头/空头头寸测算（Position Tool）、FRVP 固定范围筹码分布、波浪/谐波/江恩/锚定 VWAP、强弱磁吸与对象树、1–8 图分屏及十字光标/标的/周期同步 | 所有画线可保存/恢复/拖拽；多图同步无延迟卡顿 |
| **M3** | **已完成** | **K 线回放模拟交易 + 财报三表与事件** | Bar Replay 逐根/倍速回放 + 回放模拟下单练习统计；K 线底部 E/D/S 事件徽章；右侧完整财务三表图表、分析师评级与关联新闻 | 回放不泄露未来 K 线；财务数据正常拉取渲染 |
| **M4** | **已完成** | **双引擎自定义脚本与策略回测** | 前端集成 `LuxAlgo/PineTS` 跑 Pine v5/v6 指标与快速策略测试；后端 Python 集成 `Backtesting.py` 并将买卖点与净值回显到 K 线 | Pine 与 Python 示例策略均可在图上渲染信号与回测绩效 |
| **M5** | **已完成** | **24/7 告警与飞书推送 + VM 102 + 手机适配** | 价格/画线/指标穿越后台监控、弹窗+声音+日志中心+飞书 Webhook 签名卡片、部署至 `192.168.100.130:8088`，并完成 `<1024px` 手机网页端双层顶栏/底部5导航 Sheet/Pointer Events 触控画线适配 | 告警触发 5 秒内送达页面与飞书；390×844 手机与 1440×900 桌面实测通过 |
| **M6** | **已完成** | **`.pine` 深度导入与增强运行时** | 本地上传/拖拽与 GitHub URL 导入 `.pine`；多脚本同时挂载与独立参数弹窗；`input.*` 自动表单、`request.security` 多周期注入、兼容转译预处理、`plotshape/bgcolor/fill/hline/line/label/box/table` 全图形与 9 宫格仪表盘渲染；同步支持手机端 | 导入真实 GitHub 脚本 `farbodghasemlu/apex-signal-matrix-pro`（`asmPro.pine`）成功解析参数、在主图渲染信号与仪表盘并支持多脚本同图叠加 |
| **M7** | **已完成** | **左侧全套专业画线与辅助工具箱** | 完整 15 项斐波那契/江恩工具、画笔/荧光笔/箭头/圆与椭圆/三角形/干草叉/头肩/气泡与范围测量、放大镜框选缩放、连续绘图、全锁、分层显隐、收藏浮条、画线 Undo/Redo 栈；同步适配手机画线面板 | 左侧 15 项斐波/江恩及新增工具全部支持落点绘制、选中拖拽编辑、持久化与 Undo/Redo |
| **M8** | **已完成** | **顶部专业控制栏与实时纸面模拟交易** | `2m/3m/10m/2h/6h/12h` 自定义重采样周期与收藏下拉条（根治 1440px 顶栏溢出）、标的对比叠加（`+`）、详细图表设置齿轮（对数/百分比轴、网格、K线倒计时）、指标模板、全屏、PNG 截图、左上角快捷买卖条与实时纸面交易面板；同步适配手机 | `3分` K 线正常重采样；可导出清晰 PNG 截图；实时模拟盘市价/限价下单与止损止盈线在主图联动并持久化 |
| **M9** | **待开发（最终阶段）** | **右侧可折叠工具栏、全套数据抽屉与大盘云图 Treemap** | 右侧可折叠 42px 图标栏 + 多分组自选色标、实时数据窗口（Data Window）、警报抽屉、聚合新闻流、财报日历、市场筛选器与热门榜、复盘交易笔记，以及**大盘云图（Treemap 矩形树图：标普/纳指核心池 + 我的自选 + 自定义云图）**；同步适配手机 | 右栏一键折叠扩大看盘区；数据窗口随光标实时刷新；大盘云图按板块分组渲染市值/成交额矩形树图，支持自由增删自选标的并点击色块直达主图 |

---

## 6. M6–M9 详细功能规格与验收清单

### 6.1 M6：`.pine` 深度导入与增强运行时（优先推进）

1. **多渠道导入与多脚本挂载管理**
   - **导入方式**：支持点击选择本地 `.pine` / `.txt` 文件、拖拽文件进入编辑器/图表区直接导入、粘贴 GitHub 仓库文件 URL（自动转换 `blob` 页面链接为 Raw 直链并走后端 `/api/scripts/import-url` 拉取）以及一键分享/复制源码。
   - **多脚本叠加栈**：从原先单一 `scriptOverlay` 升级为 `mountedScripts[]` 列表，支持多个已保存/导入的 `.pine` 脚本同时叠加在图表上（支持各自开关显隐、独立打开「参数设置」齿轮弹窗、移除或置顶顺序管理，并在图表左上角以类似 TradingView 的脚本图例行展示名称、状态与快捷按钮）。

2. **运行时兼容性增强**
   - **`input.*` 参数解析与动态配置弹窗**：静态+运行时解析脚本内的 `input.int`、`input.float`、`input.bool`、`input.string`、`input.color`、`input.source`、`input.timeframe`（含 `group`、`inline`、`tooltip`、`options`、`minval`、`maxval`），自动渲染分组设置表单弹窗；修改任一参数立即触发当前脚本重算并持久化保存用户配置到 `scripts.inputs_json`。
   - **`request.security` 多周期预取注入**：在运行前扫描脚本所需的跨周期或跨标的请求（如 `"D"`, `"W"`, `"60"`, `"240"` 或 `"SPY"` 等），自动调用本地行情缓存/API 拉取并按时间向前对齐（无未来函数泄露）后注入运行时上下文。
   - **Pine v5/v6 预处理兼容层与行号诊断**：针对常见社区语法差异（如类型注解 `series float`、`method` 语法、常见数组/矩阵封装、命名参数等）提供轻量级转译预处理，并将编译或运行报错精确映射到原始 `.pine` 行号展示给用户。

3. **全图形与仪表盘渲染管线**
   - **时序图层**：支持 `plot`（实线/柱状/阶梯/圆点/隐藏）、`hline`、`fill(p1, p2)` 区间渐变填充、`bgcolor` 竖条背景染色、`barcolor` 单根 K 线覆色。
   - **离散与矢量图形（新增 `PineDrawingPrimitive`）**：支持 `plotshape`（箭头/三角/菱形/圆圈/标签及位置 `location.abovebar/belowbar/top/bottom`）、`plotchar`、`line.new`（支持延伸与虚实样式）、`label.new`（多行文本、方向箭头、背景与边框色）、`box.new`（矩形区间高亮与内嵌文字，如结构区/订单块）。
   - **浮动仪表盘（新增 `PineTableOverlay`）**：完整支持 `table.new` / `table.cell` / `table.merge_cells`，按 `position.top_right`、`bottom_right` 等 9 宫格方位悬浮于图表四角且避免遮挡坐标轴，支持手机端自适应缩放折叠。

4. **实测与移动端适配**
   - 必须以真实社区复杂脚本 [farbodghasemlu/apex-signal-matrix-pro](https://github.com/farbodghasemlu/apex-signal-matrix-pro) 的 `src/asmPro.pine` 完成 GitHub URL 导入、本地文件导入、参数调整、主图信号及仪表盘完整渲染端到端验收。
   - 移动端（`< 1024px`）同步在量化/图表工具栏提供「导入 .pine」按钮、脚本叠加列表与参数配置 Sheet。

---

### 6.2 M7：左侧全套专业画线与辅助工具箱

1. **完整斐波那契与江恩工具族（15 项全齐，对齐 TradingView 菜单）**
   - **斐波那契（11 项）**：
     1. 斐波那契回撤（Fib Retracement）
     2. 斐波那契趋势扩展（Trend-Based Fib Extension）
     3. 斐波那契通道（Fib Channel）
     4. 斐波那契时区（Fib Time Zone）
     5. 斐波那契速度阻力扇（Fib Speed Resistance Fan）
     6. 斐波那契趋势时间（Trend-Based Fib Time）
     7. 斐波那契圈（Fib Circles）
     8. 斐波那契螺旋（Fib Spiral）
     9. 斐波那契速度阻力弧（Fib Speed Resistance Arcs）
     10. 斐波那契楔形（Fib Wedge）
     11. 倾斜扇形（Pitchfan）
   - **江恩（4 项）**：
     1. 江恩箱（Gann Box）
     2. 固定江恩正方（Gann Square Fixed）
     3. 江恩正方（Gann Square）
     4. 江恩扇（Gann Fan）

2. **其余高频实战画线扩展**
   - **趋势线与通道扩展**：信息线（Info Line，自带价差/涨跌幅/角度/K线数标签）、扩展线（Extended Line）、水平射线（Horizontal Ray）、干草叉（Andrews' Pitchfork）。
   - **画笔与几何图形**：画笔（Brush 自由手绘轨迹）、荧光笔（Highlighter 半透明宽涂抹）、箭头线（Arrow）、箭头标记（向上/向下箭头）、圆与椭圆（Circle / Ellipse）、三角形（Triangle）。
   - **标注与测量范围**：价格标签（Price Label）、气泡标注（Callout）、价格范围（Price Range）、日期范围（Date Range）、日期和价格范围（Date & Price Range）。
   - **形态补充**：头肩形态（Head and Shoulders）、ABCD 形态。

3. **左侧底部辅助与操作栈**
   - **放大镜框选缩放**：开启后在主图框选任意时间×价格矩形，图表自动缩放聚焦至该区域（支持一键复位）。
   - **连续绘图模式（Stay in Drawing Mode）**：开启后画完一条线自动保留当前工具，无需重复去左侧栏点选。
   - **一键锁定全部画线 / 分层显隐菜单**：左侧栏独立「锁定全部画线」切换按钮；显隐按钮提供下拉菜单，支持「隐藏画线」「隐藏指标」「隐藏模拟持仓」「全部隐藏」。
   - **收藏工具与浮动工具栏**：画线列表支持点亮星标收藏，有收藏时可开启可拖动的悬浮快捷画线工具条。
   - **画线撤销/重做（Undo / Redo）**：接入全局画线命令历史栈并支持顶部栏按钮与快捷键 `Cmd+Z` / `Cmd+Shift+Z`（Mac）及 `Ctrl+Z` / `Ctrl+Y`。
   - **移动端同步**：移动端画线 Sheet 同步分组呈现新增工具，手机端点击画笔/多点形态均有清晰提示与完成/撤销操作。

---

### 6.3 M8：顶部专业控制栏与实时纸面模拟交易

1. **顶栏重构与自定义重采样周期**
   - 解决 1440px 桌面宽度下左侧按钮溢出折叠问题：周期区改为**收藏周期快捷按钮 + 全周期下拉选择器**（内置 `1分、2分、3分、5分、10分、15分、30分、1时、2时、4时、6时、12时、日线、周线、月线`，用户可勾选星标决定外显哪些周期）。
   - **标的对比叠加（`+` 号）**：支持在同一主图或百分比坐标下叠加多只对比标的（如 `QQQ` 叠加 `SPY`、`NVDA` 对比 `AMD`），并展示各自独立图例与颜色切换/删除。

2. **详细图表设置、模板、全屏与截图**
   - **图表设置齿轮弹窗**：
     - 坐标轴模式：普通（Regular）、百分比（Indexed to 100 / Percent）、对数坐标（Logarithmic）、反转价格轴（Invert Scale）；
     - 实时 K 线收盘倒计时标签（显示当前周期还剩 `mm:ss` 收线，如 `01:50`）；
     - 外观精细配置：阳线/阴线边框与实体颜色自定义、网格线显示模式、十字光标虚实线。
   - **指标模板**：支持将当前图表挂载的内置指标组合及参数保存为模板（持久化到 `indicator_templates`），一键切换如「趋势均线套」「短线动量套」。
   - **全屏与快照截图**：一键 Fullscreen 看盘；利用 Canvas 合成当前图表（含 K 线、指标、画线、OHLC 图例与品牌水印）高清导出为 `.png` 图片下载或一键复制到剪贴板。

3. **左上角快捷买卖与实时纸面模拟交易（Paper Trading）**
   - **图表快捷下单条（可开启/关闭）**：类似 TradingView 左上角「卖出 / 买入手数 / 买入」实时报价直投条，一键按当前最新价市价下单。
   - **交易模拟面板与图表可视化**：
     - 支持市价单（Market）、限价单（Limit），下单可附带止损价（SL）/止盈价（TP）；
     - 活跃持仓线、挂单线、SL/TP 水平线直接在主图实时渲染（显示浮动盈亏金额与百分比），支持拖拽修改止损止盈位或点击线旁 `×` 一键平仓/撤单；
     - 完整委托流水、平仓盈亏与总权益曲线持久化至 SQLite，支持重置模拟账户；手机端同步提供紧凑下单卡片与持仓开关。

---

### 6.4 M9：右侧可折叠工具栏、全套数据抽屉与大盘云图（Treemap）

1. **右侧可折叠图标栏（42px 细图标条 + 按需滑出抽屉）**
   - 桌面端右侧边缘常驻 42px 图标导航栏（参照 TradingView 右栏设计，剔除社交聊天），点击当前激活图标可**彻底折叠收起右侧抽屉**，将主图面积最大化；再次点击任意图标即滑出对应抽屉，支持抽屉宽度记忆。

2. **右侧全套数据抽屉模块**
   - **多分组自选列表 & 四色旗标**：支持新建/重命名/删除多个自选分组（如「AI 核心」「大宗观察」），每个标的左侧支持点击切换红/橙/绿/蓝旗标并支持按旗标聚合筛选。
   - **数据窗口（Data Window）**：独立列表视图，鼠标或手指十字光标悬停任意 K 线时，按行清晰列出该根 K 线时间戳、交易时段、开/高/低/收/涨跌幅/成交量，以及当前启用的所有技术指标与已挂载 `.pine` 脚本每条序列的精确数值。
   - **警报快捷抽屉**：直观浏览活跃/已触发告警并快速跳转管理。
   - **聚合新闻流**：支持在「当前标的资讯」与「全部自选股实时新闻聚合」间切换。
   - **财报与分红日历**：按未来/近期日期分组展示自选与核心标的池的财报发布窗口、EPS 预期及除息日（Ex-Dividend Date）。
   - **市场筛选器与热门榜**：针对自选股 + 预置 60–100 只美股/ETF/期货/加密核心标的池，提供涨跌幅榜、振幅榜、PE/市值/RSI 超买超卖实时筛选，点击任一行直接切入主图。
   - **复盘交易笔记**：按标的关联记录交易计划与复盘日记，支持搜索与编辑，持久化到 `symbol_notes`。

3. **大盘云图（Market Heatmap — 矩形树图 Treemap）**
   - **入口与视图模式**：可在右侧栏快速开启小窗预览，并支持顶部/右侧一键进入**全屏大盘云图工作区**（手机端纳入底部/快捷切换视图并针对竖屏布局比例做自适应调整）。
   - **三大标的池数据源**：
     1. **标普 / 纳指核心板块池**：预置约 60–100 只代表性大盘成分股并按行业分组（半导体、软件与云、互联网平台、消费电子、金融银行、医药生物、工业制造、能源、可选消费等），服务端通过分批+TTL 缓存稳定更新行情避免触发 Yahoo 限流；
     2. **我的自选云图**：自动根据当前自选分组动态生成矩形树图，直观观察持仓/关注池冷暖；
     3. **自定义云图**：支持用户创建多套自定义云图配置，通过搜索框/勾选清单自由增删任意标的（美股/ETF/加密等）并持久化到 SQLite（`heatmap_presets`）。
   - **可视化与交互细节**：
     - 面积权重支持一键切换：**总市值（Market Cap） / 成交额（Dollar Volume） / 等权面积（Equal Weight）**；
     - 颜色按当日涨跌幅梯度着色（如 `-3%` 以下至 `+3%` 以上多档明暗渐变），并严格响应全局「绿涨红跌 / 红涨绿跌」配色；
     - 采用 Squarified Treemap 算法保证矩形纵横比美观易读，大色块显示代码+涨跌幅+现价，小色块按面积自适应字号并在悬停（或手机轻点一次预览）展示完整卡片；
     - **点击任意色块直接跳转主图并切换为该标的看盘**。
