"""SQLite 本地 K 线持久化缓存与增量拉取服务。"""

import asyncio
import time
from typing import Literal

from app.db import get_db
from app.models import BarModel, BarsResponse
from app.providers.base import MarketDataProvider
from app.sessions import detect_market_type

TTL_BY_INTERVAL: dict[str, int] = {
    "1m": 20,
    "2m": 30,
    "3m": 30,
    "5m": 30,
    "10m": 45,
    "15m": 60,
    "30m": 120,
    "1h": 180,
    "2h": 240,
    "4h": 300,
    "6h": 300,
    "12h": 600,
    "1d": 600,
    "1wk": 1800,
    "1mo": 3600,
}


class BarStoreService:
    """负责本地 SQLite K 线读写、单标的并发锁防重与 RTH/ETH 时段过滤。"""

    def __init__(self, provider: MarketDataProvider, db_path: str | None = None) -> None:
        self.provider = provider
        self.db_path = db_path
        self._locks: dict[str, asyncio.Lock] = {}

    def _get_lock(self, key: str) -> asyncio.Lock:
        lock = self._locks.get(key)
        if lock is None:
            lock = asyncio.Lock()
            self._locks[key] = lock
        return lock

    def save_bars(self, symbol: str, interval: str, bars: list[BarModel]) -> int:
        if not bars:
            return 0
        sym = symbol.strip().upper()
        now_ts = int(time.time())
        rows = [
            (
                sym,
                interval,
                bar.ts,
                bar.open,
                bar.high,
                bar.low,
                bar.close,
                bar.volume,
                bar.session,
                bar.trade_date,
                now_ts,
            )
            for bar in bars
        ]
        with get_db(self.db_path) as conn:
            conn.executemany(
                """
                INSERT OR REPLACE INTO bars
                (symbol, interval, ts, open, high, low, close, volume, session, trade_date, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                rows,
            )
        return len(rows)

    def read_cached_bars(
        self,
        symbol: str,
        interval: str,
        session_mode: Literal["eth", "rth"] = "eth",
        limit: int = 800,
    ) -> tuple[list[BarModel], int]:
        sym = symbol.strip().upper()
        market_type = detect_market_type(sym)
        filter_rth = session_mode == "rth" and market_type == "us_equity" and interval not in ("1d", "1wk", "1mo")

        with get_db(self.db_path) as conn:
            meta_row = conn.execute(
                "SELECT MAX(updated_at) AS last_updated FROM bars WHERE symbol = ? AND interval = ?",
                (sym, interval),
            ).fetchone()
            last_updated = int(meta_row["last_updated"]) if meta_row and meta_row["last_updated"] else 0

            if filter_rth:
                rows = conn.execute(
                    """
                    SELECT ts, open, high, low, close, volume, session, trade_date
                    FROM bars
                    WHERE symbol = ? AND interval = ? AND session = 'regular'
                    ORDER BY ts DESC
                    LIMIT ?
                    """,
                    (sym, interval, limit),
                ).fetchall()
            else:
                rows = conn.execute(
                    """
                    SELECT ts, open, high, low, close, volume, session, trade_date
                    FROM bars
                    WHERE symbol = ? AND interval = ?
                    ORDER BY ts DESC
                    LIMIT ?
                    """,
                    (sym, interval, limit),
                ).fetchall()

        bars = [
            BarModel(
                ts=int(r["ts"]),
                open=float(r["open"]),
                high=float(r["high"]),
                low=float(r["low"]),
                close=float(r["close"]),
                volume=float(r["volume"]),
                session=str(r["session"]),
                trade_date=str(r["trade_date"]),
            )
            for r in reversed(rows)
        ]
        return bars, last_updated

    def _select_incremental_period(self, interval: str, has_cache: bool) -> str | None:
        if not has_cache:
            return None
        # 已有本地缓存时仅拉取最近窗口做增量合并，减轻 Yahoo 负载并保留更早历史
        if interval in ("1m", "3m"):
            return "5d"
        if interval in ("2m", "5m", "10m", "15m", "30m"):
            return "5d"
        if interval in ("1h", "2h", "4h", "6h", "12h"):
            return "1mo"
        if interval == "1d":
            return "3mo"
        return "1y"

    async def get_bars(
        self,
        symbol: str,
        interval: str = "5m",
        session_mode: Literal["eth", "rth"] = "eth",
        limit: int = 800,
        refresh: bool = False,
    ) -> BarsResponse:
        sym = symbol.strip().upper()
        market_type = detect_market_type(sym)
        cached_bars, last_updated = self.read_cached_bars(sym, interval, session_mode=session_mode, limit=limit)
        ttl = TTL_BY_INTERVAL.get(interval, 60)
        is_stale = refresh or not cached_bars or (time.time() - last_updated > ttl)

        cache_hit = bool(cached_bars) and not is_stale
        if is_stale:
            lock = self._get_lock(f"{sym}:{interval}")
            async with lock:
                # 双重检查避免并发重复拉取同一标的
                cached_bars, last_updated = self.read_cached_bars(sym, interval, session_mode=session_mode, limit=limit)
                still_stale = refresh or not cached_bars or (time.time() - last_updated > ttl)
                if still_stale:
                    period = self._select_incremental_period(interval, has_cache=bool(cached_bars))
                    try:
                        fetched = await self.provider.fetch_bars(sym, interval, period=period)
                        if fetched:
                            self.save_bars(sym, interval, fetched)
                            cached_bars, _ = self.read_cached_bars(sym, interval, session_mode=session_mode, limit=limit)
                            cache_hit = False
                    except Exception:
                        # 上游偶发限流/波动时回退已有本地历史缓存
                        if not cached_bars:
                            raise

        return BarsResponse(
            symbol=sym,
            interval=interval,
            session_mode=session_mode,
            market_type=market_type,
            cache_hit=cache_hit,
            bars=cached_bars,
        )

    def get_cache_stats(self) -> dict[str, int]:
        with get_db(self.db_path) as conn:
            row = conn.execute(
                """
                SELECT COUNT(*) AS total_bars,
                       COUNT(DISTINCT symbol) AS symbols_cached,
                       COALESCE(MAX(updated_at), 0) AS last_updated
                FROM bars
                """
            ).fetchone()
        return {
            "total_bars": int(row["total_bars"]) if row else 0,
            "symbols_cached": int(row["symbols_cached"]) if row else 0,
            "last_updated": int(row["last_updated"]) if row else 0,
        }
