"""24/7 バックグラウンドアラート監視エンジン（インメモリストリーム優先 + 純 NumPy 指標 + 原子ステータス遷移 + SSRF 検証 + Slack/Discord/Lark/Telegram 通知）。"""

from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import json
import logging
import time
import uuid
from datetime import datetime, timezone
from typing import Any
from zoneinfo import ZoneInfo

from app.config import settings
from app.core.http_safe import get_http_client, validate_safe_url
from app.core.indicators import macd_last2, rsi_wilder_last, sma_last2
from app.core.periodic import PeriodicTask
from app.core.repo import loads_json
from app.db import get_db
from app.models import AlertChannelsModel, AlertConditionModel, AlertLogModel, AlertModel, BarModel
from app.services.bar_store import BarStoreService
from app.services.streamer import QuoteStreamer

logger = logging.getLogger("openview.alerts")
JST_TZ = ZoneInfo("Asia/Tokyo")

_DISCORD_COLOR_MAP = {
    "red": 0xEF5350,
    "green": 0x26A69A,
    "orange": 0xF59E0B,
    "blue": 0x2962FF,
}


def _fmt_jst_time(ts: int) -> str:
    return datetime.fromtimestamp(ts, tz=timezone.utc).astimezone(JST_TZ).strftime("%Y-%m-%d %H:%M:%S JST")


def build_feishu_sign(timestamp: int, secret: str) -> str:
    return base64.b64encode(hmac.new(f"{timestamp}\n{secret}".encode("utf-8"), digestmod=hashlib.sha256).digest()).decode("utf-8")


def build_feishu_card(symbol: str, interval: str, price: float | None, title: str, message: str, triggered_at: int) -> dict[str, Any]:
    ts_str = _fmt_jst_time(triggered_at)
    price_str = f"{price:.4f}".rstrip("0").rstrip(".") if price is not None else "--"
    fields = [
        {"is_short": True, "text": {"tag": "lark_md", "content": f"**{k}**：{v}"}}
        for k, v in (("銘柄", symbol), ("時間足", interval), ("トリガー価格", price_str), ("トリガー時刻", ts_str))
    ]
    return {
        "msg_type": "interactive",
        "card": {
            "header": {"title": {"tag": "plain_text", "content": title}, "template": "red"},
            "elements": [
                {"tag": "div", "fields": fields},
                {"tag": "div", "text": {"tag": "lark_md", "content": f"**アラート詳細**：{message}"}},
            ],
        },
    }


def build_slack_payload(symbol: str, interval: str, price: float | None, title: str, message: str, triggered_at: int) -> dict[str, Any]:
    """Slack Incoming Webhook 用の Block Kit ペイロードを生成する。"""
    ts_str = _fmt_jst_time(triggered_at)
    price_str = f"{price:.4f}".rstrip("0").rstrip(".") if price is not None else "--"
    fallback = f"[{title}] {symbol} ({interval}) 価格: {price_str} | {message} ({ts_str})"
    return {
        "text": fallback,
        "blocks": [
            {"type": "header", "text": {"type": "plain_text", "text": title[:150], "emoji": True}},
            {
                "type": "section",
                "fields": [
                    {"type": "mrkdwn", "text": f"*銘柄*\n`{symbol}`"},
                    {"type": "mrkdwn", "text": f"*時間足*\n{interval}"},
                    {"type": "mrkdwn", "text": f"*トリガー価格*\n{price_str}"},
                    {"type": "mrkdwn", "text": f"*トリガー時刻*\n{ts_str}"},
                ],
            },
            {"type": "section", "text": {"type": "mrkdwn", "text": f"*アラート詳細*\n{message}"}},
        ],
    }


def build_discord_payload(
    symbol: str,
    interval: str,
    price: float | None,
    title: str,
    message: str,
    triggered_at: int,
    *,
    template: str = "red",
) -> dict[str, Any]:
    """Discord Webhook 用の Embed ペイロードを生成する。"""
    ts_str = _fmt_jst_time(triggered_at)
    price_str = f"{price:.4f}".rstrip("0").rstrip(".") if price is not None else "--"
    return {
        "embeds": [
            {
                "title": title[:256],
                "description": message[:4000],
                "color": _DISCORD_COLOR_MAP.get(template, 0xEF5350),
                "fields": [
                    {"name": "銘柄", "value": f"`{symbol}`", "inline": True},
                    {"name": "時間足", "value": interval, "inline": True},
                    {"name": "トリガー価格", "value": price_str, "inline": True},
                    {"name": "トリガー時刻", "value": ts_str, "inline": False},
                ],
                "footer": {"text": "OpenTradeView アラートエンジン"},
            }
        ]
    }


async def send_feishu_notification(webhook_url: str, secret: str, card_payload: dict[str, Any]) -> tuple[bool, str]:
    if not (url := (webhook_url or "").strip()):
        return False, "FEISHU_WEBHOOK_URL が未設定です"
    try:
        safe_url = validate_safe_url(url, require_https=True)
    except Exception as exc:
        return False, f"Webhook URL が安全ではありません: {getattr(exc, 'detail', str(exc))}"
    payload = dict(card_payload)
    if (clean_secret := (secret or "").strip()):
        ts = int(time.time())
        payload.update({"timestamp": str(ts), "sign": build_feishu_sign(ts, clean_secret)})
    try:
        resp = await get_http_client().post(safe_url, json=payload, timeout=8.0)
        if resp.status_code >= 400:
            return False, f"Lark/Feishu API が HTTP {resp.status_code} を返しました"
        try:
            body = resp.json()
            if (code := body.get("code", body.get("StatusCode", 0))) not in (0, None):
                return False, f"Lark/Feishu エラーコード {code}: {str(body.get('msg', ''))[:80]}"
        except Exception:
            pass
        return True, "送信に成功しました"
    except Exception as exc:
        return False, f"リクエストエラー: {exc}"


async def send_slack_notification(webhook_url: str, payload: dict[str, Any]) -> tuple[bool, str]:
    """Slack Incoming Webhook へ通知を送信する（SSRF 対策付き）。"""
    if not (url := (webhook_url or "").strip()):
        return False, "SLACK_WEBHOOK_URL が未設定です"
    try:
        safe_url = validate_safe_url(url, require_https=True)
    except Exception as exc:
        return False, f"Slack Webhook URL が安全ではありません: {getattr(exc, 'detail', str(exc))}"
    try:
        resp = await get_http_client().post(safe_url, json=payload, timeout=8.0)
        if resp.status_code >= 400:
            err_txt = (resp.text or "").strip()[:120]
            return False, f"Slack API が HTTP {resp.status_code} を返しました{f': {err_txt}' if err_txt else ''}"
        return True, "Slack 通知の送信に成功しました"
    except Exception as exc:
        return False, f"Slack リクエストエラー: {exc}"


async def send_discord_notification(webhook_url: str, payload: dict[str, Any]) -> tuple[bool, str]:
    """Discord Webhook へ Embed 通知を送信する（SSRF 対策付き）。"""
    if not (url := (webhook_url or "").strip()):
        return False, "DISCORD_WEBHOOK_URL が未設定です"
    try:
        safe_url = validate_safe_url(url, require_https=True)
    except Exception as exc:
        return False, f"Discord Webhook URL が安全ではありません: {getattr(exc, 'detail', str(exc))}"
    try:
        resp = await get_http_client().post(safe_url, json=payload, timeout=8.0)
        if resp.status_code >= 400:
            err_txt = (resp.text or "").strip()[:120]
            return False, f"Discord API が HTTP {resp.status_code} を返しました{f': {err_txt}' if err_txt else ''}"
        return True, "Discord 通知の送信に成功しました"
    except Exception as exc:
        return False, f"Discord リクエストエラー: {exc}"


def clean_telegram_bot_token(bot_token: str) -> str:
    """Telegram Bot Token を正規化・検証し、先頭の誤った bot 接頭辞を除去して URL インジェクションを防ぐ。"""
    token = (bot_token or "").strip()
    if token.lower().startswith("bot") and ":" in token[3:]:
        token = token[3:]
    if not token:
        return ""
    if any(ch.isspace() or ch in "/?#@" for ch in token):
        raise ValueError("Telegram Bot Token の形式が不正です（空白・スラッシュ・URL特殊文字は使用できません）")
    return token


async def send_telegram_notification(
    bot_token: str,
    chat_id: str,
    text_html: str,
    *,
    api_base: str = "https://api.telegram.org",
    disable_web_page_preview: bool = True,
) -> tuple[bool, str]:
    """Telegram Bot API sendMessage へ HTML 形式で通知を送信し、例外時に Token を必ずマスクする。"""
    try:
        clean_token = clean_telegram_bot_token(bot_token)
    except ValueError as exc:
        return False, str(exc)
    if not clean_token:
        return False, "Telegram Bot Token が未設定です"
    clean_chat_id = (chat_id or "").strip()
    if not clean_chat_id:
        return False, "Telegram Chat ID が未設定です"

    base = (api_base or "").strip().rstrip("/") or "https://api.telegram.org"
    try:
        safe_base = validate_safe_url(base, require_https=True).rstrip("/")
    except Exception as exc:
        return False, f"Telegram API URL が安全ではありません: {getattr(exc, 'detail', str(exc))}"

    endpoint = f"{safe_base}/bot{clean_token}/sendMessage"
    payload = {
        "chat_id": clean_chat_id,
        "text": text_html,
        "parse_mode": "HTML",
        "disable_web_page_preview": disable_web_page_preview,
    }
    try:
        resp = await get_http_client().post(endpoint, json=payload, timeout=8.0)
        try:
            body = resp.json()
        except Exception:
            body = {}
        if resp.status_code >= 400 or body.get("ok") is not True:
            desc = str(body.get("description") or "").replace(clean_token, "***")
            if desc:
                return False, f"Telegram API エラー: {desc[:120]}"
            return False, f"Telegram API が HTTP {resp.status_code} を返しました"
        return True, "Telegram テスト通知の送信に成功しました"
    except Exception as exc:
        masked_err = str(exc).replace(clean_token, "***")
        return False, f"Telegram リクエストエラー: {masked_err}"


def compute_drawing_price_at(tool_type: str, points: list[dict[str, Any]], ts: int) -> float | None:
    if not points:
        return None
    if tool_type == "horizontal_line" or len(points) == 1:
        try:
            return float(points[0]["price"])
        except (KeyError, TypeError, ValueError):
            return None
    try:
        t1, p1, t2, p2 = float(points[0]["time"]), float(points[0]["price"]), float(points[1]["time"]), float(points[1]["price"])
    except (KeyError, TypeError, ValueError):
        return None
    if tool_type not in ("ray", "extended_line") and (ts < min(t1, t2) or ts > max(t1, t2)):
        return None
    return p2 if abs(t2 - t1) < 1e-9 else p1 + (p2 - p1) * ((ts - t1) / (t2 - t1))


def evaluate_condition(cond: AlertConditionModel, bars: list[BarModel], drawing_row: dict[str, Any] | None = None) -> tuple[bool, str, float | None]:
    """単一アラート条件を評価する（純 NumPy / スカラー計算、Pandas 生成ゼロ）。"""
    if not bars:
        return False, "", None
    cur, prev, kind = bars[-1], (bars[-2] if len(bars) >= 2 else None), cond.kind
    cur_p = float(cur.close)

    if kind == "price_above":
        return (True, f"現在値 {cur_p:.2f} が閾値 {cond.value:.2f} 以上に到達", cur_p) if cur_p >= cond.value else (False, "", cur_p)
    if kind == "price_below":
        return (True, f"現在値 {cur_p:.2f} が閾値 {cond.value:.2f} 以下に到達", cur_p) if cur_p <= cond.value else (False, "", cur_p)
    if kind == "price_cross_up":
        return (True, f"価格が {cond.value:.2f} を上抜け（前足終値 {prev.close:.2f} → 現在値 {cur_p:.2f}）", cur_p) if (prev and float(prev.close) < cond.value <= cur_p) else (False, "", cur_p)
    if kind == "price_cross_down":
        return (True, f"価格が {cond.value:.2f} を下抜け（前足終値 {prev.close:.2f} → 現在値 {cur_p:.2f}）", cur_p) if (prev and float(prev.close) > cond.value >= cur_p) else (False, "", cur_p)
    if kind in ("pct_change_above", "pct_change_below"):
        if not prev or float(prev.close) <= 0:
            return False, "", cur_p
        pct = ((cur_p - float(prev.close)) / float(prev.close)) * 100.0
        if kind == "pct_change_above" and pct >= cond.value:
            return True, f"1足の上昇率 +{pct:.2f}% が閾値 +{cond.value:.2f}% に到達", cur_p
        if kind == "pct_change_below" and pct <= -abs(cond.value):
            return True, f"1足の下落率 {pct:.2f}% が閾値 -{abs(cond.value):.2f}% に到達", cur_p
        return False, "", cur_p
    if kind in ("drawing_cross_up", "drawing_cross_down"):
        if not prev or not drawing_row:
            return False, "", cur_p
        pts, tt = drawing_row.get("points") or [], drawing_row.get("tool_type", "trend_line")
        prev_l, cur_l = compute_drawing_price_at(tt, pts, prev.ts), compute_drawing_price_at(tt, pts, cur.ts)
        if prev_l is None or cur_l is None:
            return False, "", cur_p
        if kind == "drawing_cross_up" and float(prev.close) < prev_l and cur_p >= cur_l:
            return True, f"描画ライン境界 {cur_l:.2f} を上抜けブレイク（現在値 {cur_p:.2f}）", cur_p
        if kind == "drawing_cross_down" and float(prev.close) > prev_l and cur_p <= cur_l:
            return True, f"描画ライン境界 {cur_l:.2f} を下抜けブレイク（現在値 {cur_p:.2f}）", cur_p
        return False, "", cur_p

    closes = [float(b.close) for b in bars]
    if kind in ("rsi_above", "rsi_below"):
        if (cur_rsi := rsi_wilder_last(closes, cond.period)) is not None:
            if kind == "rsi_above" and cur_rsi >= cond.value:
                return True, f"RSI({cond.period})={cur_rsi:.1f} が閾値 {cond.value:.1f} を上回りました", cur_p
            if kind == "rsi_below" and cur_rsi <= cond.value:
                return True, f"RSI({cond.period})={cur_rsi:.1f} が閾値 {cond.value:.1f} を下回りました", cur_p
        return False, "", cur_p
    if kind in ("ma_cross_up", "ma_cross_down"):
        fn = max(2, cond.fast)
        sn = max(fn + 1, cond.slow)
        if len(closes) >= sn + 2 and (fp := sma_last2(closes, fn)) and (sp := sma_last2(closes, sn)):
            if kind == "ma_cross_up" and fp[0] <= sp[0] and fp[1] > sp[1]:
                return True, f"移動平均ゴールデンクロス：SMA({fn}) が SMA({sn}) を上抜け", cur_p
            if kind == "ma_cross_down" and fp[0] >= sp[0] and fp[1] < sp[1]:
                return True, f"移動平均デッドクロス：SMA({fn}) が SMA({sn}) を下抜け", cur_p
        return False, "", cur_p
    if kind in ("macd_cross_up", "macd_cross_down") and (pair := macd_last2(closes, cond.fast, cond.slow, cond.signal)):
        p_dif, p_dea, dif, dea = pair
        if kind == "macd_cross_up" and p_dif <= p_dea and dif > dea:
            return True, f"MACD({cond.fast},{cond.slow},{cond.signal}) ゴールデンクロス発生", cur_p
        if kind == "macd_cross_down" and p_dif >= p_dea and dif < dea:
            return True, f"MACD({cond.fast},{cond.slow},{cond.signal}) デッドクロス発生", cur_p
    return False, "", cur_p


def row_to_alert(row: Any) -> AlertModel:
    return AlertModel(
        id=row["id"],
        symbol=row["symbol"],
        interval=row["interval"],
        condition=AlertConditionModel(**loads_json(row["condition_json"], dict)),
        channels=AlertChannelsModel(**loads_json(row["channels_json"], dict)),
        status=row["status"],
        last_triggered_at=row["last_triggered_at"],
        created_at=row["created_at"],
    )


class AlertEngine(PeriodicTask):
    """バックグラウンド 24/7 アラート監視エンジン：インメモリストリームとローカルキャッシュを優先利用。"""
    task_name = "openview-alert-engine"

    def __init__(self, bar_store: BarStoreService, streamer: QuoteStreamer, db_path: str | None = None, interval_sec: int = 5) -> None:
        super().__init__()
        self.bar_store, self.streamer, self.db_path, self.interval_sec = bar_store, streamer, db_path, max(2, interval_sec)

    def _load_drawings_batch(self, drawing_ids: set[str]) -> dict[str, dict[str, Any]]:
        if not drawing_ids:
            return {}
        ph = ",".join("?" for _ in drawing_ids)
        with get_db(self.db_path) as conn:
            rows = conn.execute(f"SELECT id, symbol, tool_type, points_json FROM drawings WHERE id IN ({ph})", tuple(drawing_ids)).fetchall()
        return {r["id"]: {"id": r["id"], "symbol": r["symbol"], "tool_type": r["tool_type"], "points": loads_json(r["points_json"], list)} for r in rows}

    async def _get_bars_for_alert(self, symbol: str, interval: str) -> list[BarModel]:
        bars = list((await self.bar_store.get_bars(symbol=symbol, interval=interval, session_mode="eth", limit=120, refresh=False)).bars)
        if (live_bar := self.streamer._latest_bars.get((symbol, interval))) is not None:
            if not bars:
                bars = [live_bar]
            elif live_bar.ts == bars[-1].ts:
                bars[-1] = live_bar
            elif live_bar.ts > bars[-1].ts:
                bars.append(live_bar)
        elif (live_q := self.streamer._latest_quotes.get(symbol)) is not None and live_q.price and bars:
            last = bars[-1]
            bars[-1] = last.model_copy(update={"high": max(last.high, live_q.price), "low": min(last.low, live_q.price), "close": live_q.price})
        return bars

    async def _dispatch_trigger(self, alert: AlertModel, message: str, trigger_price: float | None) -> AlertLogModel | None:
        now, new_status = int(time.time()), ("triggered" if alert.condition.once else alert.status)
        with get_db(self.db_path, write=True) as conn:
            if alert.condition.once:
                if conn.execute("UPDATE alerts SET last_triggered_at = ?, status = 'triggered' WHERE id = ? AND status = 'active'", (now, alert.id)).rowcount == 0:
                    return None
            else:
                conn.execute("UPDATE alerts SET last_triggered_at = ? WHERE id = ?", (now, alert.id))

        full_msg = f"[{alert.symbol} {alert.interval}] {message}" + (f"（メモ：{alert.condition.note}）" if alert.condition.note else "")
        title = f"OpenTradeView 価格アラート：{alert.symbol}"

        feishu_result: dict[str, Any] = {"enabled": alert.channels.feishu, "sent": False, "detail": "無効"}
        if alert.channels.feishu:
            card = build_feishu_card(symbol=alert.symbol, interval=alert.interval, price=trigger_price, title=title, message=full_msg, triggered_at=now)
            ok, detail = await send_feishu_notification(alert.channels.feishu_webhook_url or settings.feishu_webhook_url, alert.channels.feishu_webhook_secret or settings.feishu_webhook_secret, card)
            feishu_result = {"enabled": True, "sent": ok, "detail": detail}

        slack_result: dict[str, Any] = {"enabled": alert.channels.slack, "sent": False, "detail": "無効"}
        if alert.channels.slack:
            slack_payload = build_slack_payload(symbol=alert.symbol, interval=alert.interval, price=trigger_price, title=title, message=full_msg, triggered_at=now)
            ok, detail = await send_slack_notification(alert.channels.slack_webhook_url or settings.slack_webhook_url, slack_payload)
            slack_result = {"enabled": True, "sent": ok, "detail": detail}

        discord_result: dict[str, Any] = {"enabled": alert.channels.discord, "sent": False, "detail": "無効"}
        if alert.channels.discord:
            discord_payload = build_discord_payload(symbol=alert.symbol, interval=alert.interval, price=trigger_price, title=title, message=full_msg, triggered_at=now)
            ok, detail = await send_discord_notification(alert.channels.discord_webhook_url or settings.discord_webhook_url, discord_payload)
            discord_result = {"enabled": True, "sent": ok, "detail": detail}

        payload = {
            "interval": alert.interval,
            "price": trigger_price,
            "kind": alert.condition.kind,
            "channels": alert.channels.model_dump(exclude={"feishu_webhook_secret"}),
            "feishu": feishu_result,
            "slack": slack_result,
            "discord": discord_result,
        }
        log_id = str(uuid.uuid4())
        with get_db(self.db_path, write=True) as conn:
            conn.execute(
                "INSERT INTO alert_logs (id, alert_id, symbol, message, payload_json, triggered_at) VALUES (?, ?, ?, ?, ?, ?)",
                (log_id, alert.id, alert.symbol, full_msg, json.dumps(payload, ensure_ascii=False), now),
            )
        log_model = AlertLogModel(id=log_id, alert_id=alert.id, symbol=alert.symbol, message=full_msg, payload=payload, triggered_at=now)
        if alert.channels.popup:
            await self.streamer.broadcast_all({
                "type": "alert",
                "data": {
                    "id": log_model.id,
                    "alert_id": alert.id,
                    "symbol": alert.symbol,
                    "interval": alert.interval,
                    "message": full_msg,
                    "price": trigger_price,
                    "sound": alert.channels.sound,
                    "triggered_at": now,
                    "new_status": new_status,
                },
            })
        return log_model

    async def evaluate_all_once(self) -> list[AlertLogModel]:
        with get_db(self.db_path) as conn:
            alerts = [row_to_alert(r) for r in conn.execute("SELECT * FROM alerts WHERE status = 'active'").fetchall()]
        now = int(time.time())
        eligible = [a for a in alerts if not (a.last_triggered_at is not None and a.condition.cooldown_sec > 0 and now - a.last_triggered_at < a.condition.cooldown_sec)]
        if not eligible:
            return []
        drawings_map = await asyncio.to_thread(self._load_drawings_batch, {a.condition.drawing_id for a in eligible if a.condition.drawing_id})
        sem, bars_cache = asyncio.Semaphore(4), {}

        async def _load_key(sym: str, iv: str) -> None:
            async with sem:
                try:
                    bars_cache[(sym, iv)] = await self._get_bars_for_alert(sym, iv)
                except Exception as exc:
                    logger.debug("アラート用ローソク足取得エラー %s %s: %s", sym, iv, exc)
                    bars_cache[(sym, iv)] = []

        await asyncio.gather(*(_load_key(s, iv) for s, iv in {(a.symbol, a.interval) for a in eligible}))
        triggered_logs: list[AlertLogModel] = []
        for alert in eligible:
            if not (bars := bars_cache.get((alert.symbol, alert.interval))):
                continue
            d_row = drawings_map.get(alert.condition.drawing_id) if alert.condition.drawing_id else None
            if d_row and str(d_row.get("symbol", "")).upper() != alert.symbol:
                d_row = None
            hit, msg, price = evaluate_condition(alert.condition, bars, drawing_row=d_row)
            if hit and (log_item := await self._dispatch_trigger(alert, msg, price)) is not None:
                triggered_logs.append(log_item)
        return triggered_logs

    async def evaluate_single(self, alert_id: str, ignore_cooldown: bool = True) -> tuple[bool, AlertLogModel | None, str]:
        with get_db(self.db_path) as conn:
            if not (row := conn.execute("SELECT * FROM alerts WHERE id = ?", (alert_id,)).fetchone()):
                raise KeyError(alert_id)
        alert = row_to_alert(row)
        if not ignore_cooldown and alert.last_triggered_at is not None and int(time.time()) - alert.last_triggered_at < alert.condition.cooldown_sec:
            return False, None, "クールダウン期間中です"
        bars = await self._get_bars_for_alert(alert.symbol, alert.interval)
        d_map = self._load_drawings_batch({alert.condition.drawing_id} if alert.condition.drawing_id else set())
        d_row = d_map.get(alert.condition.drawing_id) if alert.condition.drawing_id else None
        if d_row and str(d_row.get("symbol", "")).upper() != alert.symbol:
            d_row = None
        hit, msg, price = evaluate_condition(alert.condition, bars, drawing_row=d_row)
        if not hit:
            return False, None, f"現在トリガー条件を満たしていません（最新値 {price:.2f}）" if price is not None else "現在トリガー条件を満たしていません"
        if (log_item := await self._dispatch_trigger(alert, msg, price)) is None:
            return False, None, "アラートはすでに同時実行でトリガー済みです"
        return True, log_item, log_item.message

    async def _run_loop(self) -> None:
        while not self._stop_event.is_set():
            try:
                await self.evaluate_all_once()
            except Exception as exc:
                logger.warning("アラート監視ループ例外: %s", exc)
            if await self._sleep_or_stop(self.interval_sec):
                break
