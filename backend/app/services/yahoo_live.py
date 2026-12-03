"""Yahoo Finance 实时 WebSocket Protobuf 流封装（含断线退避重连）。"""

from __future__ import annotations

import asyncio
import base64
import json
import logging
import math
import time
from collections.abc import Awaitable, Callable
from typing import Any

from google.protobuf.json_format import MessageToDict
from websockets.asyncio.client import connect as async_ws_connect
from yfinance.pricing_pb2 import PricingData

from app.models import QuoteModel
from app.sessions import get_current_market_status

logger = logging.getLogger("openview.yahoo_live")

YAHOO_WS_URL = "wss://streamer.finance.yahoo.com/?version=2"
RECONNECT_BACKOFF_SECS = (2, 4, 8, 15, 30)


def decode_yahoo_pricing_message(base64_message: str) -> dict[str, Any] | None:
    """将 Yahoo WebSocket 返回的 base64 Protobuf 字符串解码为字典。"""
    if not base64_message or not isinstance(base64_message, str):
        return None
    try:
        decoded_bytes = base64.b64decode(base64_message)
        pricing_data = PricingData()
        pricing_data.ParseFromString(decoded_bytes)
        data = MessageToDict(pricing_data, preserving_proto_field_name=True)
        return data if isinstance(data, dict) else None
    except Exception as exc:
        logger.debug("Yahoo PricingData 解码失败: %s", exc)
        return None


def _to_finite_float(val: Any) -> float | None:
    if val is None:
        return None
    try:
        num = float(val)
    except (TypeError, ValueError):
        return None
    return num if math.isfinite(num) else None


def _to_nonneg_float(val: Any) -> float | None:
    if val is None:
        return None
    try:
        num = float(val)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(num) or num < 0:
        return None
    return num


def normalize_yahoo_tick(
    raw: dict[str, Any],
    prev_quote: QuoteModel | None = None,
) -> tuple[QuoteModel, int, float | None] | None:
    """将解码后的 Yahoo Tick 字典规整为 (QuoteModel, tick_ts, day_volume)。"""
    sym = str(raw.get("id") or "").strip().upper()
    if not sym:
        return None

    price = _to_finite_float(raw.get("price"))
    if price is None or price <= 0:
        return None

    raw_time = raw.get("time")
    tick_ts: int
    if raw_time is not None:
        try:
            ts_int = int(raw_time)
            tick_ts = ts_int // 1000 if ts_int > 10**11 else ts_int
            if tick_ts <= 0:
                tick_ts = int(time.time())
        except (TypeError, ValueError):
            tick_ts = int(time.time())
    else:
        tick_ts = int(time.time())

    prev_close = _to_finite_float(raw.get("previous_close"))
    change = _to_finite_float(raw.get("change"))
    change_pct = _to_finite_float(raw.get("change_percent"))

    if prev_close is None or prev_close <= 0:
        if prev_quote and prev_quote.prev_close and prev_quote.prev_close > 0:
            prev_close = float(prev_quote.prev_close)
        elif change is not None:
            inferred = price - change
            if inferred > 0:
                prev_close = inferred

    if prev_close is not None and prev_close > 0:
        if change is None:
            change = price - prev_close
        if change_pct is None:
            change_pct = (change / prev_close) * 100.0

    day_volume = _to_nonneg_float(raw.get("day_volume"))
    currency = str(raw.get("currency") or (prev_quote.currency if prev_quote else "") or "USD")
    short_name = str(raw.get("short_name") or (prev_quote.name if prev_quote else "") or sym)

    status = get_current_market_status(sym, now_ts=tick_ts)
    quote = QuoteModel(
        symbol=sym,
        name=short_name,
        price=price,
        prev_close=prev_close,
        change=change,
        change_percent=change_pct,
        market_type=status["market_type"],
        session=status["session"],
        session_label=status["session_label"],
        currency=currency,
        updated_at=tick_ts,
    )
    return quote, tick_ts, day_volume


class YahooLiveClient:
    """带自动重连与动态订阅同步的 Yahoo Finance WebSocket 客户端。"""

    def __init__(
        self,
        url: str = YAHOO_WS_URL,
        heartbeat_interval: float = 15.0,
        ws_connect: Callable[[str], Any] | None = None,
    ) -> None:
        self.url = url
        self.heartbeat_interval = max(1.0, heartbeat_interval)
        self._ws_connect = ws_connect or async_ws_connect

        self._desired_symbols: set[str] = set()
        self._active_symbols: set[str] = set()
        self._sub_event = asyncio.Event()
        self._stop_event = asyncio.Event()
        self._ws: Any = None

    def set_subscriptions(self, symbols: set[str]) -> None:
        """更新期望订阅的标的集合（立即唤醒连接/发送循环）。"""
        normalized = {s.strip().upper() for s in symbols if s and s.strip()}
        if normalized != self._desired_symbols:
            self._desired_symbols = normalized
            self._sub_event.set()

    async def _send_subscription_diff(self, ws: Any, desired: set[str]) -> None:
        to_add = sorted(desired - self._active_symbols)
        to_remove = sorted(self._active_symbols - desired)
        if to_remove:
            await ws.send(json.dumps({"unsubscribe": to_remove}))
        if to_add:
            await ws.send(json.dumps({"subscribe": sorted(desired)}))
        self._active_symbols = set(desired)

    async def _heartbeat_and_sync_loop(self, ws: Any) -> None:
        while not self._stop_event.is_set():
            try:
                await asyncio.wait_for(self._sub_event.wait(), timeout=self.heartbeat_interval)
                self._sub_event.clear()
                desired = set(self._desired_symbols)
                if desired != self._active_symbols:
                    await self._send_subscription_diff(ws, desired)
            except asyncio.TimeoutError:
                desired = set(self._desired_symbols)
                if desired != self._active_symbols:
                    await self._send_subscription_diff(ws, desired)
                elif desired:
                    await ws.send(json.dumps({"subscribe": sorted(desired)}))

    async def _close_ws(self) -> None:
        ws = self._ws
        self._ws = None
        self._active_symbols.clear()
        if ws is not None:
            try:
                await ws.close()
            except Exception:
                pass

    async def stop(self) -> None:
        """停止客户端并释放底层 WebSocket。"""
        self._stop_event.set()
        self._sub_event.set()
        await self._close_ws()

    async def run(
        self,
        on_raw_message: Callable[[dict[str, Any]], Awaitable[None]],
        on_status: Callable[[str], Awaitable[None]],
    ) -> None:
        """持续运行 Yahoo WebSocket 监听并在断线后指数退避重连。"""
        backoff_idx = 0
        while not self._stop_event.is_set():
            if not self._desired_symbols:
                self._sub_event.clear()
                if not self._desired_symbols:
                    await self._sub_event.wait()
                continue

            sync_task: asyncio.Task[None] | None = None
            try:
                async with self._ws_connect(self.url) as ws:
                    self._ws = ws
                    self._active_symbols.clear()
                    self._sub_event.clear()
                    backoff_idx = 0

                    initial = set(self._desired_symbols)
                    if initial:
                        await ws.send(json.dumps({"subscribe": sorted(initial)}))
                        self._active_symbols = set(initial)

                    await on_status("live")
                    sync_task = asyncio.create_task(
                        self._heartbeat_and_sync_loop(ws),
                        name="openview-yahoo-ws-sync",
                    )

                    async for raw_frame in ws:
                        if self._stop_event.is_set():
                            break
                        if isinstance(raw_frame, bytes):
                            raw_frame = raw_frame.decode("utf-8", errors="ignore")
                        try:
                            envelope = json.loads(raw_frame)
                        except Exception:
                            continue
                        encoded = envelope.get("message") if isinstance(envelope, dict) else None
                        if not encoded:
                            continue
                        decoded = decode_yahoo_pricing_message(encoded)
                        if decoded:
                            await on_raw_message(decoded)
                        if self._stop_event.is_set():
                            break

            except asyncio.CancelledError:
                raise
            except Exception as exc:
                logger.warning("Yahoo WebSocket 连接异常，准备重连: %s", exc)
            finally:
                if sync_task and not sync_task.done():
                    sync_task.cancel()
                    try:
                        await sync_task
                    except (asyncio.CancelledError, Exception):
                        pass
                await self._close_ws()

            if self._stop_event.is_set():
                break

            await on_status("reconnecting")
            wait_sec = RECONNECT_BACKOFF_SECS[min(backoff_idx, len(RECONNECT_BACKOFF_SECS) - 1)]
            backoff_idx += 1
            try:
                await asyncio.wait_for(self._stop_event.wait(), timeout=wait_sec)
            except asyncio.TimeoutError:
                continue
