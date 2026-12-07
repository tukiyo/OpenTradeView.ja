"""M2 17 种画线工具、批量清空与多图布局 CRUD 单测。"""

from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient

from app.config import settings
from app.main import create_app
from app.models import BarModel, QuoteModel, SearchResultModel
from app.providers.base import MarketDataProvider


class DummyM2Provider(MarketDataProvider):
    async def fetch_bars(self, symbol: str, interval: str, period: str | None = None) -> list[BarModel]:
        return []

    async def fetch_quote(self, symbol: str) -> QuoteModel:
        return QuoteModel(symbol=symbol, price=100.0)

    async def search_symbols(self, query: str) -> list[SearchResultModel]:
        return []

    async def fetch_summary(self, symbol: str) -> dict[str, Any]:
        return {"symbol": symbol}


ALL_M2_TOOLS = [
    "trend_line",
    "ray",
    "horizontal_line",
    "vertical_line",
    "parallel_channel",
    "fib_retracement",
    "fib_extension",
    "gann_box",
    "rectangle",
    "path",
    "text_note",
    "long_position",
    "short_position",
    "frvp",
    "anchored_vwap",
    "elliott_wave",
    "harmonic_xabcd",
]


def test_m2_all_drawing_tools_and_bulk_clear(tmp_path: Path, monkeypatch):
    db_file = str(tmp_path / "m2_drawings.db")
    monkeypatch.setattr(settings, "openview_access_password", "")
    app = create_app(db_path=db_file, provider=DummyM2Provider(), enable_background_tasks=False)

    with TestClient(app) as client:
        created_ids: list[str] = []
        for idx, tool in enumerate(ALL_M2_TOOLS):
            resp = client.post(
                "/api/drawings",
                json={
                    "symbol": "NVDA",
                    "layout_id": "default",
                    "tool_type": tool,
                    "points": [
                        {"time": 1700000000 + idx * 300, "price": 120.0 + idx},
                        {"time": 1700000600 + idx * 300, "price": 130.0 + idx},
                    ],
                    "style": {"color": "#f59e0b", "lineWidth": 2, "lineStyle": "dashed", "text": f"标注-{tool}"},
                },
            )
            assert resp.status_code == 200, f"tool {tool} failed: {resp.text}"
            created_ids.append(resp.json()["id"])

        listed = client.get("/api/drawings?symbol=NVDA&layout_id=default").json()
        assert len(listed) == len(ALL_M2_TOOLS)

        # 测试修改 style / locked / visible
        first_id = created_ids[0]
        upd = client.put(
            f"/api/drawings/{first_id}",
            json={"locked": True, "visible": False, "style": {"color": "#ef5350", "text": "已锁定"}},
        )
        assert upd.status_code == 200
        body = upd.json()
        assert body["locked"] is True
        assert body["visible"] is False
        assert body["style"]["text"] == "已锁定"

        # 测试批量清空
        clr = client.delete("/api/drawings?symbol=NVDA&layout_id=default")
        assert clr.status_code == 200
        assert clr.json()["deleted_count"] == len(ALL_M2_TOOLS)
        assert client.get("/api/drawings?symbol=NVDA&layout_id=default").json() == []


def test_horizontal_lines_persist_per_symbol_across_layouts(tmp_path: Path, monkeypatch):
    db_file = str(tmp_path / "m2_hlines.db")
    monkeypatch.setattr(settings, "openview_access_password", "")
    app = create_app(db_path=db_file, provider=DummyM2Provider(), enable_background_tasks=False)

    with TestClient(app) as client:
        r1 = client.post(
            "/api/drawings",
            json={
                "symbol": "GC=F",
                "layout_id": "default",
                "tool_type": "horizontal_line",
                "points": [{"time": 1700000000, "price": 3780.5}],
                "style": {"color": "#f59e0b", "lineWidth": 2},
            },
        )
        assert r1.status_code == 200

        r2 = client.post(
            "/api/drawings",
            json={
                "symbol": "GC=F",
                "layout_id": "custom-layout",
                "tool_type": "horizontal_line",
                "points": [{"time": 1700000300, "price": 3750.0}],
                "style": {"color": "#2962ff", "lineWidth": 1},
            },
        )
        assert r2.status_code == 200

        r3 = client.post(
            "/api/drawings",
            json={
                "symbol": "USDJPY=X",
                "layout_id": "default",
                "tool_type": "horizontal_line",
                "points": [{"time": 1700000600, "price": 160.5}],
                "style": {"color": "#26a69a", "lineWidth": 2},
            },
        )
        assert r3.status_code == 200

        # layout_id 未指定なら銘柄単位で全レイアウトの水平線を取得でき、他銘柄とは厳密分離される
        gold_lines = client.get("/api/drawings?symbol=GC%3DF").json()
        assert len(gold_lines) == 2
        assert [d["points"][0]["price"] for d in gold_lines] == [3780.5, 3750.0]

        usdjpy_lines = client.get("/api/drawings?symbol=USDJPY%3DX").json()
        assert len(usdjpy_lines) == 1
        assert usdjpy_lines[0]["points"][0]["price"] == 160.5


def test_m2_layouts_crud(tmp_path: Path, monkeypatch):
    db_file = str(tmp_path / "m2_layouts.db")
    monkeypatch.setattr(settings, "openview_access_password", "")
    app = create_app(db_path=db_file, provider=DummyM2Provider(), enable_background_tasks=False)

    with TestClient(app) as client:
        assert client.get("/api/layouts").json() == []
        assert client.get("/api/layouts/missing").status_code == 404

        config = {
            "splitMode": "4",
            "syncOptions": {"symbol": False, "interval": True, "crosshair": True, "timeRange": True},
            "activePaneId": "pane-1",
            "panes": [
                {"id": "pane-1", "symbol": "AAPL", "interval": "5m", "sessionMode": "eth", "chartStyle": "candles"},
                {"id": "pane-2", "symbol": "NVDA", "interval": "5m", "sessionMode": "eth", "chartStyle": "candles"},
            ],
        }
        put_default = client.put("/api/layouts/default", json={"name": "默认工作区", "config": config})
        assert put_default.status_code == 200
        assert put_default.json()["id"] == "default"
        assert put_default.json()["config"]["splitMode"] == "4"

        put_custom = client.put("/api/layouts/swing-grid", json={"name": "波段四图", "config": config})
        assert put_custom.status_code == 200

        all_layouts = client.get("/api/layouts").json()
        assert len(all_layouts) == 2

        got = client.get("/api/layouts/swing-grid")
        assert got.status_code == 200
        assert got.json()["name"] == "波段四图"

        # default 不可删除
        assert client.delete("/api/layouts/default").status_code == 400
        # 自定义布局可删除
        assert client.delete("/api/layouts/swing-grid").status_code == 200
        assert client.get("/api/layouts/swing-grid").status_code == 404
