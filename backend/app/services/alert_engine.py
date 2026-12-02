"""24/7 后台告警监控引擎（价格/画线线性插值/技术指标穿越）与飞书签名卡片推送。"""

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

import httpx
import numpy as np
import pandas as pd

from app.config import settings
from app.db import get_db
from app.models import (
    AlertChannelsModel,
    AlertConditionModel,
    AlertLogModel,
    AlertModel,
    BarModel,
)
from app.services.bar_store import BarStoreService
from app.services.streamer import QuoteStreamer

logger = logging.getLogger("openview.alerts")


def build_feishu_sign(timestamp: int, secret: str) -> str:
    """按飞书自定义机器人签名规范生成 HMAC-SHA256 Base64 签名。"""
    string_to_sign = f"{timestamp}\n{secret}"
    hmac_code = hmac.new(string_to_sign.encode("utf-8"), digestmod=hashlib.sha256).digest()
    return base64.b64encode(hmac_code).decode("utf-8")


def build_feishu_card(
    symbol: str,
    interval: str,
    price: float | None,
    title: str,
    message: str,
    triggered_at: int,
) -> dict[str, Any]:
    """构建飞书 Interactive 消息卡片。"""
    ts_str = datetime.fromtimestamp(triggered_at, tz=timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
    price_str = f"{price:.4f}".rstrip("0").rstrip(".") if price is not None else "--"
    return {
        "msg_type": "interactive",
        "card": {
            "header": {
                "title": {"tag": "plain_text", "content": title},
                "template": "red",
            },
            "elements": [
                {
                    "tag": "div",
                    "fields": [
                        {"is_short": True, "text": {"tag": "lark_md", "content": f"**标的**：{symbol}"}},
                        {"is_short": True, "text": {"tag": "lark_md", "content": f"**周期**：{interval}"}},
                        {"is_short": True, "text": {"tag": "lark_md", "content": f"**触发价格**：{price_str}"}},
                        {"is_short": True, "text": {"tag": "lark_md", "content": f"**触发时间**：{ts_str}"}},
                    ],
                },
                {"tag": "div", "text": {"tag": "lark_md", "content": f"**告警详情**：{message}"}},
            ],
        },
    }


async def send_feishu_notification(
    webhook_url: str,
    secret: str,
    card_payload: dict[str, Any],
) -> tuple[bool, str]:
    """向飞书自定义机器人 Webhook 发送签名消息卡片。"""
    url = (webhook_url or "").strip()
    if not url:
        return False, "未配置 FEISHU_WEBHOOK_URL"

    payload = dict(card_payload)
    clean_secret = (secret or "").strip()
    if clean_secret:
        ts = int(time.time())
        payload["timestamp"] = str(ts)
        payload["sign"] = build_feishu_sign(ts, clean_secret)

    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.post(url, json=payload)
            if resp.status_code >= 400:
                return False, f"HTTP {resp.status_code}: {resp.text[:160]}"
            try:
                body = resp.json()
                code = body.get("code", body.get("StatusCode", 0))
                if code not in (0, None):
                    return False, f"飞书返回错误码 {code}: {body.get('msg', '')}"
            except Exception:
                pass
        return True, "发送成功"
    except Exception as exc:
        return False, f"请求异常: {exc}"


def compute_drawing_price_at(tool_type: str, points: list[dict[str, Any]], ts: int) -> float | None:
    """根据水平线或趋势线/射线在指定时间戳的线性插值计算边界价格。"""
    if not points:
        return None
    if tool_type == "horizontal_line" or len(points) == 1:
        try:
            return float(points[0]["price"])
        except (KeyError, TypeError, ValueError):
            return None

    try:
        t1 = float(points[0]["time"])
        p1 = float(points[0]["price"])
        t2 = float(points[1]["time"])
        p2 = float(points[1]["price"])
    except (KeyError, TypeError, ValueError):
        return None

    if abs(t2 - t1) < 1e-9:
        return p2
    return p1 + (p2 - p1) * ((ts - t1) / (t2 - t1))


def _calc_rsi_series(closes: list[float], period: int) -> pd.Series:
    s = pd.Series(closes, dtype=float)
    delta = s.diff()
    n = max(2, int(period))
    gain = delta.clip(lower=0.0).ewm(alpha=1.0 / n, min_periods=n, adjust=False).mean()
    loss = (-delta).clip(lower=0.0).ewm(alpha=1.0 / n, min_periods=n, adjust=False).mean()
    rs = gain / loss.replace(0.0, np.nan)
    rsi = 100.0 - (100.0 / (1.0 + rs))
    # 当纯单边上涨（loss==0 且 gain>0）时 RSI=100；全无波动时=50
    rsi = rsi.where(loss > 0, np.where(gain > 0, 100.0, 50.0))
    return rsi.fillna(50.0)


def evaluate_condition(
    cond: AlertConditionModel,
    bars: list[BarModel],
    drawing_row: dict[str, Any] | None = None,
) -> tuple[bool, str, float | None]:
    """评估单条告警规则在给定 K 线序列上是否触发。返回 (triggered, message, trigger_price)。"""
    if not bars:
        return False, "", None

    cur = bars[-1]
    cur_price = float(cur.close)
    prev = bars[-2] if len(bars) >= 2 else None
    kind = cond.kind

    if kind == "price_above":
        if cur_price >= cond.value:
            return True, f"现价 {cur_price:.2f} 高于或等于阈值 {cond.value:.2f}", cur_price
        return False, "", cur_price

    if kind == "price_below":
        if cur_price <= cond.value:
            return True, f"现价 {cur_price:.2f} 低于或等于阈值 {cond.value:.2f}", cur_price
        return False, "", cur_price

    if kind == "price_cross_up":
        if prev and float(prev.close) < cond.value <= cur_price:
            return True, f"价格上穿 {cond.value:.2f}（前收 {prev.close:.2f} → 现价 {cur_price:.2f}）", cur_price
        return False, "", cur_price

    if kind == "price_cross_down":
        if prev and float(prev.close) > cond.value >= cur_price:
            return True, f"价格下破 {cond.value:.2f}（前收 {prev.close:.2f} → 现价 {cur_price:.2f}）", cur_price
        return False, "", cur_price

    if kind in ("pct_change_above", "pct_change_below"):
        if not prev or float(prev.close) <= 0:
            return False, "", cur_price
        pct = ((cur_price - float(prev.close)) / float(prev.close)) * 100.0
        if kind == "pct_change_above" and pct >= cond.value:
            return True, f"单周期涨幅 +{pct:.2f}% 达到阈值 +{cond.value:.2f}%", cur_price
        if kind == "pct_change_below" and pct <= -abs(cond.value):
            return True, f"单周期跌幅 {pct:.2f}% 触及阈值 -{abs(cond.value):.2f}%", cur_price
        return False, "", cur_price

    if kind in ("drawing_cross_up", "drawing_cross_down"):
        if not prev or not drawing_row:
            return False, "", cur_price
        points = drawing_row.get("points") or []
        tool_type = drawing_row.get("tool_type", "trend_line")
        prev_line = compute_drawing_price_at(tool_type, points, prev.ts)
        cur_line = compute_drawing_price_at(tool_type, points, cur.ts)
        if prev_line is None or cur_line is None:
            return False, "", cur_price
        if kind == "drawing_cross_up" and float(prev.close) < prev_line and cur_price >= cur_line:
            return True, f"价格向上突破画线边界 {cur_line:.2f}（现价 {cur_price:.2f}）", cur_price
        if kind == "drawing_cross_down" and float(prev.close) > prev_line and cur_price <= cur_line:
            return True, f"价格向下跌破画线边界 {cur_line:.2f}（现价 {cur_price:.2f}）", cur_price
        return False, "", cur_price

    closes = [float(b.close) for b in bars]

    if kind in ("rsi_above", "rsi_below"):
        if len(closes) < max(3, cond.period):
            return False, "", cur_price
        rsi_series = _calc_rsi_series(closes, cond.period)
        cur_rsi = float(rsi_series.iloc[-1])
        if kind == "rsi_above" and cur_rsi >= cond.value:
            return True, f"RSI({cond.period})={cur_rsi:.1f} 高于阈值 {cond.value:.1f}", cur_price
        if kind == "rsi_below" and cur_rsi <= cond.value:
            return True, f"RSI({cond.period})={cur_rsi:.1f} 低于阈值 {cond.value:.1f}", cur_price
        return False, "", cur_price

    if kind in ("ma_cross_up", "ma_cross_down"):
        fast_n = max(2, cond.fast)
        slow_n = max(fast_n + 1, cond.slow)
        if len(closes) < slow_n + 2:
            return False, "", cur_price
        s = pd.Series(closes, dtype=float)
        ma_f = s.rolling(fast_n).mean()
        ma_s = s.rolling(slow_n).mean()
        if pd.isna(ma_f.iloc[-2]) or pd.isna(ma_s.iloc[-2]):
            return False, "", cur_price
        if kind == "ma_cross_up" and ma_f.iloc[-2] <= ma_s.iloc[-2] and ma_f.iloc[-1] > ma_s.iloc[-1]:
            return True, f"均线金叉：SMA({fast_n}) 上穿 SMA({slow_n})", cur_price
        if kind == "ma_cross_down" and ma_f.iloc[-2] >= ma_s.iloc[-2] and ma_f.iloc[-1] < ma_s.iloc[-1]:
            return True, f"均线死叉：SMA({fast_n}) 下穿 SMA({slow_n})", cur_price
        return False, "", cur_price

    if kind in ("macd_cross_up", "macd_cross_down"):
        fast_n = max(2, cond.fast)
        slow_n = max(fast_n + 1, cond.slow)
        sig_n = max(2, cond.signal)
        if len(closes) < slow_n + sig_n:
            return False, "", cur_price
        s = pd.Series(closes, dtype=float)
        dif = s.ewm(span=fast_n, adjust=False).mean() - s.ewm(span=slow_n, adjust=False).mean()
        dea = dif.ewm(span=sig_n, adjust=False).mean()
        if kind == "macd_cross_up" and dif.iloc[-2] <= dea.iloc[-2] and dif.iloc[-1] > dea.iloc[-1]:
            return True, f"MACD({fast_n},{slow_n},{sig_n}) 金叉翻红", cur_price
        if kind == "macd_cross_down" and dif.iloc[-2] >= dea.iloc[-2] and dif.iloc[-1] < dea.iloc[-1]:
            return True, f"MACD({fast_n},{slow_n},{sig_n}) 死叉翻绿", cur_price
        return False, "", cur_price

    return False, "", cur_price


def row_to_alert(row: Any) -> AlertModel:
    return AlertModel(
        id=row["id"],
        symbol=row["symbol"],
        interval=row["interval"],
        condition=AlertConditionModel(**json.loads(row["condition_json"])),
        channels=AlertChannelsModel(**json.loads(row["channels_json"])),
        status=row["status"],
        last_triggered_at=row["last_triggered_at"],
        created_at=row["created_at"],
    )


class AlertEngine:
    """后台 24/7 定时评估活跃告警规则并推送弹窗/飞书卡片。"""

    def __init__(
        self,
        bar_store: BarStoreService,
        streamer: QuoteStreamer,
        db_path: str | None = None,
        interval_sec: int = 5,
    ) -> None:
        self.bar_store = bar_store
        self.streamer = streamer
        self.db_path = db_path
        self.interval_sec = max(2, interval_sec)
        self._task: asyncio.Task[None] | None = None
        self._stop_event = asyncio.Event()

    def start(self) -> None:
        if self._task is None or self._task.done():
            self._stop_event.clear()
            self._task = asyncio.create_task(self._run_loop(), name="openview-alert-engine")

    async def stop(self) -> None:
        self._stop_event.set()
        if self._task and not self._task.done():
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass

    def _load_drawing(self, drawing_id: str | None) -> dict[str, Any] | None:
        if not drawing_id:
            return None
        with get_db(self.db_path) as conn:
            row = conn.execute("SELECT * FROM drawings WHERE id = ?", (drawing_id,)).fetchone()
        if not row:
            return None
        return {
            "id": row["id"],
            "tool_type": row["tool_type"],
            "points": json.loads(row["points_json"]),
        }

    async def _dispatch_trigger(
        self,
        alert: AlertModel,
        message: str,
        trigger_price: float | None,
    ) -> AlertLogModel:
        now = int(time.time())
        full_msg = f"[{alert.symbol} {alert.interval}] {message}"
        if alert.condition.note:
            full_msg = f"{full_msg}（备注：{alert.condition.note}）"

        feishu_result = {"enabled": alert.channels.feishu, "sent": False, "detail": "未启用"}
        if alert.channels.feishu:
            webhook = alert.channels.feishu_webhook_url or settings.feishu_webhook_url
            secret = alert.channels.feishu_webhook_secret or settings.feishu_webhook_secret
            card = build_feishu_card(
                symbol=alert.symbol,
                interval=alert.interval,
                price=trigger_price,
                title=f"OpenView 行情告警：{alert.symbol}",
                message=full_msg,
                triggered_at=now,
            )
            ok, detail = await send_feishu_notification(webhook, secret, card)
            feishu_result = {"enabled": True, "sent": ok, "detail": detail}

        payload = {
            "interval": alert.interval,
            "price": trigger_price,
            "kind": alert.condition.kind,
            "channels": alert.channels.model_dump(exclude={"feishu_webhook_secret"}),
            "feishu": feishu_result,
        }
        log_id = str(uuid.uuid4())
        new_status = "triggered" if alert.condition.once else alert.status

        with get_db(self.db_path) as conn:
            conn.execute(
                "INSERT INTO alert_logs (id, alert_id, symbol, message, payload_json, triggered_at) VALUES (?, ?, ?, ?, ?, ?)",
                (log_id, alert.id, alert.symbol, full_msg, json.dumps(payload, ensure_ascii=False), now),
            )
            conn.execute(
                "UPDATE alerts SET last_triggered_at = ?, status = ? WHERE id = ?",
                (now, new_status, alert.id),
            )

        log_model = AlertLogModel(
            id=log_id,
            alert_id=alert.id,
            symbol=alert.symbol,
            message=full_msg,
            payload=payload,
            triggered_at=now,
        )

        if alert.channels.popup:
            await self.streamer.broadcast_all(
                {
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
                }
            )
        return log_model

    async def evaluate_all_once(self) -> list[AlertLogModel]:
        """评估全部 active 状态告警规则，返回本轮新触发的日志列表。"""
        with get_db(self.db_path) as conn:
            rows = conn.execute("SELECT * FROM alerts WHERE status = 'active'").fetchall()
        alerts = [row_to_alert(r) for r in rows]
        if not alerts:
            return []

        now = int(time.time())
        bars_cache: dict[tuple[str, str], list[BarModel]] = {}
        triggered_logs: list[AlertLogModel] = []

        for alert in alerts:
            # 冷却期防抖
            if (
                alert.last_triggered_at is not None
                and alert.condition.cooldown_sec > 0
                and now - alert.last_triggered_at < alert.condition.cooldown_sec
            ):
                continue

            key = (alert.symbol, alert.interval)
            if key not in bars_cache:
                try:
                    resp = await self.bar_store.get_bars(
                        symbol=alert.symbol,
                        interval=alert.interval,
                        session_mode="eth",
                        limit=120,
                        refresh=True,
                    )
                    bars_cache[key] = resp.bars
                except Exception as exc:
                    logger.debug("告警拉取K线失败 %s %s: %s", alert.symbol, alert.interval, exc)
                    bars_cache[key] = []

            bars = bars_cache[key]
            if not bars:
                continue

            drawing_row = self._load_drawing(alert.condition.drawing_id)
            hit, msg, price = evaluate_condition(alert.condition, bars, drawing_row=drawing_row)
            if hit:
                log_item = await self._dispatch_trigger(alert, msg, price)
                triggered_logs.append(log_item)

        return triggered_logs

    async def evaluate_single(self, alert_id: str, ignore_cooldown: bool = True) -> tuple[bool, AlertLogModel | None, str]:
        """手动或单条立即评估告警规则。"""
        with get_db(self.db_path) as conn:
            row = conn.execute("SELECT * FROM alerts WHERE id = ?", (alert_id,)).fetchone()
        if not row:
            raise KeyError(alert_id)
        alert = row_to_alert(row)

        now = int(time.time())
        if (
            not ignore_cooldown
            and alert.last_triggered_at is not None
            and now - alert.last_triggered_at < alert.condition.cooldown_sec
        ):
            return False, None, "处于冷却期内"

        resp = await self.bar_store.get_bars(
            symbol=alert.symbol,
            interval=alert.interval,
            session_mode="eth",
            limit=120,
            refresh=True,
        )
        drawing_row = self._load_drawing(alert.condition.drawing_id)
        hit, msg, price = evaluate_condition(alert.condition, resp.bars, drawing_row=drawing_row)
        if not hit:
            return False, None, f"当前未满足触发条件（最新价 {price:.2f}）" if price is not None else "当前未满足条件"

        log_item = await self._dispatch_trigger(alert, msg, price)
        return True, log_item, log_item.message

    async def _run_loop(self) -> None:
        while not self._stop_event.is_set():
            try:
                await self.evaluate_all_once()
            except Exception as exc:
                logger.warning("告警监控循环异常: %s", exc)
            try:
                await asyncio.wait_for(self._stop_event.wait(), timeout=self.interval_sec)
            except asyncio.TimeoutError:
                continue
