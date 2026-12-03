# OpenView v2 技术演进架构蓝图（"无限时间"视角重审）

## 一、现状诊断与系统天花板

经过本次深度性能剖析、安全加固与代码减半重构，OpenView v1 已消除了大部分单机瓶颈（SQLite 连接池与部分索引、O(1) 增量指标、Pine Web Worker 隔离、Zustand 细粒度订阅）。但若以更长远的可扩展性、多数据源容灾与沙箱安全标准审视，现有架构仍存在四个结构性天花板：

1. **存储耦合天花板**：配置账本（自选股、画线、模拟盘订单、告警）与高频历史 OHLCV 时序数据共用同一只 SQLite 文件。海量历史 Bar 写入会触发 WAL 膨胀、Checkpointer 阻塞交易事务，也难以支持跨标的多周期向量化扫描。
2. **数据源单点与无时间旅行边界**：高度耦合 `yfinance` 非官方接口与 Yahoo Protobuf WebSocket。缺少多上游（Polygon/Alpaca/Binance/本地 CSV/Parquet）的标准化适配器、自适应熔断限流与可确定性回放录制通道。
3. **Python 策略沙箱语言级对抗风险**：当前采用“AST 白名单 + 受限模块代理 + `spawn` Worker 进程 + 15s 硬杀”已能拦截常规 RCE 与死循环，但 CPython 同宿主进程仍共享宿主内核权限与部分对象内省面，内存炸弹或 C 扩展层逃逸仍需 OS 级或 Wasm 级硬边界。
4. **前端高频流状态模型耦合**：虽然已落地 selector 拆分与图内 `IncrementalIndicatorSession` O(1) 局部刷新，但全局 `quotes`、`panes[].bars` 仍挂在同一个 React/Zustand 状态树上；极端多屏并发高频 Tick 下，UI 状态快照复制仍有进一步剥离为零分配事件总线的空间。

---

## 二、v2 目标架构分层设计

```mermaid
flowchart TD
    UI["Frontend UI Shell (React + Zustand Low-Freq UI Store)"]
    BUS["Frontend High-Freq TickBus (Zero-Alloc RingBuffer -> Canvas / LWC)"]
    WORKER["Frontend Compute Workers (PineTS Wasm/Worker + Canvas Offscreen)"]
    GW["API & WebSocket Gateway (FastAPI + RateLimiter + Backpressure)"]
    MDB["Unified MarketDataBus (Adapter Registry + CircuitBreaker + Replay Recorder)"]
    CAL["MarketCalendar & CorporateAction Engine (TradingHours / Splits / Dividends)"]
    ENG["Domain Engines: AlertEngine (Event-Driven) | PaperLedger (Append-Only) | Backtester"]
    SBX["Isolated Strategy Sandbox (Pyodide/Wasm or nsjail + seccomp-bpf + cgroups)"]
    OLTP["OLTP Store (SQLite/WAL or Postgres: Accounts, Orders, Drawings, Alerts)"]
    TSDB["Time-Series Tier (DuckDB + Partitioned Parquet: Hot/Warm/Cold OHLCV)"]

    UI <-->|"HTTP / Low-Freq Control"| GW
    GW -->|"Binary/Delta WS Stream"| BUS
    BUS --> WORKER
    GW --> MDB
    GW --> ENG
    MDB --> CAL
    MDB --> TSDB
    ENG --> CAL
    ENG --> SBX
    ENG --> OLTP
    SBX -->|"Immutable Arrow/SharedArray"| TSDB
```

### 核心子系统演进要点

#### 1. 统一 `MarketDataBus` 与熔断/录制重放
- **统一 Provider 协议**：抽象标准 `BarProvider` / `TickStreamProvider` / `FundamentalsProvider`，将 Yahoo、加密货币交易所（Binance/Coinbase WS）、美股合规行情源（Polygon/Alpaca）注册为可降级优先级链。
- **单飞请求合并（Singleflight）+ 自适应熔断器**：同一 `(symbol, interval)` 并发冷启动仅放行 1 次上游抓取；上游连续 429/5xx 自动进入半开退避并回退本地热层快照。
- **确定性行情录制与重放**：所有入站 Tick 追加写入按日分片的 WAL 日志，支持回测引擎、告警压测和混沌工程直接对历史日内微观结构做“零外部网络”精确回放。

#### 2. 存储冷热分层：OLTP（SQLite/PG）与时序引擎（DuckDB + Parquet）解耦
- **热交易与状态层（OLTP）**：保留 SQLite WAL（单机桌面模式）或平滑切换 PostgreSQL（多用户部署），仅存储 `paper_accounts/positions/orders`、`alerts/alert_logs`、`drawings`、`layouts`、`scripts`。交易账本采用不可变流水（`ledger_entries`）+ 投影余额，天然具备对账与审计能力。
- **历史 K 线时序层（DuckDB + Hive-Partitioned Parquet）**：按 `market_type/symbol/interval/year` 列式压缩存储历史 K 线与复权因子；回测与市场筛选器直接通过 DuckDB 向量化扫描（单核百毫秒级计算全市场 500 标的 1 年指标），彻底告别 Pandas 在内存里重复拼装。

#### 3. 策略执行强沙箱演进（Wasm / OS 内核双路线）
- **路线 A（浏览器/服务端同构 Pyodide / Wasmtime）**：策略代码与精简 NumPy 核跑在无文件系统、无宿主网络 capability 的 Wasm 线性内存沙箱中，天然硬限制内存页上限与指令 Fuel 配额，彻底杜绝 Python C 扩展对象逃逸。
- **路线 B（Linux/容器生产环境 `nsjail` / MicroVM）**：保留 `spawn` 进程模型并外包 `nsjail + seccomp-bpf + cgroups v2`（`--rlimit_as` 限制 512MB、禁止 `clone`/`socket`/`openat` 写权限、只读挂载策略依赖）。

#### 4. 统一 `MarketCalendar` 与动态复权引擎
- 从固定偏移硬编码演进为独立 `MarketCalendar` 服务：精确建模美股早退市日（如感恩节次日/圣诞前夜 13:00 ET 收盘）、夏令时跳变、节假日休市以及期货展期日历，供 K 线聚合、Session 背景条、Bar 收盘倒计时和回测滑点模型共享。
- 复权与行情分离：底层统一存储原始未复权 OHLCV 与拆股/分红事件因子，由查询层按用户视角（不复权 / 前复权 / 后复权）实时计算投影，消除 1d 前复权与分时未复权在接缝处的价差断层。

#### 5. 前端高频/低频双平面解耦
- **高频平面（TickBus + Ref-based Canvas）**：WebSocket 收到的 `tick`/`bar` 更新写入按标的索引的轻量级环形缓冲，直接通过订阅回调驱动对应 `ChartContainer` 的 `series.update()` 与 `IncrementalIndicatorSession.updateTail()`，完全绕过 React Reconciler 与 Zustand 顶层对象浅拷贝。
- **低频平面（UI Store）**：仅保留布局、选中工具、模态框、抽屉开关、自选列表结构等低频交互状态。报价清单卡片仅对可见视口行按 250ms 批刷。

---

## 三、可观测性与工程 SLO 规范

| 指标维度 | 关键采集指标（OpenTelemetry / Prometheus） | 目标 SLO |
|---|---|---|
| 行情热路径 | `ws_fanout_encode_ms`、`ws_queue_depth`、`tick_to_render_p99_ms` | P99 服务端扇出延迟 `< 15 ms` |
| 告警引擎 | `alert_eval_cycle_ms`、`alert_trigger_to_feishu_ms`、`stale_bar_ratio` | 评估循环 `< 200 ms`，端到端触发 `< 1.5 s` |
| 回测沙箱 | `backtest_queue_wait_ms`、`backtest_exec_p95_ms`、`sandbox_kill_total` | 常规 10 年日线回测 P95 `< 800 ms` |
| 存储引擎 | `sqlite_write_lock_wait_ms`、`duckdb_scan_rows_per_sec`、`cache_hit_ratio` | 本地 K 线缓存命中率 `>= 98%` |

---

## 四、分阶段渐进迁移路线图

| 阶段 | 核心交付 | 迁移策略与风险控制 |
|---|---|---|
| **Phase 1（已完成）**：单机极致性能与防御重构 | SQLite 连接池+部分索引、AST/Worker 回测隔离、O(1) 增量前端指标、Zustand 细粒度订阅、代码体积减半 | 100% 向后兼容现有 REST/WS 协议与 SQLite Schema，具备完整前后基准与 84 项自动化测试兜底 |
| **Phase 2（2–3 周）**：数据总线与双存储分层 | 抽离 `MarketDataBus` 多源适配器；引入 DuckDB/Parquet 历史库；上线统一 `MarketCalendar` 节假日表 | 双写灰度比对（SQLite vs Parquet bar diff = 0），保留回滚开关 |
| **Phase 3（4–6 周）**：Wasm/nsjail 强沙箱与前端 TickBus | 将 Python/Pine 策略统一下沉 Wasm/Pyodide 或 `nsjail` 容器；前端高频 Tick 旁路 React 状态树 | 按功能开关（Feature Flag）逐步切换计算通道，确保老策略 100% 兼容 |
