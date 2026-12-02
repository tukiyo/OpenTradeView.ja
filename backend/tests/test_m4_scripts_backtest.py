"""M4 策略脚本持久化与 Python Backtesting.py 回测引擎单测。"""

import math
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient

from app.config import settings
from app.main import create_app
from app.models import BarModel, QuoteModel, SearchResultModel
from app.providers.base import MarketDataProvider


class DummyM4Provider(MarketDataProvider):
    async def fetch_bars(self, symbol: str, interval: str, period: str | None = None) -> list[BarModel]:
        base = 1700000000
        bars: list[BarModel] = []
        for i in range(120):
            close = 100.0 + math.sin(i / 5.0) * 12.0 + i * 0.25
            bars.append(
                BarModel(
                    ts=base + i * 86400,
                    open=close - 0.6,
                    high=close + 1.5,
                    low=close - 1.5,
                    close=close,
                    volume=10000.0 + i * 50,
                    session="regular",
                    trade_date="2024-01-01",
                )
            )
        return bars

    async def fetch_quote(self, symbol: str) -> QuoteModel:
        return QuoteModel(symbol=symbol, price=130.0)

    async def search_symbols(self, query: str) -> list[SearchResultModel]:
        return []

    async def fetch_summary(self, symbol: str) -> dict[str, Any]:
        return {"symbol": symbol}


def test_scripts_crud_and_default_seed(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(settings, "openview_access_password", "")
    app = create_app(db_path=str(tmp_path / "m4_scripts.db"), provider=DummyM4Provider(), enable_background_tasks=False)

    with TestClient(app) as client:
        # 首次 GET 自动写入 6 个精选默认脚本
        r = client.get("/api/scripts")
        assert r.status_code == 200
        scripts = r.json()
        assert len(scripts) == 6
        assert any(s["engine"] == "pine" for s in scripts)
        assert any(s["engine"] == "python" for s in scripts)

        # 新建自定义脚本
        created = client.post(
            "/api/scripts",
            json={
                "name": "测试自定义均线",
                "engine": "pine",
                "code": '//@version=5\nindicator("Test")\nplot(close)',
                "params": {"len": 10},
            },
        )
        assert created.status_code == 200
        sid = created.json()["id"]

        # 更新脚本
        updated = client.put(f"/api/scripts/{sid}", json={"name": "测试自定义均线-v2"})
        assert updated.status_code == 200
        assert updated.json()["name"] == "测试自定义均线-v2"

        # 删除脚本
        deleted = client.delete(f"/api/scripts/{sid}")
        assert deleted.status_code == 200


def test_python_backtest_execution_and_sandbox_security(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(settings, "openview_access_password", "")
    app = create_app(db_path=str(tmp_path / "m4_bt.db"), provider=DummyM4Provider(), enable_background_tasks=False)

    with TestClient(app) as client:
        # 1. 执行模板脚本回测
        r = client.post(
            "/api/backtest/run",
            json={
                "symbol": "AAPL",
                "interval": "1d",
                "session_mode": "eth",
                "script_id": "tpl-py-sma-cross",
                "initial_cash": 100000,
                "commission": 0.001,
                "slippage_bps": 2.0,
            },
        )
        # 首次请求会自动 seed，但若直接传 script_id 未先 list，可先触发一次 list
        if r.status_code == 404:
            client.get("/api/scripts")
            r = client.post(
                "/api/backtest/run",
                json={
                    "symbol": "AAPL",
                    "interval": "1d",
                    "session_mode": "eth",
                    "script_id": "tpl-py-sma-cross",
                    "initial_cash": 100000,
                    "commission": 0.001,
                    "slippage_bps": 2.0,
                },
            )
        assert r.status_code == 200
        run_data = r.json()
        assert run_data["symbol"] == "AAPL"
        assert run_data["metrics"]["total_trades"] >= 1
        assert len(run_data["trades"]) >= 1
        assert len(run_data["equity_curve"]) >= 10

        # 2. 自定义代码直接回测
        custom_code = """
class CustomRsi(Strategy):
    def init(self):
        self.fast = self.I(EMA, self.data.Close, 5)
        self.slow = self.I(EMA, self.data.Close, 18)
    def next(self):
        if crossover(self.fast, self.slow) and not self.position:
            self.buy()
        elif crossover(self.slow, self.fast) and self.position:
            self.position.close()
"""
        r2 = client.post(
            "/api/backtest/run",
            json={
                "symbol": "NVDA",
                "interval": "1d",
                "code": custom_code,
                "initial_cash": 50000,
            },
        )
        assert r2.status_code == 200
        assert r2.json()["metrics"]["total_trades"] >= 1

        # 3. 历史记录列表与删除
        runs = client.get("/api/backtest/runs")
        assert runs.status_code == 200
        assert len(runs.json()) == 2
        del_r = client.delete(f"/api/backtest/runs/{runs.json()[0]['id']}")
        assert del_r.status_code == 200

        # 4. 恶意导入必须被沙箱拒绝
        bad = client.post(
            "/api/backtest/run",
            json={
                "symbol": "AAPL",
                "interval": "1d",
                "code": "import os\nclass Evil(Strategy):\n    def init(self): pass\n    def next(self): os.system('ls')",
            },
        )
        assert bad.status_code == 400
        assert "禁止" in bad.json()["detail"]
