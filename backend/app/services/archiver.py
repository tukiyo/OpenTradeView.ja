"""后台定时增量归档与保留期清理服务。

定期对自选股列表分批轮转拉取 1m/5m/15m/1h/1d 最新 K 线写入 SQLite，
并在每轮结束后按策略清理超期高频分钟数据，实现长期沉淀与体积封顶。
"""

import asyncio
import logging

from app.db import get_db
from app.services.bar_store import BarStoreService

logger = logging.getLogger("openview.archiver")

ARCHIVE_INTERVALS = ("1m", "5m", "15m", "1h", "1d")


class BackgroundArchiver:
    def __init__(
        self,
        bar_store: BarStoreService,
        interval_sec: int = 300,
        db_path: str | None = None,
        batch_size: int = 15,
    ) -> None:
        self.bar_store = bar_store
        self.interval_sec = max(60, interval_sec)
        self.db_path = db_path
        self.batch_size = max(1, batch_size)
        self._cursor = 0
        self._task: asyncio.Task[None] | None = None
        self._stop_event = asyncio.Event()
        self.last_run_at: int = 0
        self.last_archived_bars: int = 0
        self.last_pruned_bars: int = 0

    def start(self) -> None:
        if self._task is None or self._task.done():
            self._stop_event.clear()
            self._task = asyncio.create_task(self._run_loop(), name="openview-archiver")

    async def stop(self) -> None:
        self._stop_event.set()
        if self._task and not self._task.done():
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass

    def _get_watchlist_symbols(self) -> list[str]:
        with get_db(self.db_path) as conn:
            rows = conn.execute("SELECT symbol FROM watchlist ORDER BY sort_order ASC, added_at ASC").fetchall()
        return [str(r["symbol"]) for r in rows]

    def _next_batch(self, symbols: list[str]) -> list[str]:
        if not symbols:
            return []
        n = len(symbols)
        if n <= self.batch_size:
            self._cursor = 0
            return symbols
        start = self._cursor % n
        batch = [symbols[(start + i) % n] for i in range(self.batch_size)]
        self._cursor = (start + self.batch_size) % n
        return batch

    async def run_once(self) -> int:
        symbols = self._next_batch(self._get_watchlist_symbols())
        total_saved = 0
        for sym in symbols:
            if self._stop_event.is_set():
                break
            for iv in ARCHIVE_INTERVALS:
                if self._stop_event.is_set():
                    break
                try:
                    bars = await self.bar_store.provider.fetch_bars(
                        sym,
                        iv,
                        period="5d" if iv in ("1m", "5m", "15m") else ("1mo" if iv == "1h" else "3mo"),
                    )
                    total_saved += self.bar_store.save_bars(sym, iv, bars)
                except Exception as exc:
                    logger.debug("归档 %s %s 跳过: %s", sym, iv, exc)
                # 温和节流，避免连续高频打到 Yahoo 429
                await asyncio.sleep(0.35)
        self.last_archived_bars = total_saved
        self.last_pruned_bars = self.bar_store.prune_old_bars()
        return total_saved

    async def _run_loop(self) -> None:
        # 延迟几秒等服务就绪后开始首轮归档
        try:
            await asyncio.wait_for(self._stop_event.wait(), timeout=10)
            return
        except asyncio.TimeoutError:
            pass

        while not self._stop_event.is_set():
            try:
                import time

                await self.run_once()
                self.last_run_at = int(time.time())
            except Exception as exc:
                logger.warning("后台归档周期异常: %s", exc)
            try:
                await asyncio.wait_for(self._stop_event.wait(), timeout=self.interval_sec)
            except asyncio.TimeoutError:
                continue
