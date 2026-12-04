"""美股 24/5（Blue Ocean ATS）夜盘历史 K 线回补适配器。

Yahoo Finance 历史 REST 接口不返回美股 20:00–04:00 ET 夜盘 K 线。
本模块通过公开免鉴权的 Robinhood `bounds=24_5` 历史接口获取真实成交的
`session="overnight"` 且 `interpolated=False` 的夜盘柱，补充历史空窗。
"""

from __future__ import annotations

import logging
from datetime import datetime, time, timedelta, timezone
from typing import Any

from app.core.cache import TTLCache
from app.core.http_safe import get_http_client
from app.core.indicators import clean_float
from app.models import BarModel
from app.sessions import ET_TZ, is_us_equity_symbol

logger = logging.getLogger("openview.overnight")

ROBINHOOD_HISTORICALS_URL = "https://api.robinhood.com/marketdata/historicals/"
_RH_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept": "application/json",
}

# target_interval -> (rh_interval, default_span, deep_span, agg_bucket_sec)
OVERNIGHT_FETCH_SPECS: dict[str, tuple[str, str, str, int | None]] = {
    "1m": ("15second", "hour", "hour", 60),
    "2m": ("15second", "hour", "hour", 120),
    "3m": ("15second", "hour", "hour", 180),
    "5m": ("5minute", "day", "week", None),
    "10m": ("10minute", "day", "week", None),
    "15m": ("5minute", "day", "week", 900),
    "30m": ("30minute", "week", "month", None),
    "1h": ("hour", "week", "3month", None),
    "2h": ("hour", "week", "3month", 7200),
    "4h": ("hour", "week", "3month", 14400),
    "6h": ("hour", "week", "3month", 21600),
    "12h": ("hour", "week", "3month", 43200),
}

_RAW_CACHE: TTLCache[tuple[str, str, str], list[BarModel]] = TTLCache(maxsize=512, default_ttl=45.0)


def to_robinhood_symbol(symbol: str) -> str:
    """将 Yahoo/OpenView 标的代码转为 Robinhood 格式（例如 BRK-B -> BRK.B）。"""
    return symbol.strip().upper().replace("-", ".")


def overnight_trade_date(ts_utc: int) -> str:
    """计算夜盘所属的美东交易日（20:00 ET 及之后归属次日）。"""
    dt_et = datetime.fromtimestamp(ts_utc, tz=timezone.utc).astimezone(ET_TZ)
    if dt_et.time() >= time(20, 0):
        return (dt_et.date() + timedelta(days=1)).isoformat()
    return dt_et.date().isoformat()


def parse_robinhood_overnight_bars(
    raw_items: list[dict[str, Any]],
    align_step: int | None = None,
) -> list[BarModel]:
    """解析 Robinhood historicals 列表，仅保留真实成交的夜盘（overnight）K 线。"""
    if not raw_items:
        return []
    by_ts: dict[int, BarModel] = {}
    for item in raw_items:
        if not isinstance(item, dict):
            continue
        if item.get("session") != "overnight" or item.get("interpolated"):
            continue
        begins_at = item.get("begins_at")
        if not isinstance(begins_at, str) or not begins_at:
            continue
        try:
            ts_sec = int(datetime.fromisoformat(begins_at.replace("Z", "+00:00")).timestamp())
        except Exception:
            continue
        if align_step and align_step > 0:
            ts_sec -= ts_sec % align_step
        o = clean_float(item.get("open_price"))
        h = clean_float(item.get("high_price"))
        l = clean_float(item.get("low_price"))
        c = clean_float(item.get("close_price"))
        if o is None or h is None or l is None or c is None or o <= 0 or h <= 0 or l <= 0 or c <= 0:
            continue
        vol = max(0.0, clean_float(item.get("volume"), 0.0) or 0.0)
        by_ts[ts_sec] = BarModel(
            ts=ts_sec,
            open=o,
            high=max(o, h, l, c),
            low=min(o, h, l, c),
            close=c,
            volume=vol,
            session="overnight",
            trade_date=overnight_trade_date(ts_sec),
        )
    return [by_ts[ts] for ts in sorted(by_ts)]


def aggregate_overnight_bars(
    bars: list[BarModel],
    bucket_sec: int,
    offset: int = 0,
) -> list[BarModel]:
    """将细粒度真实夜盘柱聚合成目标周期夜盘柱，保留 session='overnight'。"""
    if not bars:
        return []
    ordered = sorted(bars, key=lambda b: b.ts)
    buckets: dict[int, list[BarModel]] = {}
    for bar in ordered:
        bucket_ts = ((bar.ts - offset) // bucket_sec) * bucket_sec + offset
        buckets.setdefault(bucket_ts, []).append(bar)
    result: list[BarModel] = []
    for bucket_ts in sorted(buckets):
        group = buckets[bucket_ts]
        result.append(
            BarModel(
                ts=bucket_ts,
                open=group[0].open,
                high=max(b.high for b in group),
                low=min(b.low for b in group),
                close=group[-1].close,
                volume=sum(b.volume for b in group),
                session="overnight",
                trade_date=overnight_trade_date(bucket_ts),
            )
        )
    return result


def merge_bars_with_overnight(primary_bars: list[BarModel], overnight_bars: list[BarModel]) -> list[BarModel]:
    """将夜盘历史补入主 K 线序列；相同时间戳优先保留主数据源。"""
    if not overnight_bars:
        return primary_bars
    if not primary_bars:
        return list(overnight_bars)
    by_ts: dict[int, BarModel] = {b.ts: b for b in overnight_bars}
    for bar in primary_bars:
        by_ts[bar.ts] = bar
    return [by_ts[ts] for ts in sorted(by_ts)]


async def fetch_overnight_batch_raw(
    symbols: list[str],
    rh_interval: str,
    span: str,
    chunk_size: int = 35,
) -> dict[str, list[BarModel]]:
    """分片批量拉取美股标的的 Robinhood 夜盘原始柱，单片失败不影响其余批次。"""
    clean_syms = list(dict.fromkeys(s.strip().upper() for s in symbols if s and is_us_equity_symbol(s)))
    if not clean_syms:
        return {}

    align_step = 300 if rh_interval == "5minute" else 600 if rh_interval == "10minute" else 1800 if rh_interval == "30minute" else 3600 if rh_interval == "hour" else None
    client = get_http_client()
    out: dict[str, list[BarModel]] = {}

    for i in range(0, len(clean_syms), max(1, chunk_size)):
        chunk = clean_syms[i : i + max(1, chunk_size)]
        rh_to_orig = {to_robinhood_symbol(s): s for s in chunk}
        rh_list = list(rh_to_orig.keys())
        try:
            resp = await client.get(
                ROBINHOOD_HISTORICALS_URL,
                params={
                    "symbols": ",".join(rh_list),
                    "interval": rh_interval,
                    "span": span,
                    "bounds": "24_5",
                },
                headers=_RH_HEADERS,
                timeout=12.0,
            )
            if resp.status_code != 200:
                logger.debug("夜盘批量拉取非 200 (%s/%s): HTTP %s", rh_interval, span, resp.status_code)
                continue
            payload = resp.json()
            results = payload.get("results") if isinstance(payload, dict) else None
            if not isinstance(results, list):
                continue
            for rh_sym, item in zip(rh_list, results):
                if not isinstance(item, dict):
                    continue
                item_sym = str(item.get("symbol") or rh_sym).strip().upper()
                orig_sym = rh_to_orig.get(item_sym) or rh_to_orig.get(rh_sym)
                if not orig_sym:
                    continue
                bars = parse_robinhood_overnight_bars(item.get("historicals") or [], align_step=align_step)
                out[orig_sym] = bars
                _RAW_CACHE.set((orig_sym, rh_interval, span), bars)
        except Exception as exc:
            logger.debug("夜盘批量拉取异常 (%s/%s): %s", rh_interval, span, exc)
    return out


async def fetch_symbol_overnight_bars(
    symbol: str,
    interval: str,
    deep: bool = False,
    align_offset: int = 0,
) -> list[BarModel]:
    """拉取单个美股标的在指定周期下的历史夜盘 K 线。"""
    sym = symbol.strip().upper()
    if not is_us_equity_symbol(sym):
        return []
    spec = OVERNIGHT_FETCH_SPECS.get(interval)
    if spec is None:
        return []

    rh_interval, default_span, deep_span, agg_bucket_sec = spec
    span = deep_span if deep else default_span
    cache_key = (sym, rh_interval, span)
    raw_bars = _RAW_CACHE.get(cache_key)
    if raw_bars is None:
        fetched = await fetch_overnight_batch_raw([sym], rh_interval=rh_interval, span=span, chunk_size=1)
        raw_bars = fetched.get(sym, [])
        _RAW_CACHE.set(cache_key, raw_bars)

    if not raw_bars:
        return []
    if agg_bucket_sec is not None:
        return aggregate_overnight_bars(raw_bars, agg_bucket_sec, offset=align_offset)
    return raw_bars


async def fetch_watchlist_overnight_entries(
    symbols: list[str],
    full_history: bool = False,
) -> list[tuple[str, str, BarModel]]:
    """批量拉取美股自选全量夜盘历史，并派生全周期待落库条目。"""
    us_syms = [s.strip().upper() for s in symbols if s and is_us_equity_symbol(s)]
    if not us_syms:
        return []

    batch_jobs: list[tuple[str, str, list[tuple[str, int | None]]]] = [
        ("15second", "hour", [("1m", 60), ("2m", 120), ("3m", 180)]),
        ("5minute", "week" if full_history else "day", [("5m", None), ("15m", 900)]),
        ("10minute", "week" if full_history else "day", [("10m", None)]),
        ("30minute", "month" if full_history else "week", [("30m", None)]),
        ("hour", "month" if full_history else "week", [("1h", None)]),
    ]

    entries: list[tuple[str, str, BarModel]] = []
    for rh_interval, span, targets in batch_jobs:
        raw_map = await fetch_overnight_batch_raw(us_syms, rh_interval=rh_interval, span=span)
        for sym, raw_bars in raw_map.items():
            if not raw_bars:
                continue
            for target_iv, bucket_sec in targets:
                bars = aggregate_overnight_bars(raw_bars, bucket_sec) if bucket_sec else raw_bars
                for bar in bars:
                    entries.append((sym, target_iv, bar))
    return entries
