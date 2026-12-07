"""M9 右侧工具栏后端测试：多分组自选色标、交易笔记、市场筛选器、日历、聚合新闻与大盘云图 Treemap。"""

import time
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient

from app.config import settings
from app.main import create_app
from app.models import (
    AnalystRatingsModel,
    BarModel,
    FundamentalsResponse,
    MarketEventModel,
    NewsItemModel,
    QuoteModel,
    SearchResultModel,
)
from app.providers.base import MarketDataProvider


class DummyM9Provider(MarketDataProvider):
    async def fetch_bars(self, symbol: str, interval: str, period: str | None = None) -> list[BarModel]:
        return []

    async def fetch_quote(self, symbol: str) -> QuoteModel:
        sym = symbol.upper()
        base = 200.0 if sym in {"NVDA", "AAPL", "MSFT"} else 95.0
        pct = 3.25 if sym in {"NVDA", "MSFT"} else (-1.8 if sym == "TSLA" else 0.75)
        return QuoteModel(symbol=sym, name=sym, price=base, prev_close=base / (1 + pct / 100.0), change_percent=pct)

    async def search_symbols(self, query: str) -> list[SearchResultModel]:
        return []

    async def fetch_summary(self, symbol: str) -> dict[str, Any]:
        return {"symbol": symbol}

    async def fetch_events(self, symbol: str) -> list[MarketEventModel]:
        now = int(time.time())
        return [
            MarketEventModel(
                ts=now + 86400,
                date="2026-12-04",
                event_type="E",
                title=f"{symbol} 财报发布",
                detail="预期 EPS: 2.10",
                value=2.10,
            ),
            MarketEventModel(
                ts=now + 2 * 86400,
                date="2026-12-05",
                event_type="D",
                title=f"{symbol} 现金分红",
                detail="每股 $0.25",
                value=0.25,
            ),
        ]

    async def fetch_fundamentals(self, symbol: str, period_type: str = "annual") -> FundamentalsResponse:
        now = int(time.time())
        return FundamentalsResponse(
            symbol=symbol,
            period_type="annual",
            income=[],
            balance=[],
            cashflow=[],
            ratings=AnalystRatingsModel(),
            news=[
                NewsItemModel(
                    title=f"{symbol} 季度业绩表现超预期",
                    publisher="Reuters",
                    link=f"https://example.com/{symbol.lower()}",
                    published_at=now - 120,
                    summary="摘要内容",
                )
            ],
        )


def test_watchlist_groups_and_flags(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(settings, "openview_access_password", "")
    app = create_app(db_path=str(tmp_path / "m9_wl.db"), provider=DummyM9Provider(), enable_background_tasks=False)

    with TestClient(app) as client:
        groups = client.get("/api/watchlist/groups").json()
        assert any(g["id"] == "default" for g in groups)

        # 不能删除默认分组
        assert client.delete("/api/watchlist/groups/default").status_code == 400

        # 创建自定义分组并重命名
        g_res = client.post("/api/watchlist/groups", json={"name": "AI 核心"})
        assert g_res.status_code == 200
        gid = g_res.json()["id"]
        assert client.put(f"/api/watchlist/groups/{gid}", json={"name": "AI 龙头"}).json()["name"] == "AI 龙头"

        # ウォッチリストのグループと4色フラグを設定
        p1 = client.patch("/api/watchlist/GC=F", json={"group_id": gid, "flag_color": "red"})
        assert p1.status_code == 200
        assert p1.json()["group_id"] == gid
        assert p1.json()["flag_color"] == "red"

        filtered = client.get(f"/api/watchlist?group_id={gid}&flag_color=red").json()
        assert [i["symbol"] for i in filtered] == ["GC=F"]

        # フラグを解除
        p2 = client.patch("/api/watchlist/GC=F", json={"flag_color": None})
        assert p2.status_code == 200
        assert p2.json()["flag_color"] is None

        # グループ削除後に銘柄が default へ戻る
        assert client.delete(f"/api/watchlist/groups/{gid}").status_code == 200
        wl = {i["symbol"]: i for i in client.get("/api/watchlist").json()}
        assert wl["GC=F"]["group_id"] == "default"


def test_notes_and_market_hub_heatmap(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(settings, "openview_access_password", "")
    app = create_app(db_path=str(tmp_path / "m9_hub.db"), provider=DummyM9Provider(), enable_background_tasks=False)

    with TestClient(app) as client:
        # 1. 复盘交易笔记 CRUD 与搜索
        n1 = client.post("/api/notes", json={"symbol": "aapl", "title": "突破前高计划", "content": "放量回踩入场"})
        assert n1.status_code == 200
        nid = n1.json()["id"]
        assert n1.json()["symbol"] == "AAPL"
        assert len(client.get("/api/notes?symbol=AAPL&q=前高").json()) == 1
        assert client.put(f"/api/notes/{nid}", json={"title": "突破前高计划(已复盘)"}).json()["title"].endswith("(已复盘)")
        assert client.delete(f"/api/notes/{nid}").status_code == 200
        assert client.get("/api/notes?symbol=AAPL").json() == []

        # 2. 自定义大盘云图预设 CRUD + Treemap 拉取
        hm_create = client.post("/api/heatmaps", json={"name": "我的半导体云图", "symbols": ["NVDA", "AVGO", "AMD"]})
        assert hm_create.status_code == 200
        pid = hm_create.json()["id"]
        assert len(client.get("/api/heatmaps").json()) == 1

        hm_custom = client.get(f"/api/market/heatmap?preset={pid}")
        assert hm_custom.status_code == 200
        hm_data = hm_custom.json()
        assert hm_data["preset_name"] == "我的半导体云图"
        assert hm_data["total_items"] == 3
        assert hm_data["sectors"][0]["name"] == "半導体"

        hm_jp = client.get("/api/market/heatmap?preset=jp_core")
        assert hm_jp.status_code == 200
        assert hm_jp.json()["total_items"] >= 20
        assert len(hm_jp.json()["sectors"]) >= 5

        scr_jp = client.get("/api/market/screener?pool=jp_core&sort=change_percent&order=desc")
        assert scr_jp.status_code == 200
        assert any(it["symbol"] == "7203.T" for it in scr_jp.json()["items"])

        hm_sp = client.get("/api/market/heatmap?preset=sp_core")
        assert hm_sp.status_code == 200
        assert hm_sp.json()["total_items"] >= 50
        assert len(hm_sp.json()["sectors"]) >= 5

        assert client.put(f"/api/heatmaps/{pid}", json={"symbols": ["NVDA", "MSFT"]}).status_code == 200
        assert client.get(f"/api/market/heatmap?preset={pid}").json()["total_items"] == 2
        assert client.delete(f"/api/heatmaps/{pid}").status_code == 200

        # 3. 筛选器、日历、聚合新闻
        scr = client.get("/api/market/screener?pool=watchlist&sort=change_percent&order=desc")
        assert scr.status_code == 200
        assert len(scr.json()["items"]) >= 5

        cal = client.get("/api/market/calendar?scope=watchlist")
        assert cal.status_code == 200
        assert len(cal.json()["days"]) >= 1

        news = client.get("/api/market/news?scope=watchlist")
        assert news.status_code == 200
        assert len(news.json()["items"]) >= 1
