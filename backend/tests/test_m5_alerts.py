"""M5 24/7 告警条件评估、画线插值穿越、飞书签名与 REST/WS 推送单测。"""

import base64
import hashlib
import hmac
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient

from app.config import settings
from app.main import create_app
from app.models import AlertConditionModel, BarModel, QuoteModel, SearchResultModel
from app.providers.base import MarketDataProvider
from app.services.alert_engine import (
    build_discord_payload,
    build_feishu_card,
    build_feishu_sign,
    build_slack_payload,
    compute_drawing_price_at,
    evaluate_condition,
    send_discord_notification,
    send_slack_notification,
)


def _bars(closes: list[float], step: int = 3600) -> list[BarModel]:
    base = 1700000000
    return [
        BarModel(
            ts=base + i * step,
            open=c - 0.5,
            high=c + 1.0,
            low=c - 1.0,
            close=c,
            volume=1000.0,
            session="regular",
            trade_date="2024-01-01",
        )
        for i, c in enumerate(closes)
    ]


class DummyM5Provider(MarketDataProvider):
    def __init__(self, bars: list[BarModel]) -> None:
        self._bars = bars

    async def fetch_bars(self, symbol: str, interval: str, period: str | None = None) -> list[BarModel]:
        return self._bars

    async def fetch_quote(self, symbol: str) -> QuoteModel:
        return QuoteModel(symbol=symbol, price=self._bars[-1].close if self._bars else 100.0)

    async def search_symbols(self, query: str) -> list[SearchResultModel]:
        return []

    async def fetch_summary(self, symbol: str) -> dict[str, Any]:
        return {"symbol": symbol}


def test_feishu_hmac_sha256_signature():
    ts = 1700000123
    secret = "my_secret_key"
    expected = base64.b64encode(
        hmac.new(f"{ts}\n{secret}".encode("utf-8"), digestmod=hashlib.sha256).digest()
    ).decode("utf-8")
    assert build_feishu_sign(ts, secret) == expected

    card = build_feishu_card("AAPL", "5m", 215.5, "テストアラート", "レジスタンス突破", ts)
    assert card["msg_type"] == "interactive"
    assert "AAPL" in card["card"]["elements"][0]["fields"][0]["text"]["content"]

    slack = build_slack_payload("7203.T", "5m", 2850.0, "テスト Slack", "上抜け", ts)
    assert "7203.T" in slack["text"]
    assert slack["blocks"][0]["type"] == "header"

    discord = build_discord_payload("7203.T", "5m", 2850.0, "テスト Discord", "上抜け", ts)
    assert discord["embeds"][0]["title"] == "テスト Discord"
    assert any("7203.T" in f["value"] for f in discord["embeds"][0]["fields"])


async def test_slack_and_discord_ssrf_and_dispatch(tmp_path: Path, monkeypatch):
    ok_s, err_s = await send_slack_notification("http://127.0.0.1:8088/hook", {"text": "x"})
    assert ok_s is False and "安全ではありません" in err_s
    ok_d, err_d = await send_discord_notification("http://127.0.0.1:8088/hook", {"embeds": []})
    assert ok_d is False and "安全ではありません" in err_d

    import app.routers.alerts as alerts_router
    sent_slack: list[tuple[str, dict[str, Any]]] = []
    sent_discord: list[tuple[str, dict[str, Any]]] = []

    async def _fake_slack(url: str, payload: dict[str, Any]):
        sent_slack.append((url, payload))
        return True, "Slack 通知の送信に成功しました"

    async def _fake_discord(url: str, payload: dict[str, Any]):
        sent_discord.append((url, payload))
        return True, "Discord 通知の送信に成功しました"

    monkeypatch.setattr(settings, "openview_access_password", "")
    monkeypatch.setattr(alerts_router, "send_slack_notification", _fake_slack)
    monkeypatch.setattr(alerts_router, "send_discord_notification", _fake_discord)

    app = create_app(db_path=str(tmp_path / "m5_sd.db"), provider=DummyM5Provider(_bars([100.0, 105.0])), enable_background_tasks=False)
    with TestClient(app) as client:
        rs = client.post("/api/alerts/test-slack", json={"webhook_url": "https://hooks.slack.com/services/T/B/X", "message": "hello slack"})
        assert rs.status_code == 200 and rs.json()["ok"] is True
        rd = client.post("/api/alerts/test-discord", json={"webhook_url": "https://discord.com/api/webhooks/1/abc", "message": "hello discord"})
        assert rd.status_code == 200 and rd.json()["ok"] is True
    assert len(sent_slack) == 1 and len(sent_discord) == 1


def test_drawing_interpolation_and_indicator_conditions():
    # 1. 趋势线线性插值穿越测试
    bars = _bars([98.0, 99.0, 102.0, 104.0, 103.5, 112.0])
    # 趋势线从 bar0(100) 到 bar5(110)，在 bar4 处边界=108 (未突破), bar5 处边界=110 (收盘112向上突破)
    drawing = {
        "tool_type": "trend_line",
        "points": [
            {"time": bars[0].ts, "price": 100.0},
            {"time": bars[5].ts, "price": 110.0},
        ],
    }
    assert compute_drawing_price_at("trend_line", drawing["points"], bars[4].ts) == 108.0
    hit, msg, _ = evaluate_condition(AlertConditionModel(kind="drawing_cross_up", drawing_id="d1"), bars, drawing)
    assert hit is True
    assert "描画ライン境界" in msg

    # 2. 価格上抜け & MA ゴールデンクロステスト
    up_bars = _bars([100, 100, 100, 100, 98, 96, 95, 96, 106])
    hit_up, _, _ = evaluate_condition(AlertConditionModel(kind="price_cross_up", value=105.0), up_bars)
    assert hit_up is True

    ma_hit, ma_msg, _ = evaluate_condition(AlertConditionModel(kind="ma_cross_up", fast=2, slow=5), up_bars)
    assert ma_hit is True
    assert "移動平均ゴールデンクロス" in ma_msg

    # 3. RSI 超买测试
    rsi_bars = _bars([100 + i * 2.0 for i in range(25)])
    rsi_hit, rsi_msg, _ = evaluate_condition(AlertConditionModel(kind="rsi_above", period=14, value=70.0), rsi_bars)
    assert rsi_hit is True
    assert "RSI" in rsi_msg


async def test_alert_crud_evaluate_once_and_ws_broadcast(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(settings, "openview_access_password", "")
    bars = _bars([100.0, 101.0, 106.0])
    app = create_app(db_path=str(tmp_path / "m5.db"), provider=DummyM5Provider(bars), enable_background_tasks=False)

    broadcasted: list[dict[str, Any]] = []

    async def fake_broadcast_all(payload: dict[str, Any]) -> None:
        broadcasted.append(payload)

    monkeypatch.setattr(app.state.streamer, "broadcast_all", fake_broadcast_all)

    with TestClient(app) as client:
        # 创建水平线画线供画线告警绑定
        d_resp = client.post(
            "/api/drawings",
            json={
                "symbol": "AAPL",
                "layout_id": "default",
                "tool_type": "horizontal_line",
                "points": [{"time": bars[0].ts, "price": 103.0}],
            },
        )
        assert d_resp.status_code == 200
        drawing_id = d_resp.json()["id"]

        # 创建一次触发画线突破告警（开启 popup + sound，关闭 feishu）
        a_resp = client.post(
            "/api/alerts",
            json={
                "symbol": "AAPL",
                "interval": "1h",
                "condition": {
                    "kind": "drawing_cross_up",
                    "drawing_id": drawing_id,
                    "once": True,
                    "cooldown_sec": 60,
                    "note": "颈线突破",
                },
                "channels": {"popup": True, "sound": True, "feishu": False},
            },
        )
        assert a_resp.status_code == 200
        aid = a_resp.json()["id"]

        # 执行引擎全量扫描：应当触发一次，广播 WS，且由于 once=True 状态自动置为 triggered
        logs = await app.state.alert_engine.evaluate_all_once()
        assert len(logs) == 1
        assert "颈线突破" in logs[0].message
        assert len(broadcasted) == 1
        assert broadcasted[0]["type"] == "alert"
        assert broadcasted[0]["data"]["symbol"] == "AAPL"

        # 再次扫描：不再重复触发
        logs2 = await app.state.alert_engine.evaluate_all_once()
        assert len(logs2) == 0

        # 校验告警列表状态与日志接口
        all_alerts = client.get("/api/alerts").json()
        assert all_alerts[0]["status"] == "triggered"

        all_logs = client.get("/api/alerts/logs").json()
        assert len(all_logs) == 1

        # 重新激活并通过手动评估接口测试
        upd = client.put(f"/api/alerts/{aid}", json={"status": "active"})
        assert upd.status_code == 200
        assert upd.json()["status"] == "active"

        ev_res = client.post(f"/api/alerts/{aid}/evaluate")
        assert ev_res.status_code == 200
        assert ev_res.json()["triggered"] is True

        # 删除告警
        del_res = client.delete(f"/api/alerts/{aid}")
        assert del_res.status_code == 200
