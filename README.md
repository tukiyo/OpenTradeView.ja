# OpenView — 本地全功能 TradingView 复刻终端

OpenView 是一款部署在本地 / 局域网服务器上的 TradingView 复刻终端，接入 **Yahoo Finance 免费行情与基本面数据**，已完成 M1–M5 全阶段核心功能：

- **M1 核心引擎与看盘**：美股 23/5 全天候交易时段（夜盘/盘前/盘中/盘后 + 维护窗口过滤）与时段着色、期货/贵金属/外汇/加密货币、`lightweight-charts` v5 多 Pane（MA/EMA/BOLL/VWAP/VOL/MACD/RSI/KDJ/ATR + 5 种 K 线形态）、SQLite WAL 本地缓存与后台归档、WebSocket 实时报价推送、可选访问密码门禁。
- **M2 专业画线与多图联动**：17 种画线工具（趋势线/射线/平行通道/斐波那契/江恩箱/FRVP 筹码分布/锚定 VWAP/艾略特波浪/XABCD 谐波/多空头寸测算/文字标注/标尺）、强弱磁吸与对象树、1–8 图分屏及十字光标/标的/周期/可视范围同步与布局持久化。
- **M3 K 线回放与财报事件**：Bar Replay 逐根/倍速历史回放与模拟盘下单（含 SL/TP 与胜率/盈亏比/最大回撤统计，严格零未来泄露）、主图底部 E/D/S 事件徽章、右侧财务三表 SVG 图表（年报/季报切换）、分析师评级与关联新闻流。
- **M4 双引擎脚本与回测实验室**：前端集成 `LuxAlgo/PineTS` 浏览器端运行 Pine Script v5/v6 指标与策略；后端集成 `Backtesting.py` 受控沙箱执行 Python 策略（佣金/滑点建模），双引擎均可将指标线与买卖点直接叠加至主图并展示净值曲线。
- **M5 24/7 告警引擎与飞书推送**：支持价格/涨跌幅、水平线与趋势线线性插值突破、RSI/MA/MACD 指标条件监控；触发后实时推送浏览器 Toast 弹窗 + Web Audio 双音提醒 + 触发日志中心 + 飞书 Webhook HMAC-SHA256 签名卡片。

详细需求设计、数据库 Schema 与 API 契约见 [docs/SPEC.md](./docs/SPEC.md)。

---

## 本地开发启动

### 1. 启动后端（Python 3.12 + FastAPI）

```bash
cd backend
uv venv --python 3.12
uv pip install -e ".[dev]"
.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8088 --reload
```

### 2. 启动前端（React + Vite + lightweight-charts v5）

```bash
cd frontend
npm install
npm run dev
```

打开浏览器访问 `http://localhost:5173`（Vite 已自动代理 `/api` 与 `/ws` 到 `:8088`）。

---

## Docker Compose 一键部署（适用 PVE VM 102）

默认对外暴露 **`8088`** 端口（避开 VM 102 已占用的 `3000` 和 `8001` 端口），SQLite 数据挂载于 `./data`。

```bash
cp .env.example .env
# 若需在公网/反代场景启用密码保护，在 .env 中设置 OPENVIEW_ACCESS_PASSWORD=你的密码
docker compose up -d --build
```

部署完成后访问：`http://192.168.100.130:8088`

---

## 运行测试

```bash
# 后端单元测试
cd backend && .venv/bin/pytest -v

# 前端单元测试与生产构建
cd frontend && npm run test -- --run && npm run build
```
