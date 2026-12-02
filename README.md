# OpenView — 本地全功能 TradingView 复刻终端

OpenView 是一款部署在本地 / 局域网服务器上的 TradingView 复刻终端，接入 **Yahoo Finance 免费行情数据**，支持 **2026-12-06 后美股 23/5 全天候交易时段（夜盘/盘前/盘中/盘后）**、大宗期货/贵金属、外汇与加密货币。

详细需求设计、数据库 Schema、API 契约与 5 期里程碑路线图见 [docs/SPEC.md](./docs/SPEC.md)。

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
