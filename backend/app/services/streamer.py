"""实时报价与当前 K 线增量 WebSocket 广播服务（Yahoo 实时流 + 轮询兜底）。"""

from __future__ import annotations

import asyncio
import logging
import time
from typing import Any

from fastapi import WebSocket

from app.models import BarModel, QuoteModel
from app.providers.base import MarketDataProvider
from app.services.bar_store import BarStoreService
from app.services.yahoo_live import YahooLiveClient, normalize_yahoo_tick
from app.sessions import classify_bar_session

logger = logging.getLogger("openview.streamer")

INTRADAY_INTERVAL_SECONDS: dict[str, int] = {
    "1m": 60,
    "2m": 120,
    "3m": 180,
    "5m": 300,
    "10m": 600,
    "15m": 900,
    "30m": 1800,
    "1h": 3600,
    "2h": 7200,
    "4h": 14400,
    "6h": 21600,
    "12h": 43200,
}


def apply_tick_to_bar(
    last_bar: BarModel | None,
    symbol: str,
    interval: str,
    price: float,
    tick_ts: int,
    volume_delta: float = 0.0,
) -> BarModel | None:
    """将实时成交 Tick 增量合成为当前周期最新 K 线（支持跨周期自动开新柱）。"""
    if last_bar is None:
        return None

    vol_inc = max(0.0, float(volume_delta))
    if interval in ("1d", "1wk", "1mo"):
        return last_bar.model_copy(
            update={
                "high": max(last_bar.high, price),
                "low": min(last_bar.low, price),
                "close": price,
                "volume": last_bar.volume + vol_inc,
            }
        )

    step = INTRADAY_INTERVAL_SECONDS.get(interval)
    if step is None:
        return None

    if step <= 1800 and last_bar.ts % step != 0:
        last_bar = last_bar.model_copy(update={"ts": (last_bar.ts // step) * step})

    bucket_ts = (tick_ts // step) * step
    if bucket_ts < last_bar.ts:
        return None

    if bucket_ts == last_bar.ts:
        return last_bar.model_copy(
            update={
                "high": max(last_bar.high, price),
                "low": min(last_bar.low, price),
                "close": price,
                "volume": last_bar.volume + vol_inc,
            }
        )

    session, trade_date = classify_bar_session(symbol, bucket_ts, interval=interval)
    return BarModel(
        ts=bucket_ts,
        open=price,
        high=price,
        low=price,
        close=price,
        volume=vol_inc,
        session=session,
        trade_date=trade_date,
    )


class QuoteStreamer:
    """管理 WebSocket 客户端订阅，优先通过 Yahoo 实时流推送，断线自动降级并发轮询。"""

    def __init__(
        self,
        provider: MarketDataProvider,
        bar_store: BarStoreService,
        poll_interval_sec: int = 5,
        enable_yahoo_ws: bool = False,
        bar_sync_interval_sec: int = 45,
        yahoo_client: YahooLiveClient | None = None,
        throttle_sec: float = 0.15,
        flush_interval_sec: float = 0.2,
        reconnect_grace_sec: float = 3.0,
    ) -> None:
        self.provider = provider
        self.bar_store = bar_store
        self.poll_interval_sec = max(1, poll_interval_sec)
        self.enable_yahoo_ws = bool(enable_yahoo_ws or yahoo_client is not None)
        self.bar_sync_interval_sec = max(10, bar_sync_interval_sec)
        self.throttle_sec = max(0.0, throttle_sec)
        self.flush_interval_sec = max(0.05, flush_interval_sec)
        self.reconnect_grace_sec = max(0.0, reconnect_grace_sec)

        self._yahoo_client: YahooLiveClient | None = (
            yahoo_client if yahoo_client is not None else (YahooLiveClient() if self.enable_yahoo_ws else None)
        )
        self._stream_mode: str = "live" if self.enable_yahoo_ws else "polling"
        self._reconnecting_since: float | None = None

        self._clients: dict[WebSocket, dict[str, Any]] = {}
        self._latest_quotes: dict[str, QuoteModel] = {}
        self._latest_bars: dict[tuple[str, str], BarModel] = {}
        self._last_day_volume: dict[str, float] = {}
        self._last_sent_at: dict[str, float] = {}
        self._dirty_symbols: set[str] = set()

        self._loop_task: asyncio.Task[None] | None = None
        self._yahoo_task: asyncio.Task[None] | None = None
        self._flush_task: asyncio.Task[None] | None = None
        self._warmup_tasks: set[asyncio.Task[None]] = set()
        self._stop_event = asyncio.Event()

    def _provider_label(self) -> str:
        if self.enable_yahoo_ws and self._stream_mode == "live":
            return "yahoo_ws"
        if self.enable_yahoo_ws and self._stream_mode == "reconnecting":
            return "yahoo_ws"
        return "polling"

    def _build_status_payload(self) -> dict[str, Any]:
        return {
            "type": "stream_status",
            "mode": self._stream_mode,
            "provider": self._provider_label(),
            "connected": True,
        }

    def start(self) -> None:
        self._stop_event.clear()
        if self._loop_task is None or self._loop_task.done():
            self._loop_task = asyncio.create_task(self._run_loop(), name="openview-streamer")
        if self.enable_yahoo_ws and self._yahoo_client is not None:
            if self._yahoo_task is None or self._yahoo_task.done():
                self._yahoo_task = asyncio.create_task(
                    self._yahoo_client.run(self._handle_yahoo_raw_message, self._handle_yahoo_status),
                    name="openview-yahoo-live",
                )
            if self._flush_task is None or self._flush_task.done():
                self._flush_task = asyncio.create_task(self._flush_loop(), name="openview-streamer-flush")

    async def stop(self) -> None:
        self._stop_event.set()
        if self._yahoo_client is not None:
            await self._yahoo_client.stop()
        for task in (self._loop_task, self._yahoo_task, self._flush_task, *list(self._warmup_tasks)):
            if task and not task.done():
                task.cancel()
                try:
                    await task
                except (asyncio.CancelledError, Exception):
                    pass
        self._warmup_tasks.clear()

    async def register(self, ws: WebSocket) -> None:
        await ws.accept()
        self._clients[ws] = {
            "symbols": set(),
            "active_symbol": None,
            "interval": "5m",
            "active_panes": [],
        }
        await self._broadcast_payload(ws, self._build_status_payload())

    def unregister(self, ws: WebSocket) -> None:
        self._clients.pop(ws, None)
        self._sync_yahoo_subscriptions()

    def _collect_all_subscriptions(self) -> tuple[set[str], set[tuple[str, str]]]:
        all_symbols: set[str] = set()
        active_pairs: set[tuple[str, str]] = set()
        for state in list(self._clients.values()):
            all_symbols.update(state["symbols"])
            panes = state.get("active_panes") or []
            if panes:
                for sym, iv in panes:
                    active_pairs.add((sym, iv))
            elif state.get("active_symbol"):
                active_pairs.add((state["active_symbol"], state.get("interval", "5m")))
        return all_symbols, active_pairs

    def _sync_yahoo_subscriptions(self) -> None:
        if not self.enable_yahoo_ws or self._yahoo_client is None:
            return
        all_symbols, _ = self._collect_all_subscriptions()
        self._yahoo_client.set_subscriptions(all_symbols)

    def _schedule_warmup(self, missing_symbols: list[str], missing_pairs: list[tuple[str, str]]) -> None:
        if self._stop_event.is_set() or (not missing_symbols and not missing_pairs):
            return
        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            return
        if loop.is_closed():
            return

        async def _warmup() -> None:
            sem = asyncio.Semaphore(4)

            async def _fetch_q(sym: str) -> None:
                if sym in self._latest_quotes:
                    return
                async with sem:
                    try:
                        q = await self.provider.fetch_quote(sym)
                        if sym not in self._latest_quotes:
                            self._latest_quotes[sym] = q
                            await self._broadcast_symbol_update(sym, quote=q, bars_to_send={})
                    except Exception as exc:
                        logger.debug("初始化报价预热失败 %s: %s", sym, exc)

            async def _fetch_b(sym: str, iv: str) -> None:
                if (sym, iv) in self._latest_bars:
                    return
                async with sem:
                    try:
                        resp = await self.bar_store.get_bars(sym, interval=iv, session_mode="eth", limit=2, refresh=False)
                        if resp.bars and (sym, iv) not in self._latest_bars:
                            self._latest_bars[(sym, iv)] = resp.bars[-1]
                    except Exception as exc:
                        logger.debug("初始化 K 线基准预热失败 %s %s: %s", sym, iv, exc)

            tasks = [_fetch_q(s) for s in missing_symbols[:10]] + [_fetch_b(s, iv) for s, iv in missing_pairs[:6]]
            if tasks:
                await asyncio.gather(*tasks, return_exceptions=True)

        task = loop.create_task(_warmup(), name="openview-streamer-warmup")
        self._warmup_tasks.add(task)
        task.add_done_callback(lambda t: self._warmup_tasks.discard(t))

    def update_subscription(
        self,
        ws: WebSocket,
        symbols: list[str],
        active_symbol: str | None = None,
        interval: str | None = None,
        active_panes: list[tuple[str, str]] | None = None,
    ) -> None:
        state = self._clients.get(ws)
        if state is None:
            return

        norm_symbols = {s.strip().upper() for s in symbols if s and s.strip()}
        norm_active_sym = active_symbol.strip().upper() if active_symbol and active_symbol.strip() else None
        norm_interval = (interval or "5m").strip() or "5m"

        norm_panes: list[tuple[str, str]] = []
        seen_panes: set[tuple[str, str]] = set()
        if active_panes:
            for s, iv in active_panes:
                sym_u = (s or "").strip().upper()
                iv_s = (iv or "5m").strip() or "5m"
                if sym_u and (sym_u, iv_s) not in seen_panes:
                    seen_panes.add((sym_u, iv_s))
                    norm_panes.append((sym_u, iv_s))
                    norm_symbols.add(sym_u)

        if not norm_panes and norm_active_sym:
            norm_panes.append((norm_active_sym, norm_interval))

        if norm_active_sym:
            norm_symbols.add(norm_active_sym)

        state["symbols"] = norm_symbols
        state["active_symbol"] = norm_active_sym
        state["interval"] = norm_interval
        state["active_panes"] = norm_panes

        self._sync_yahoo_subscriptions()

        # 若内存已有缓存，立即向当前订阅客户端补发首帧；无缓存则异步预热
        missing_symbols: list[str] = []
        missing_pairs: list[tuple[str, str]] = []
        try:
            loop = asyncio.get_running_loop()
            can_schedule = not loop.is_closed()
        except RuntimeError:
            can_schedule = False

        cached_quotes_to_send: list[dict[str, Any]] = []
        for sym in sorted(norm_symbols):
            q = self._latest_quotes.get(sym)
            if q is not None:
                cached_quotes_to_send.append({"type": "quote", "data": q.model_dump()})
            else:
                missing_symbols.append(sym)

        cached_bars_to_send: list[dict[str, Any]] = []
        for sym, iv in norm_panes:
            b = self._latest_bars.get((sym, iv))
            if b is None:
                try:
                    cached, _ = self.bar_store.read_cached_bars(sym, iv, session_mode="eth", limit=1)
                    if cached:
                        b = cached[-1]
                        self._latest_bars[(sym, iv)] = b
                except Exception:
                    b = None
            if b is not None:
                cached_bars_to_send.append({"type": "bar", "symbol": sym, "interval": iv, "bar": b.model_dump()})
            else:
                missing_pairs.append((sym, iv))

        if can_schedule and (cached_quotes_to_send or cached_bars_to_send):
            async def _send_cached() -> None:
                for payload in cached_quotes_to_send + cached_bars_to_send:
                    if ws not in self._clients:
                        return
                    await self._broadcast_payload(ws, payload)

            t = asyncio.create_task(_send_cached(), name="openview-streamer-snapshot")
            self._warmup_tasks.add(t)
            t.add_done_callback(lambda done: self._warmup_tasks.discard(done))

        if can_schedule and (missing_symbols or missing_pairs):
            self._schedule_warmup(missing_symbols, missing_pairs)

    async def _broadcast_payload(self, ws: WebSocket, payload: dict[str, Any]) -> bool:
        try:
            await ws.send_json(payload)
            return True
        except Exception:
            return False

    async def broadcast_all(self, payload: dict[str, Any]) -> None:
        """向全部在线 WebSocket 客户端广播消息（用于告警实时弹窗与状态推送）。"""
        dead: list[WebSocket] = []
        for ws in list(self._clients.keys()):
            ok = await self._broadcast_payload(ws, payload)
            if not ok:
                dead.append(ws)
        for ws in dead:
            self.unregister(ws)

    def _client_wants_pair(self, state: dict[str, Any], sym: str, iv: str) -> bool:
        panes = state.get("active_panes") or []
        if panes:
            return (sym, iv) in panes
        return state.get("active_symbol") == sym and state.get("interval", "5m") == iv

    async def _broadcast_symbol_update(
        self,
        sym: str,
        quote: QuoteModel | None,
        bars_to_send: dict[tuple[str, str], BarModel],
    ) -> None:
        if not self._clients:
            return
        quote_payload = {"type": "quote", "data": quote.model_dump()} if quote is not None else None
        dead_clients: list[WebSocket] = []

        for ws, state in list(self._clients.items()):
            if quote_payload is not None and sym in state["symbols"]:
                ok = await self._broadcast_payload(ws, quote_payload)
                if not ok:
                    dead_clients.append(ws)
                    continue
            for (b_sym, b_iv), bar in bars_to_send.items():
                if b_sym != sym:
                    continue
                if self._client_wants_pair(state, b_sym, b_iv):
                    ok = await self._broadcast_payload(
                        ws,
                        {
                            "type": "bar",
                            "symbol": b_sym,
                            "interval": b_iv,
                            "bar": bar.model_dump(),
                        },
                    )
                    if not ok:
                        dead_clients.append(ws)
                        break

        for ws in dead_clients:
            self.unregister(ws)

    async def _handle_yahoo_status(self, status: str) -> None:
        if status == "live":
            self._reconnecting_since = None
            if self._stream_mode != "live":
                self._stream_mode = "live"
                await self.broadcast_all(self._build_status_payload())
        elif status == "reconnecting":
            if self._reconnecting_since is None:
                self._reconnecting_since = time.monotonic()
            if self._stream_mode == "live":
                self._stream_mode = "reconnecting"
                await self.broadcast_all(self._build_status_payload())

    async def _handle_yahoo_raw_message(self, raw: dict[str, Any]) -> None:
        sym_hint = str(raw.get("id") or "").strip().upper()
        prev_quote = self._latest_quotes.get(sym_hint) if sym_hint else None
        normalized = normalize_yahoo_tick(raw, prev_quote=prev_quote)
        if normalized is None:
            return

        quote, tick_ts, day_volume = normalized
        sym = quote.symbol

        if self._stream_mode != "live" or self._reconnecting_since is not None:
            self._reconnecting_since = None
            if self._stream_mode != "live":
                self._stream_mode = "live"
                await self.broadcast_all(self._build_status_payload())

        volume_delta = 0.0
        if day_volume is not None:
            prev_day_vol = self._last_day_volume.get(sym)
            if prev_day_vol is not None and day_volume > prev_day_vol:
                volume_delta = day_volume - prev_day_vol
            self._last_day_volume[sym] = day_volume

        self._latest_quotes[sym] = quote
        _, active_pairs = self._collect_all_subscriptions()
        updated_bars: dict[tuple[str, str], BarModel] = {}

        for p_sym, p_iv in active_pairs:
            if p_sym != sym:
                continue
            seed_bar = self._latest_bars.get((p_sym, p_iv))
            if seed_bar is None:
                try:
                    cached, _ = self.bar_store.read_cached_bars(p_sym, p_iv, session_mode="eth", limit=1)
                    if cached:
                        seed_bar = cached[-1]
                        self._latest_bars[(p_sym, p_iv)] = seed_bar
                except Exception:
                    seed_bar = None
            if seed_bar is None or quote.price is None:
                continue
            next_bar = apply_tick_to_bar(
                seed_bar,
                symbol=p_sym,
                interval=p_iv,
                price=quote.price,
                tick_ts=tick_ts,
                volume_delta=volume_delta,
            )
            if next_bar is not None:
                self._latest_bars[(p_sym, p_iv)] = next_bar
                updated_bars[(p_sym, p_iv)] = next_bar

        now = time.monotonic()
        last_sent = self._last_sent_at.get(sym, 0.0)
        if self.throttle_sec <= 0 or (now - last_sent) >= self.throttle_sec:
            self._dirty_symbols.discard(sym)
            self._last_sent_at[sym] = now
            await self._broadcast_symbol_update(sym, quote=quote, bars_to_send=updated_bars)
        else:
            self._dirty_symbols.add(sym)

    async def _flush_loop(self) -> None:
        while not self._stop_event.is_set():
            try:
                await asyncio.wait_for(self._stop_event.wait(), timeout=self.flush_interval_sec)
                break
            except asyncio.TimeoutError:
                pass

            if not self._dirty_symbols:
                continue

            now = time.monotonic()
            ready = [
                sym
                for sym in list(self._dirty_symbols)
                if (now - self._last_sent_at.get(sym, 0.0)) >= self.throttle_sec
            ]
            if not ready:
                continue

            _, active_pairs = self._collect_all_subscriptions()
            for sym in ready:
                self._dirty_symbols.discard(sym)
                self._last_sent_at[sym] = now
                quote = self._latest_quotes.get(sym)
                bars_to_send = {
                    (p_sym, p_iv): self._latest_bars[(p_sym, p_iv)]
                    for (p_sym, p_iv) in active_pairs
                    if p_sym == sym and (p_sym, p_iv) in self._latest_bars
                }
                await self._broadcast_symbol_update(sym, quote=quote, bars_to_send=bars_to_send)

    async def _sync_bars_once(self) -> None:
        """低频校准：在 Yahoo WS 正常时周期拉取完整 OHLCV 与缺失标的快照。"""
        if not self._clients:
            return
        all_symbols, active_pairs = self._collect_all_subscriptions()
        if not all_symbols and not active_pairs:
            return

        sem = asyncio.Semaphore(4)
        missing_quotes = [s for s in sorted(all_symbols)[:20] if s not in self._latest_quotes]

        async def _sync_quote(sym: str) -> None:
            async with sem:
                try:
                    q = await self.provider.fetch_quote(sym)
                    self._latest_quotes[sym] = q
                    await self._broadcast_symbol_update(sym, quote=q, bars_to_send={})
                except Exception as exc:
                    logger.debug("低频补全报价失败 %s: %s", sym, exc)

        async def _sync_bar(sym: str, iv: str) -> None:
            async with sem:
                try:
                    resp = await self.bar_store.get_bars(sym, interval=iv, session_mode="eth", limit=2, refresh=True)
                    if not resp.bars:
                        return
                    fetched_bar = resp.bars[-1]
                    cur_bar = self._latest_bars.get((sym, iv))
                    if cur_bar is None or fetched_bar.ts >= cur_bar.ts:
                        self._latest_bars[(sym, iv)] = fetched_bar
                        await self._broadcast_symbol_update(sym, quote=None, bars_to_send={(sym, iv): fetched_bar})
                except Exception as exc:
                    logger.debug("低频校准 K 线失败 %s %s: %s", sym, iv, exc)

        tasks = [_sync_quote(s) for s in missing_quotes] + [
            _sync_bar(sym, iv) for sym, iv in list(active_pairs)[:8]
        ]
        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)

    async def _tick_once(self) -> None:
        """轮询兜底：当未启用 Yahoo WS 或长连接断开时并发拉取最新报价与 K 线。"""
        if not self._clients:
            return

        all_symbols, active_pairs = self._collect_all_subscriptions()
        if not all_symbols:
            return

        sem = asyncio.Semaphore(4)
        quote_map: dict[str, dict[str, Any]] = {}
        bar_map: dict[tuple[str, str], dict[str, Any]] = {}

        async def _fetch_q(sym: str) -> None:
            async with sem:
                try:
                    quote = await self.provider.fetch_quote(sym)
                    self._latest_quotes[sym] = quote
                    quote_map[sym] = quote.model_dump()
                except Exception as exc:
                    logger.debug("实时报价拉取失败 %s: %s", sym, exc)

        async def _fetch_b(sym: str, iv: str) -> None:
            async with sem:
                try:
                    resp = await self.bar_store.get_bars(sym, interval=iv, session_mode="eth", limit=2, refresh=True)
                    if resp.bars:
                        latest = resp.bars[-1]
                        self._latest_bars[(sym, iv)] = latest
                        bar_map[(sym, iv)] = latest.model_dump()
                except Exception as exc:
                    logger.debug("实时 Bar 拉取失败 %s %s: %s", sym, iv, exc)

        await asyncio.gather(
            *([_fetch_q(sym) for sym in list(all_symbols)[:20]] + [_fetch_b(sym, iv) for sym, iv in list(active_pairs)[:6]]),
            return_exceptions=True,
        )

        dead_clients: list[WebSocket] = []
        for ws, state in list(self._clients.items()):
            for sym in state["symbols"]:
                if sym in quote_map:
                    ok = await self._broadcast_payload(ws, {"type": "quote", "data": quote_map[sym]})
                    if not ok:
                        dead_clients.append(ws)
                        break
            if ws in dead_clients:
                continue
            panes = state.get("active_panes") or (
                [(state["active_symbol"], state.get("interval", "5m"))] if state.get("active_symbol") else []
            )
            for sym, iv in panes:
                if (sym, iv) in bar_map:
                    ok = await self._broadcast_payload(
                        ws,
                        {
                            "type": "bar",
                            "symbol": sym,
                            "interval": iv,
                            "bar": bar_map[(sym, iv)],
                        },
                    )
                    if not ok:
                        dead_clients.append(ws)
                        break

        for ws in dead_clients:
            self.unregister(ws)

    async def _run_loop(self) -> None:
        last_bar_sync = 0.0
        while not self._stop_event.is_set():
            try:
                now = time.monotonic()
                if self.enable_yahoo_ws and self._yahoo_client is not None:
                    if (
                        self._reconnecting_since is not None
                        and (now - self._reconnecting_since) >= self.reconnect_grace_sec
                    ):
                        if self._stream_mode != "polling":
                            self._stream_mode = "polling"
                            await self.broadcast_all(self._build_status_payload())
                        await self._tick_once()
                        wait_timeout = self.poll_interval_sec
                    elif self._stream_mode == "live":
                        if (now - last_bar_sync) >= self.bar_sync_interval_sec:
                            await self._sync_bars_once()
                            last_bar_sync = time.monotonic()
                        wait_timeout = min(self.poll_interval_sec, 2)
                    else:
                        wait_timeout = 1
                else:
                    if self._stream_mode != "polling":
                        self._stream_mode = "polling"
                        await self.broadcast_all(self._build_status_payload())
                    await self._tick_once()
                    wait_timeout = self.poll_interval_sec
            except Exception as exc:
                logger.debug("WebSocket 广播循环异常: %s", exc)
                wait_timeout = self.poll_interval_sec

            try:
                await asyncio.wait_for(self._stop_event.wait(), timeout=wait_timeout)
            except asyncio.TimeoutError:
                continue
