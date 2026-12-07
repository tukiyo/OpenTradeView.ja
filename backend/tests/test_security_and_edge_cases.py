"""安全加固、金融计算一致性、并发竞态与边界漏洞回归测试。"""

from __future__ import annotations

import asyncio
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient

from app.config import settings
from app.core.indicators import rsi_wilder_last
from app.db import get_db, init_db
from app.main import create_app
from app.models import AlertConditionModel, BarModel, QuoteModel, SearchResultModel
from app.providers.base import MarketDataProvider
from app.services.alert_engine import evaluate_condition, send_feishu_notification
from app.services.backtester import _compile_strategy_class, run_python_backtest
from app.services.market_hub import MarketHubService, _compute_rsi14
from app.services.streamer import apply_tick_to_bar


class _DummyProvider(MarketDataProvider):
    async def fetch_bars(self, symbol: str, interval: str, period: str | None = None) -> list[BarModel]:
        return [
            BarModel(ts=1700000040 + i * 86400, open=100 + i, high=102 + i, low=99 + i, close=101 + i, volume=1000)
            for i in range(40)
        ]

    async def fetch_quote(self, symbol: str) -> QuoteModel:
        return QuoteModel(symbol=symbol, price=120.0, prev_close=118.0)

    async def search_symbols(self, query: str) -> list[SearchResultModel]:
        return []

    async def fetch_summary(self, symbol: str) -> dict[str, Any]:
        return {"symbol": symbol}


def test_python_sandbox_blocks_rce_chains_and_infinite_loop_timeout():
    for evil_code in (
        "class E1(Strategy):\n    x = pd.read_csv('/etc/hosts')\n    def init(self): pass\n    def next(self): pass",
        "class E2(Strategy):\n    x = pd.io.common.os.name\n    def init(self): pass\n    def next(self): pass",
        "class E3(Strategy):\n    g = (i for i in range(1))\n    x = g.gi_frame.f_globals\n    def init(self): pass\n    def next(self): pass",
        "import pandas as p\nclass E4(Strategy):\n    x = p.compat.os\n    def init(self): pass\n    def next(self): pass",
    ):
        try:
            _compile_strategy_class(evil_code)
            raise AssertionError("恶意策略应当被沙箱拒绝")
        except ValueError as exc:
            assert "禁止" in str(exc)

    bars = [
        BarModel(ts=1700000040 + i * 86400, open=100, high=101, low=99, close=100 + i * 0.1, volume=100)
        for i in range(30)
    ]
    loop_code = "class Hang(Strategy):\n    def init(self): pass\n    def next(self):\n        while True:\n            pass\n"
    try:
        run_python_backtest(bars, "AAPL", "1d", code=loop_code, timeout_sec=1.0)
        raise AssertionError("死循环策略应当超时被强制终止")
    except ValueError as exc:
        assert "タイムアウト" in str(exc)


def test_cors_does_not_reflect_arbitrary_origin_and_ssrf_blocked(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(settings, "openview_access_password", "")
    monkeypatch.setattr(settings, "openview_cors_origins", "*")
    app = create_app(db_path=str(tmp_path / "sec.db"), provider=_DummyProvider(), enable_background_tasks=False)

    with TestClient(app) as client:
        resp = client.get("/api/health", headers={"Origin": "https://evil.attacker.example"})
        assert resp.headers.get("access-control-allow-origin") != "https://evil.attacker.example"

        # 飞书内网 SSRF 拦截
        ok, detail = asyncio.run(send_feishu_notification("http://127.0.0.1:8088/api/health", "", {"msg_type": "text"}))
        assert ok is False
        assert "安全ではありません" in detail

        # 脚本导入内网 IP / 非法协议拦截
        r_ssrf = client.post("/api/scripts/import-url", json={"url": "http://169.254.169.254/latest/meta-data"})
        assert r_ssrf.status_code == 400


def test_paper_trading_overdraft_sltp_validation_and_no_double_close_flip(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(settings, "openview_access_password", "")
    app = create_app(db_path=str(tmp_path / "paper_sec.db"), provider=_DummyProvider(), enable_background_tasks=False)

    with TestClient(app) as client:
        # 1. 10万本金买200万必须拒绝
        r_over = client.post(
            "/api/paper/orders",
            json={"symbol": "AAPL", "side": "buy", "order_type": "market", "qty": 10000, "reference_price": 200.0},
        )
        assert r_over.status_code == 400

        # 2. 10万本金裸卖空200万必须拒绝
        r_short_over = client.post(
            "/api/paper/orders",
            json={"symbol": "AAPL", "side": "sell", "order_type": "market", "qty": 10000, "reference_price": 200.0},
        )
        assert r_short_over.status_code == 400

        # 3. 止损价方向错误必须拒绝
        r_bad_sl = client.post(
            "/api/paper/orders",
            json={"symbol": "AAPL", "side": "buy", "order_type": "market", "qty": 10, "reference_price": 100.0, "stop_loss": 105.0},
        )
        assert r_bad_sl.status_code == 400

        # 4. 正常买10股后连续平仓两次：第二次应返回 404，绝不能反手开空
        assert client.post(
            "/api/paper/orders",
            json={"symbol": "AAPL", "side": "buy", "order_type": "market", "qty": 10, "reference_price": 100.0},
        ).status_code == 200
        assert client.post("/api/paper/positions/AAPL/close", json={"reference_price": 105.0}).status_code == 200
        r_second_close = client.post("/api/paper/positions/AAPL/close", json={"reference_price": 105.0})
        assert r_second_close.status_code == 404
        assert client.get("/api/paper/account").json()["positions"] == []

        # 5. 限价单成交与止损价同帧不自杀
        client.post(
            "/api/paper/orders",
            json={"symbol": "NVDA", "side": "buy", "order_type": "limit", "qty": 5, "limit_price": 100.0, "stop_loss": 95.0},
        )
        ev = client.post("/api/paper/evaluate", json={"symbol": "NVDA", "price": 90.0}).json()
        assert len(ev["positions"]) == 1
        assert ev["positions"][0]["side"] == "long"


def test_timeframe_alignment_cross_day_and_market_hub_sql_isolation(tmp_path: Path):
    # 1. 日线跨日必须开新柱
    day1 = BarModel(ts=1733184000, open=100, high=102, low=99, close=101, volume=1000, session="regular", trade_date="2024-12-03")
    day4 = apply_tick_to_bar(day1, "AAPL", "1d", price=150.0, tick_ts=1733184000 + 86400 * 3, volume_delta=500)
    assert day4 is not None and day4.ts > day1.ts and day4.open == 150.0

    # 2. 美股 1h :30 网格对齐不再与 :00 冲突
    bar_1h_seed = BarModel(ts=1764772200, open=100, high=101, low=99, close=100.5, volume=1000, session="regular", trade_date="2025-12-03")
    assert bar_1h_seed.ts % 3600 == 1800
    same_1h = apply_tick_to_bar(bar_1h_seed, "AAPL", "1h", price=102.0, tick_ts=bar_1h_seed.ts + 1800, volume_delta=50)
    assert same_1h is not None and same_1h.ts == bar_1h_seed.ts

    # 3. market_hub 降级 SQL 严格只查 interval='1d'，不混入 1m 柱
    db_file = str(tmp_path / "hub_iso.db")
    init_db(db_file)
    with get_db(db_file, write=True) as conn:
        conn.execute(
            "INSERT INTO bars VALUES ('AAPL', '1d', 1700006400, 100, 101, 99, 100, 1000, 'regular', '2023-11-15', 1700006400)"
        )
        conn.execute(
            "INSERT INTO bars VALUES ('AAPL', '1d', 1700092800, 100, 106, 99, 105, 1000, 'regular', '2023-11-16', 1700092800)"
        )
        conn.execute(
            "INSERT INTO bars VALUES ('AAPL', '1m', 1700092860, 500, 500, 500, 500, 1000, 'regular', '2023-11-16', 1700092860)"
        )
    hub = MarketHubService(provider=_DummyProvider(), db_path=db_file)
    snap = hub._fallback_from_sqlite_bars("AAPL", {})
    assert snap is not None and snap.price == 105.0

    # 4. RSI 样本不足不返回假 50.0 触发告警，统一口径一致
    short_bars = [BarModel(ts=1700000040 + i * 60, open=100, high=100, low=100, close=100, volume=10) for i in range(14)]
    hit, _, _ = evaluate_condition(AlertConditionModel(kind="rsi_above", period=14, value=40.0), short_bars)
    assert hit is False

    closes = [100 + i * 0.5 if i % 3 else 100 - i * 0.4 for i in range(40)]
    assert abs((rsi_wilder_last(closes, 14) or 0.0) - (_compute_rsi14(closes) or 0.0)) < 0.01
