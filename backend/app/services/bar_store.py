"""SQLite 本地 K 线持久化缓存、历史分页与保留期清理服务。"""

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

# 自动滚动保留天数（None 表示永久保留），防止高频分钟库长期膨胀
RETENTION_DAYS_BY_INTERVAL: dict[str, int | None] = {
    "1m": 180,
    "2m": 180,
    "3m": 180,
    "5m": 730,
    "10m": 730,
    "15m": 730,
    "30m": 730,
    "1h": None,
    "2h": None,
    "4h": None,
    "6h": None,
    "12h": None,
    "1d": None,
    "1wk": None,
    "1mo": None,
}

_NON_US_EQUITY_SUFFIXES = (".HK", ".SS", ".SZ", ".TW", ".TWO", ".KS", ".KQ", ".T")


def _is_us_rth_filterable(symbol: str, interval: str) -> bool:
    """仅纯美股盘中周期适用美股 RTH 常规盘过滤，排除指数与亚洲/港A台股。"""
    if interval in ("1d", "1wk", "1mo"):
        return False
    sym = symbol.strip().upper()
    if sym.startswith("^") or sym.endswith(_NON_US_EQUITY_SUFFIXES):
        return False
    return detect_market_type(sym) == "us_equity"


class BarStoreService:
    """负责本地 SQLite K 线读写、单标的并发锁防重、历史分页、保留期清理与 RTH/ETH 过滤。"""

    def __init__(self, provider: MarketDataProvider, db_path: str | None = None) -> None:
        self.provider = provider
        self.db_path = db_path
        self._locks: dict[str, asyncio.Lock] = {}
        self._backfilled_keys: set[tuple[str, str]] = set()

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

    def prune_old_bars(self, now_ts: int | None = None) -> int:
        """按周期策略清理超期高频分钟数据，保留 1h 及以上全部历史。"""
        ref_ts = int(now_ts if now_ts is not None else time.time())
        total_deleted = 0
        with get_db(self.db_path) as conn:
            for interval, days in RETENTION_DAYS_BY_INTERVAL.items():
                if days is None:
                    continue
                cutoff_ts = ref_ts - days * 86400
                cur = conn.execute(
                    "DELETE FROM bars WHERE interval = ? AND ts < ?",
                    (interval, cutoff_ts),
                )
                if cur.rowcount and cur.rowcount > 0:
                    total_deleted += int(cur.rowcount)
        return total_deleted

    def read_cached_page(
        self,
        symbol: str,
        interval: str,
        session_mode: Literal["eth", "rth"] = "eth",
        limit: int = 800,
        before_ts: int | None = None,
    ) -> tuple[list[BarModel], int, bool]:
        """按游标分页读取缓存 K 线并返回 (bars升序, last_updated, has_more_local)。"""
        sym = symbol.strip().upper()
        filter_rth = session_mode == "rth" and _is_us_rth_filterable(sym, interval)

        clauses = ["symbol = ?", "interval = ?"]
        params: list[object] = [sym, interval]
        if filter_rth:
            clauses.append("session = 'regular'")
        if before_ts is not None:
            clauses.append("ts < ?")
            params.append(int(before_ts))

        where_sql = " AND ".join(clauses)
        query_params = tuple(params + [limit + 1])

        with get_db(self.db_path) as conn:
            meta_row = conn.execute(
                "SELECT MAX(updated_at) AS last_updated FROM bars WHERE symbol = ? AND interval = ?",
                (sym, interval),
            ).fetchone()
            last_updated = int(meta_row["last_updated"]) if meta_row and meta_row["last_updated"] else 0

            rows = conn.execute(
                f"""
                SELECT ts, open, high, low, close, volume, session, trade_date
                FROM bars
                WHERE {where_sql}
                ORDER BY ts DESC
                LIMIT ?
                """,
                query_params,
            ).fetchall()

        has_more_local = len(rows) > limit
        page_rows = rows[:limit]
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
            for r in reversed(page_rows)
        ]
        return bars, last_updated, has_more_local

    def read_cached_bars(
        self,
        symbol: str,
        interval: str,
        session_mode: Literal["eth", "rth"] = "eth",
        limit: int = 800,
    ) -> tuple[list[BarModel], int]:
        bars, last_updated, _ = self.read_cached_page(
            symbol=symbol,
            interval=interval,
            session_mode=session_mode,
            limit=limit,
            before_ts=None,
        )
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
        before_ts: int | None = None,
        refresh: bool = False,
    ) -> BarsResponse:
        sym = symbol.strip().upper()
        market_type = detect_market_type(sym)
        key = (sym, interval)

        if before_ts is not None:
            cached_bars, _, has_more_local = self.read_cached_page(
                sym, interval, session_mode=session_mode, limit=limit, before_ts=before_ts
            )
            cache_hit = True
            if len(cached_bars) < limit and key not in self._backfilled_keys:
                lock = self._get_lock(f"{sym}:{interval}:deep")
                async with lock:
                    cached_bars, _, has_more_local = self.read_cached_page(
                        sym, interval, session_mode=session_mode, limit=limit, before_ts=before_ts
                    )
                    if len(cached_bars) < limit and key not in self._backfilled_keys:
                        self._backfilled_keys.add(key)
                        try:
                            fetched = await self.provider.fetch_bars_deep_history(sym, interval)
                            if fetched:
                                self.save_bars(sym, interval, fetched)
                                cached_bars, _, has_more_local = self.read_cached_page(
                                    sym,
                                    interval,
                                    session_mode=session_mode,
                                    limit=limit,
                                    before_ts=before_ts,
                                )
                                cache_hit = False
                        except Exception:
                            # 深度回补失败时保留已有本地历史，不中断前端查看
                            pass
            return BarsResponse(
                symbol=sym,
                interval=interval,
                session_mode=session_mode,
                market_type=market_type,
                cache_hit=cache_hit,
                has_more=has_more_local,
                bars=cached_bars,
            )

        cached_bars, last_updated, has_more_local = self.read_cached_page(
            sym, interval, session_mode=session_mode, limit=limit, before_ts=None
        )
        ttl = TTL_BY_INTERVAL.get(interval, 60)
        is_stale = refresh or not cached_bars or (time.time() - last_updated > ttl)

        cache_hit = bool(cached_bars) and not is_stale
        if is_stale:
            lock = self._get_lock(f"{sym}:{interval}")
            async with lock:
                cached_bars, last_updated, has_more_local = self.read_cached_page(
                    sym, interval, session_mode=session_mode, limit=limit, before_ts=None
                )
                still_stale = refresh or not cached_bars or (time.time() - last_updated > ttl)
                if still_stale:
                    period = self._select_incremental_period(interval, has_cache=bool(cached_bars))
                    try:
                        fetched = await self.provider.fetch_bars(sym, interval, period=period)
                        if fetched:
                            self.save_bars(sym, interval, fetched)
                            cached_bars, _, has_more_local = self.read_cached_page(
                                sym, interval, session_mode=session_mode, limit=limit, before_ts=None
                            )
                            cache_hit = False
                    except Exception:
                        if not cached_bars:
                            raise

        has_more = has_more_local or (key not in self._backfilled_keys)
        return BarsResponse(
            symbol=sym,
            interval=interval,
            session_mode=session_mode,
            market_type=market_type,
            cache_hit=cache_hit,
            has_more=has_more,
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
