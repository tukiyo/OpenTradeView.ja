"""后台定时增量归档与保留期清理服务（复用 PeriodicTask 基类）。"""

import asyncio
import logging
import time

from app.core.periodic import PeriodicTask
from app.core.timeframes import INCREMENTAL_PERIOD_MAP
from app.db import get_db
from app.services.bar_store import BarStoreService

logger = logging.getLogger("openview.archiver")
ARCHIVE_INTERVALS = ("1m", "5m", "15m", "1h", "1d")


class BackgroundArchiver(PeriodicTask):
    task_name = "openview-archiver"

    def __init__(
        self,
        bar_store: BarStoreService,
        interval_sec: int = 300,
        db_path: str | None = None,
        batch_size: int = 15,
    ) -> None:
        super().__init__()
        self.bar_store = bar_store
        self.interval_sec = max(60, interval_sec)
        self.db_path = db_path
        self.batch_size = max(1, batch_size)
        self._cursor = 0
        self.last_run_at: int = 0
        self.last_archived_bars: int = 0
        self.last_pruned_bars: int = 0

    def _get_watchlist_symbols(self) -> list[str]:
        with get_db(self.db_path) as conn:
            rows = conn.execute("SELECT symbol FROM watchlist ORDER BY sort_order ASC, added_at ASC").fetchall()
        return [str(r["symbol"]) for r in rows]

    def _next_batch(self, symbols: list[str]) -> list[str]:
        n = len(symbols)
        if n <= self.batch_size:
            self._cursor = 0
            return symbols
        start = self._cursor % n
        batch = [symbols[(start + i) % n] for i in range(self.batch_size)]
        self._cursor = (start + self.batch_size) % n
        return batch

    async def run_once(self) -> int:
        symbols = self._next_batch(await asyncio.to_thread(self._get_watchlist_symbols))
        total_saved = 0
        for sym in symbols:
            if self._stop_event.is_set():
                break
            for iv in ARCHIVE_INTERVALS:
                if self._stop_event.is_set():
                    break
                try:
                    bars = await self.bar_store.provider.fetch_bars(sym, iv, period=INCREMENTAL_PERIOD_MAP.get(iv, "1mo"))
                    if bars:
                        total_saved += await asyncio.to_thread(self.bar_store.save_bars, sym, iv, bars)
                except Exception as exc:
                    logger.debug("归档 %s %s 跳过: %s", sym, iv, exc)
                await asyncio.sleep(0.35)
        self.last_archived_bars = total_saved
        self.last_pruned_bars = await asyncio.to_thread(self.bar_store.prune_old_bars)
        return total_saved

    async def _run_loop(self) -> None:
        if await self._sleep_or_stop(10):
            return
        while not self._stop_event.is_set():
            try:
                await self.run_once()
                self.last_run_at = int(time.time())
            except Exception as exc:
                logger.warning("后台归档周期异常: %s", exc)
            if await self._sleep_or_stop(self.interval_sec):
                break
