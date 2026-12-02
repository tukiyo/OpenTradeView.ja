"""实时报价与当前 K 线增量 WebSocket 广播服务。"""

import asyncio
import logging
from typing import Any

from fastapi import WebSocket

from app.providers.base import MarketDataProvider
from app.services.bar_store import BarStoreService

logger = logging.getLogger("openview.streamer")


class QuoteStreamer:
    """管理 WebSocket 客户端订阅并定时推送最新报价与当前 Bar。"""

    def __init__(
        self,
        provider: MarketDataProvider,
        bar_store: BarStoreService,
        poll_interval_sec: int = 5,
    ) -> None:
        self.provider = provider
        self.bar_store = bar_store
        self.poll_interval_sec = max(2, poll_interval_sec)
        self._clients: dict[WebSocket, dict[str, Any]] = {}
        self._task: asyncio.Task[None] | None = None
        self._stop_event = asyncio.Event()

    def start(self) -> None:
        if self._task is None or self._task.done():
            self._stop_event.clear()
            self._task = asyncio.create_task(self._run_loop(), name="openview-streamer")

    async def stop(self) -> None:
        self._stop_event.set()
        if self._task and not self._task.done():
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass

    async def register(self, ws: WebSocket) -> None:
        await ws.accept()
        self._clients[ws] = {"symbols": set(), "active_symbol": None, "interval": "5m"}

    def unregister(self, ws: WebSocket) -> None:
        self._clients.pop(ws, None)

    def update_subscription(
        self,
        ws: WebSocket,
        symbols: list[str],
        active_symbol: str | None = None,
        interval: str | None = None,
    ) -> None:
        state = self._clients.get(ws)
        if state is None:
            return
        state["symbols"] = {s.strip().upper() for s in symbols if s.strip()}
        if active_symbol:
            state["active_symbol"] = active_symbol.strip().upper()
            state["symbols"].add(state["active_symbol"])
        if interval:
            state["interval"] = interval

    async def _broadcast_payload(self, ws: WebSocket, payload: dict[str, Any]) -> bool:
        try:
            await ws.send_json(payload)
            return True
        except Exception:
            return False

    async def broadcast_all(self, payload: dict[str, Any]) -> None:
        """向全部在线 WebSocket 客户端广播消息（用于告警实时弹窗）。"""
        dead: list[WebSocket] = []
        for ws in list(self._clients.keys()):
            ok = await self._broadcast_payload(ws, payload)
            if not ok:
                dead.append(ws)
        for ws in dead:
            self.unregister(ws)

    async def _tick_once(self) -> None:
        if not self._clients:
            return

        all_symbols: set[str] = set()
        active_pairs: set[tuple[str, str]] = set()
        for state in list(self._clients.values()):
            all_symbols.update(state["symbols"])
            if state.get("active_symbol"):
                active_pairs.add((state["active_symbol"], state.get("interval", "5m")))

        if not all_symbols:
            return

        # 限制单轮并发拉取，防止 429
        quote_map: dict[str, dict[str, Any]] = {}
        for sym in list(all_symbols)[:20]:
            try:
                quote = await self.provider.fetch_quote(sym)
                quote_map[sym] = quote.model_dump()
            except Exception as exc:
                logger.debug("实时报价拉取失败 %s: %s", sym, exc)

        bar_map: dict[tuple[str, str], dict[str, Any]] = {}
        for sym, iv in list(active_pairs)[:6]:
            try:
                resp = await self.bar_store.get_bars(sym, interval=iv, session_mode="eth", limit=2, refresh=True)
                if resp.bars:
                    bar_map[(sym, iv)] = resp.bars[-1].model_dump()
            except Exception as exc:
                logger.debug("实时 Bar 拉取失败 %s %s: %s", sym, iv, exc)

        dead_clients: list[WebSocket] = []
        for ws, state in list(self._clients.items()):
            for sym in state["symbols"]:
                if sym in quote_map:
                    ok = await self._broadcast_payload(ws, {"type": "quote", "data": quote_map[sym]})
                    if not ok:
                        dead_clients.append(ws)
                        break
            active_sym = state.get("active_symbol")
            iv = state.get("interval", "5m")
            if active_sym and (active_sym, iv) in bar_map and ws not in dead_clients:
                ok = await self._broadcast_payload(
                    ws,
                    {
                        "type": "bar",
                        "symbol": active_sym,
                        "interval": iv,
                        "bar": bar_map[(active_sym, iv)],
                    },
                )
                if not ok:
                    dead_clients.append(ws)

        for ws in dead_clients:
            self.unregister(ws)

    async def _run_loop(self) -> None:
        while not self._stop_event.is_set():
            try:
                await self._tick_once()
            except Exception as exc:
                logger.debug("WebSocket 广播循环异常: %s", exc)
            try:
                await asyncio.wait_for(self._stop_event.wait(), timeout=self.poll_interval_sec)
            except asyncio.TimeoutError:
                continue
