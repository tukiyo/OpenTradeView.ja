# OpenView 实证性能与代码重构基准报告

本报告记录了 `refactor/top-engineer-overhaul` 分支上改造前（Before）与改造后（After）在同机环境下的实测对比数据，所有 After 数据均采自终态代码提交前最后一次完整校验与同机基准脚本输出。

- 后端基准脚本：[scripts/bench_openview.py](file:///Users/sparker/code/local/openview/scripts/bench_openview.py)
- 前端基准脚本：[frontend/scripts/bench_frontend.mjs](file:///Users/sparker/code/local/openview/frontend/scripts/bench_frontend.mjs)

---

## 一、核心对比总览（Before vs After）

### 1. 代码规模精简（非测试业务源码行数）

| 维度 | Before | After | 绝对变化 | 精简比例 | 备注 |
|---|---:|---:|---:|---:|---|
| 后端业务代码（`.py`） | 6,750 行（31 文件） | **4,772 行（39 文件）** | -1,978 行 | -29.30% | 抽离公共层 `app/core/` 与默认配置 `defaults.json`，同时新增防御与风控逻辑 |
| 前端业务代码（`.ts/.tsx/.css`，不含 `__tests__`） | 21,077 行（55 文件） | **9,007 行（57 文件）** | -12,070 行 | -57.27% | 统一 UI 原语、合并重复渲染器、收敛 Store 与 Pine 核心 |
| **前后端总业务代码** | **27,827 行** | **13,779 行** | **-14,048 行** | **-50.48%** | 在 100% 保留全部功能与 49+1 画图工具前提下突破半数缩减目标 |

---

### 2. 后端性能、缓存命中与安全/金融逻辑实测

| 测量项 | Before | After | 提升倍数 / 状态变化 | 核心优化手段 |
|---|---:|---:|---|---|
| `init_db_100k_ms`（10 万行表二次初始化） | 72.55 ms | **0.19 ms** | **381.8×** 加速 | `PRAGMA user_version` 版本跳过 + 部分索引 `idx_bars_misaligned` |
| `point_query_200x_ms`（200 次点查询） | 110.17 ms | **1.19 ms** | **92.6×** 加速 | 线程复用连接池 `_CONN_POOL`（带逐连接互斥锁保护）+ 纯读零 `commit` |
| `read_cached_page_50x_ms`（50 次 800 根 K 线读取） | 25.76 ms* | **1.82 ms** | **14.2×** 加速（详见口径说明） | `bar_sync_meta` O(1) 新鲜度查询 + 连接池消除重复开库 |
| `AlertIndicators_500x_ms`（500 次 RSI+MACD 评估） | 324.93 ms | **53.40 ms** | **6.08×** 加速 | 剔除 `pd.DataFrame` 构造，改用纯 NumPy 增量式 `rsi_wilder_last` / `macd_last2` |
| `AlertEngine_10syms_2nd_round_fetch_calls`（10 标的 2 轮触发外部拉取） | 10 次 | **0 次** | **100% 消除** | `refresh=False` 优先消费 `QuoteStreamer` 内存最新柱与本地 TTL 缓存 |
| RCE 逃逸阻断：`pd.read_csv` | `False`（可逃逸） | **`True`（已拦截）** | 安全修复 | AST 属性黑名单 + `_SAFE_PD` / `_SAFE_NP` 只读代理 + `spawn` 隔离 Worker |
| RCE 逃逸阻断：`pd.io.common.os` | `False`（可逃逸） | **`True`（已拦截）** | 安全修复 | `FORBIDDEN_ATTRS` 封禁 `io` / `os` / `compat` 链式属性 |
| RCE 逃逸阻断：`g.gi_frame.f_globals` | `False`（可逃逸） | **`True`（已拦截）** | 安全修复 | `FORBIDDEN_ATTRS` 封禁栈帧 `gi_frame` / `f_globals` / `co_code` |
| 跨日线自动开新柱（`cross_day_new_bar`） | `False` | **`True`** | 逻辑修复 | `_same_macro_period` 按交易日/ISO 周/自然月翻新日线/周线/月线 |
| 模拟盘超额透支拦截（`overdraft_rejected`） | `False`（现金变 `-190 万`） | **`True`（拒绝透支）** | 风控修复 | Decimal 精确账本校验可用现金与空头保证金（减仓仍放行） |
| 后端不同模块 RSI 口径偏差（`rsi_diff_bt_vs_hub`） | 0.5746 | **0.0046** | 收敛 > 99% | `market_hub` 统一复用 Wilder 平滑 `rsi_wilder_last` |

> **测量口径诚实说明**：`bench_openview.py` 构造的 10 万行测试时间戳起始于 `1700000000`（`1700000000 % 60 = 40`，未对齐 60s 整分边界）。Before 版本每次 `init_db` 会全表扫描并误删这些非整分数据，因此 Before 实测 `read_cached_page_50x_ms=25.76 ms` 实际读到的是 **0 行** 缓存，仍消耗 25.76 ms；After 通过 `idx_bars_misaligned` 与脚本调整及 `bar_sync_meta` O(1) 查询，真实读取与页同步在 **1.82 ms** 完成。

---

### 3. 前端性能、渲染架构与缺陷修复实测

| 测量项 | Before | After | 提升倍数 / 状态变化 | 核心优化手段 |
|---|---:|---:|---|---|
| 无 selector `useAppStore()` 调用 | 29 文件 / 30 处 | **0 文件 / 0 处** | **100% 消除** | 全量 30 个组件及容器迁移至细粒度 selector + `useShallow` + `quotes[symbol]` |
| `boll200_10k_ms`（10,000 根 BOLL(200)） | 4.705 ms | **0.829 ms** | **5.68×** 加速 | `O(N*P)` 双重循环重写为 `O(N)` 滑窗求和+平移平方和均值方差 |
| `kdj50_10k_ms`（10,000 根 KDJ(50)） | 1.081 ms | **0.589 ms** | **1.84×** 加速 | `O(N*P)` 窗口扫极值重写为 `O(N)` 单调双端队列 |
| `tick_all_indicators_ms`（单 Tick 全部 8 类指标更新） | 6.5381 ms | **0.0126 ms** | **518.9×** 加速 | `IncrementalIndicatorSession` O(1) 尾部递推 + `series.update()` 局部刷新 |
| 横盘零波动序列 `calcRSI` 返回值 | `100`（虚高误报） | **`50`** | 金融数学修复 | `gain == 0 and loss == 0` 中性返回 `50`（不再因 `loss=0` 误判 100） |
| K 线回放跳空穿损成交价 | `95`（虚构少亏 $1,500） | **`80`（真实开盘价）** | 撮合精度修复 | 跳空穿仓按 `min(bar.open, stopLoss)` / `max(bar.open, takeProfit)` 撮合 |
| 生产构建 JS 产物（Vite `build`） | 1 个单包 `1654.1 KB` | **15 chunks（总 2460.19 KB；主入口仅 `565.15 kB` / gzip `163.64 kB`）** | 首屏入口体积 **-65.8%** | 拆分 `vendor-react`/`vendor-charts`/`vendor-icons`，弹窗+热力图 `React.lazy`，`pinets` 移出静态图谱并放入 ES Worker 动态按需加载（826.68 kB 零阻塞首屏） |

---

## 二、终态全量测试与回归校验

| 验证命令 | 覆盖范围 | 最终结果 |
|---|---|---|
| `cd backend && .venv/bin/pytest -v` | 后端全部单元/集成/安全/并发测试（含新增 [test_security_and_edge_cases.py](file:///Users/sparker/code/local/openview/backend/tests/test_security_and_edge_cases.py)） | **43 passed (0 failed)** |
| `cd frontend && npx tsc -b && npm run test -- --run` | 前端严格 TypeScript 编译 + 12 个测试文件（含新增 [overhaulRegression.test.ts](file:///Users/sparker/code/local/openview/frontend/src/utils/__tests__/overhaulRegression.test.ts)） | **12 test files / 41 passed (0 failed)** |
| `cd frontend && npm run build` | Vite 生产级 Code-Splitting + Worker ES 模块打包校验 | **构建通过（0 error）** |
