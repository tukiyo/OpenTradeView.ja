"""米国株 24/5（Blue Ocean ATS）夜間取引の過去ローソク足バックフィルアダプター。

デュアルソース補完設計：
1. メイン高精度 1m ソース：TradingView 公開 `BOATS:<SYMBOL>` WebSocket ヒストリカル系列。
   過去複数日の夜間取引（20:00–03:59 ET）における厳密な 1 分足の実 OHLCV を提供（1 時間長制限なし）。
2. 中長期足およびフォールバックソース：Robinhood `bounds=24_5` 公開 REST API。7 日間の `5m/10m`、
   30 日間の `30m`、90 日間の `1h` の実夜間取引履歴を提供し、BOATS 障害時は `15s -> 1m` フォールバックを担う。
"""

from __future__ import annotations

import asyncio
import json
import logging
import random
import string
from datetime import datetime, time, timedelta, timezone
from typing import Any

from websockets.asyncio.client import connect as async_ws_connect

from app.core.cache import TTLCache
from app.core.http_safe import get_http_client
from app.core.indicators import clean_float
from app.models import BarModel
from app.sessions import ET_TZ, is_us_equity_symbol

logger = logging.getLogger("openview.overnight")

ROBINHOOD_HISTORICALS_URL = "https://api.robinhood.com/marketdata/historicals/"
TV_WS_URL = "wss://data.tradingview.com/socket.io/websocket"
_USER_AGENT = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)
_RH_HEADERS = {"User-Agent": _USER_AGENT, "Accept": "application/json"}
_TV_HEADERS = {"Origin": "https://www.tradingview.com", "User-Agent": _USER_AGENT}
_OVERNIGHT_ET_HOURS = frozenset({20, 21, 22, 23, 0, 1, 2, 3})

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
_BOATS_CACHE: TTLCache[tuple[str, int], list[BarModel]] = TTLCache(maxsize=512, default_ttl=45.0)


def to_robinhood_symbol(symbol: str) -> str:
    """Yahoo/OpenView 銘柄コードを Robinhood/BOATS のドット区切り形式へ変換する（例: BRK-B -> BRK.B）。"""
    return symbol.strip().upper().replace("-", ".")


def overnight_trade_date(ts_utc: int) -> str:
    """夜間取引が属する米国東部時間の取引日を算出する（20:00 ET 以降は翌日扱い）。"""
    dt_et = datetime.fromtimestamp(ts_utc, tz=timezone.utc).astimezone(ET_TZ)
    if dt_et.time() >= time(20, 0):
        return (dt_et.date() + timedelta(days=1)).isoformat()
    return dt_et.date().isoformat()


def _pack_tv_msg(func: str, args: list[Any]) -> str:
    msg = json.dumps({"m": func, "p": args}, separators=(",", ":"))
    return f"~m~{len(msg)}~m~{msg}"


def parse_tv_frames(raw: str) -> list[dict[str, Any]]:
    """TradingView Socket フレーム形式に従い複数 JSON ペイロードを分解する（ハートビート・非 JSON フレームはスキップ）。"""
    out: list[dict[str, Any]] = []
    idx = 0
    total_len = len(raw)
    while idx < total_len:
        if raw[idx : idx + 3] != "~m~":
            break
        sep = raw.find("~m~", idx + 3)
        if sep < 0:
            break
        try:
            frame_len = int(raw[idx + 3 : sep])
        except ValueError:
            break
        start = sep + 3
        payload = raw[start : start + frame_len]
        idx = start + frame_len
        if payload.startswith("{"):
            try:
                obj = json.loads(payload)
                if isinstance(obj, dict):
                    out.append(obj)
            except Exception:
                pass
    return out


def parse_boats_series_bars(raw_points: list[Any]) -> list[BarModel]:
    """BOATS:SYM の 1m ローソク足リストを解析し、正分揃いかつ米国株 20:00–03:59 ET の夜間取引バーのみ抽出する。"""
    if not raw_points:
        return []
    by_ts: dict[int, BarModel] = {}
    for pt in raw_points:
        vals = pt.get("v") if isinstance(pt, dict) else pt
        if not isinstance(vals, (list, tuple)) or len(vals) < 5:
            continue
        ts_raw = clean_float(vals[0])
        if ts_raw is None:
            continue
        ts_sec = int(ts_raw)
        if ts_sec % 60 != 0:
            continue
        dt_et = datetime.fromtimestamp(ts_sec, tz=timezone.utc).astimezone(ET_TZ)
        if dt_et.weekday() in (4, 5) and not (dt_et.weekday() == 4 and dt_et.hour < 4):
            continue
        if dt_et.hour not in _OVERNIGHT_ET_HOURS:
            continue
        o, h, l, c = (clean_float(vals[i]) for i in (1, 2, 3, 4))
        if o is None or h is None or l is None or c is None or o <= 0 or h <= 0 or l <= 0 or c <= 0:
            continue
        vol = max(0.0, (clean_float(vals[5], 0.0) if len(vals) > 5 else 0.0) or 0.0)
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


def parse_robinhood_overnight_bars(
    raw_items: list[dict[str, Any]],
    align_step: int | None = None,
) -> list[BarModel]:
    """Robinhood historicals リストを解析し、実約定のある夜間取引（overnight）ローソク足のみ抽出する。"""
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
    """細かい時間足の実夜間取引バーを目標時間足の夜間取引バーへ集計する（session='overnight' を保持）。"""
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
    """夜間取引履歴をメインのローソク足系列にマージする。同一タイムスタンプはメインソースを優先する。"""
    if not overnight_bars:
        return primary_bars
    if not primary_bars:
        return list(overnight_bars)
    by_ts: dict[int, BarModel] = {b.ts: b for b in overnight_bars}
    for bar in primary_bars:
        by_ts[bar.ts] = bar
    return [by_ts[ts] for ts in sorted(by_ts)]


async def _fetch_boats_chunk(chunk: list[str], count: int, sem: asyncio.Semaphore) -> dict[str, list[BarModel]]:
    results: dict[str, list[BarModel]] = {}
    async with sem:
        try:
            async with async_ws_connect(
                TV_WS_URL,
                additional_headers=_TV_HEADERS,
                open_timeout=10,
                max_size=8 * 1024 * 1024,
            ) as ws:
                await ws.send(_pack_tv_msg("set_auth_token", ["unauthorized_user_token"]))
                sid = "cs_" + "".join(random.choices(string.ascii_lowercase, k=10))
                await ws.send(_pack_tv_msg("chart_create_session", [sid, ""]))
                for idx, orig_sym in enumerate(chunk, 1):
                    tv_sym = to_robinhood_symbol(orig_sym)
                    sym_key, ser_key = f"sym_{idx}", f"s_{idx}"
                    spec_json = "=" + json.dumps(
                        {"symbol": f"BOATS:{tv_sym}", "adjustment": "splits", "session": "extended"},
                        separators=(",", ":"),
                    )
                    await ws.send(_pack_tv_msg("resolve_symbol", [sid, sym_key, spec_json]))
                    await ws.send(_pack_tv_msg("create_series", [sid, ser_key, ser_key, sym_key, "1", count, ""]))
                    bars: list[BarModel] | None = None
                    errored = False
                    for _ in range(30):
                        try:
                            raw = await asyncio.wait_for(ws.recv(), timeout=3.0)
                        except asyncio.TimeoutError:
                            break
                        if not isinstance(raw, str):
                            continue
                        if "~h~" in raw:
                            await ws.send(raw)
                            continue
                        for obj in parse_tv_frames(raw):
                            msg_type = obj.get("m")
                            if msg_type == "timescale_update":
                                p = obj.get("p")
                                if isinstance(p, list) and len(p) >= 2 and isinstance(p[1], dict) and ser_key in p[1]:
                                    series_data = p[1][ser_key]
                                    pts = series_data.get("s", []) if isinstance(series_data, dict) else []
                                    bars = parse_boats_series_bars(pts)
                                    break
                            elif msg_type in ("symbol_error", "series_error"):
                                errored = True
                                break
                        if bars is not None or errored:
                            break
                    try:
                        await ws.send(_pack_tv_msg("remove_series", [sid, ser_key]))
                    except Exception:
                        pass
                    if bars is not None:
                        results[orig_sym] = bars
        except Exception as exc:
            logger.debug("BOATS WS バッチ取得エラー (%s): %s", chunk[:3], exc)
    return results


async def fetch_boats_overnight_batch(
    symbols: list[str],
    count: int = 600,
    chunk_size: int = 8,
    concurrency: int = 4,
) -> dict[str, list[BarModel]]:
    """TradingView BOATS:SYM 経由で米国株のネイティブ 1m 夜間取引履歴を並列チャンク取得する（切断時 1 回リトライ）。"""
    clean_syms = list(dict.fromkeys(s.strip().upper() for s in symbols if s and is_us_equity_symbol(s)))
    if not clean_syms:
        return {}

    sem = asyncio.Semaphore(max(1, concurrency))
    chunks = [clean_syms[i : i + max(1, chunk_size)] for i in range(0, len(clean_syms), max(1, chunk_size))]
    batch_res = await asyncio.gather(*(_fetch_boats_chunk(c, count, sem) for c in chunks))
    merged: dict[str, list[BarModel]] = {}
    for part in batch_res:
        merged.update(part)

    missing = [s for s in clean_syms if s not in merged]
    if missing:
        retry_chunks = [missing[i : i + max(1, chunk_size)] for i in range(0, len(missing), max(1, chunk_size))]
        retry_res = await asyncio.gather(*(_fetch_boats_chunk(c, count, sem) for c in retry_chunks))
        for part in retry_res:
            merged.update(part)

    for sym, bars in merged.items():
        _BOATS_CACHE.set((sym, count), bars)
    return merged


async def fetch_overnight_batch_raw(
    symbols: list[str],
    rh_interval: str,
    span: str,
    chunk_size: int = 35,
) -> dict[str, list[BarModel]]:
    """米国株銘柄の Robinhood 夜間取引生バーをチャンク一括取得する（単一チャンクの失敗は他チャンクに影響しない）。"""
    clean_syms = list(dict.fromkeys(s.strip().upper() for s in symbols if s and is_us_equity_symbol(s)))
    if not clean_syms:
        return {}

    align_step = (
        300 if rh_interval == "5minute"
        else 600 if rh_interval == "10minute"
        else 1800 if rh_interval == "30minute"
        else 3600 if rh_interval == "hour"
        else None
    )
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
                logger.debug("夜間取引バッチ取得が HTTP 200 以外 (%s/%s): HTTP %s", rh_interval, span, resp.status_code)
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
            logger.debug("夜間取引バッチ取得エラー (%s/%s): %s", rh_interval, span, exc)
    return out


async def fetch_symbol_overnight_bars(
    symbol: str,
    interval: str,
    deep: bool = False,
    align_offset: int = 0,
) -> list[BarModel]:
    """単一米国株銘柄の指定時間足における夜間取引過去ローソク足を取得する（1m/2m/3m は BOATS ネイティブ 1m ソース優先）。"""
    sym = symbol.strip().upper()
    if not is_us_equity_symbol(sym):
        return []
    spec = OVERNIGHT_FETCH_SPECS.get(interval)
    if spec is None:
        return []

    if interval in ("1m", "2m", "3m"):
        count = 1500 if deep else 600
        boats_bars = _BOATS_CACHE.get((sym, count))
        if boats_bars is None:
            fetched_boats = await fetch_boats_overnight_batch([sym], count=count, chunk_size=1, concurrency=1)
            boats_bars = fetched_boats.get(sym, [])
        if boats_bars:
            if interval == "1m":
                return boats_bars
            return aggregate_overnight_bars(boats_bars, 120 if interval == "2m" else 180)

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
    """米国株ウォッチリスト全銘柄の夜間取引履歴を一括取得する：BOATS で直近複数日のネイティブ 1m を補完し、Robinhood で 7–30 日周期を補完。"""
    us_syms = list(dict.fromkeys(s.strip().upper() for s in symbols if s and is_us_equity_symbol(s)))
    if not us_syms:
        return []

    entries: list[tuple[str, str, BarModel]] = []
    boats_count = 1500 if full_history else 240
    boats_map = await fetch_boats_overnight_batch(us_syms, count=boats_count)
    boats_targets: list[tuple[str, int | None]] = [
        ("1m", None), ("2m", 120), ("3m", 180),
        ("5m", 300), ("10m", 600), ("15m", 900), ("30m", 1800), ("1h", 3600),
    ]
    for sym, bars_1m in boats_map.items():
        if not bars_1m:
            continue
        for target_iv, bucket_sec in boats_targets:
            out_bars = aggregate_overnight_bars(bars_1m, bucket_sec) if bucket_sec else bars_1m
            for bar in out_bars:
                entries.append((sym, target_iv, bar))

    batch_jobs: list[tuple[list[str], str, str, list[tuple[str, int | None]]]] = []
    missing_1m_syms = [s for s in us_syms if not boats_map.get(s)]
    if missing_1m_syms:
        batch_jobs.append((missing_1m_syms, "15second", "hour", [("1m", 60), ("2m", 120), ("3m", 180)]))

    if full_history:
        batch_jobs.extend([
            (us_syms, "5minute", "week", [("5m", None), ("15m", 900)]),
            (us_syms, "10minute", "week", [("10m", None)]),
            (us_syms, "30minute", "month", [("30m", None)]),
            (us_syms, "hour", "month", [("1h", None)]),
        ])
    else:
        batch_jobs.extend([
            (us_syms, "5minute", "day", [("5m", None), ("15m", 900)]),
            (us_syms, "10minute", "day", [("10m", None)]),
        ])

    for job_syms, rh_interval, span, targets in batch_jobs:
        raw_map = await fetch_overnight_batch_raw(job_syms, rh_interval=rh_interval, span=span)
        for sym, raw_bars in raw_map.items():
            if not raw_bars:
                continue
            for target_iv, bucket_sec in targets:
                out_bars = aggregate_overnight_bars(raw_bars, bucket_sec) if bucket_sec else raw_bars
                for bar in out_bars:
                    entries.append((sym, target_iv, bar))
    return entries
