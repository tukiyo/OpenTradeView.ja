"""市场全景服务：大盘云图 Treemap、市场筛选器、财报分红日历与聚合新闻流。"""

import asyncio
import json
import math
import time
import uuid
from dataclasses import dataclass
from typing import Any

import pandas as pd
import yfinance as yf

from app.db import get_db
from app.models import (
    AggregatedNewsItemModel,
    AggregatedNewsResponse,
    CalendarDayGroupModel,
    CalendarEventItemModel,
    CalendarResponse,
    HeatmapItemModel,
    HeatmapPresetModel,
    HeatmapResponse,
    HeatmapSectorModel,
    ScreenerResponse,
    ScreenerRowModel,
)
from app.providers.base import MarketDataProvider
from app.providers.yahoo import YahooProvider


@dataclass(frozen=True)
class CoreSymbolMeta:
    symbol: str
    name: str
    sector: str
    market_cap_b: float  # 十亿美元参考市值（当行情缺少实时市值时兜底）
    pe_est: float | None
    tags: tuple[str, ...]


CORE_UNIVERSE: list[CoreSymbolMeta] = [
    # 半导体
    CoreSymbolMeta("NVDA", "NVIDIA Corp.", "半导体", 3450.0, 48.5, ("sp_core", "nasdaq_core")),
    CoreSymbolMeta("AVGO", "Broadcom Inc.", "半导体", 1080.0, 39.2, ("sp_core", "nasdaq_core")),
    CoreSymbolMeta("AMD", "Advanced Micro Devices", "半导体", 230.0, 36.8, ("sp_core", "nasdaq_core")),
    CoreSymbolMeta("QCOM", "Qualcomm Inc.", "半导体", 185.0, 18.4, ("sp_core", "nasdaq_core")),
    CoreSymbolMeta("TXN", "Texas Instruments", "半导体", 175.0, 31.2, ("sp_core", "nasdaq_core")),
    CoreSymbolMeta("AMAT", "Applied Materials", "半导体", 155.0, 21.6, ("sp_core", "nasdaq_core")),
    CoreSymbolMeta("MU", "Micron Technology", "半导体", 118.0, 22.4, ("sp_core", "nasdaq_core")),
    CoreSymbolMeta("INTC", "Intel Corp.", "半导体", 105.0, None, ("sp_core", "nasdaq_core")),
    # 软件与云
    CoreSymbolMeta("MSFT", "Microsoft Corp.", "软件与云", 3180.0, 35.1, ("sp_core", "nasdaq_core")),
    CoreSymbolMeta("ORCL", "Oracle Corp.", "软件与云", 480.0, 32.8, ("sp_core",)),
    CoreSymbolMeta("CRM", "Salesforce Inc.", "软件与云", 315.0, 34.0, ("sp_core",)),
    CoreSymbolMeta("ADBE", "Adobe Inc.", "软件与云", 215.0, 29.4, ("sp_core", "nasdaq_core")),
    CoreSymbolMeta("INTU", "Intuit Inc.", "软件与云", 180.0, 41.2, ("sp_core", "nasdaq_core")),
    CoreSymbolMeta("NOW", "ServiceNow Inc.", "软件与云", 205.0, 68.5, ("sp_core",)),
    CoreSymbolMeta("PANW", "Palo Alto Networks", "软件与云", 125.0, 52.0, ("sp_core", "nasdaq_core")),
    CoreSymbolMeta("PLTR", "Palantir Technologies", "软件与云", 165.0, 88.0, ("sp_core", "nasdaq_core")),
    # 互联网与平台
    CoreSymbolMeta("GOOGL", "Alphabet Inc.", "互联网平台", 2320.0, 24.5, ("sp_core", "nasdaq_core")),
    CoreSymbolMeta("META", "Meta Platforms Inc.", "互联网平台", 1540.0, 27.6, ("sp_core", "nasdaq_core")),
    CoreSymbolMeta("NFLX", "Netflix Inc.", "互联网平台", 385.0, 44.3, ("sp_core", "nasdaq_core")),
    CoreSymbolMeta("BKNG", "Booking Holdings", "互联网平台", 162.0, 30.1, ("sp_core", "nasdaq_core")),
    CoreSymbolMeta("UBER", "Uber Technologies", "互联网平台", 148.0, 28.4, ("sp_core",)),
    # 消费电子与硬件
    CoreSymbolMeta("AAPL", "Apple Inc.", "消费电子", 3620.0, 34.2, ("sp_core", "nasdaq_core")),
    CoreSymbolMeta("CSCO", "Cisco Systems", "消费电子", 235.0, 20.5, ("sp_core", "nasdaq_core")),
    CoreSymbolMeta("IBM", "IBM Corp.", "消费电子", 210.0, 24.1, ("sp_core",)),
    CoreSymbolMeta("ANET", "Arista Networks", "消费电子", 132.0, 45.6, ("sp_core",)),
    # 可选消费与零售
    CoreSymbolMeta("AMZN", "Amazon.com Inc.", "可选消费", 2380.0, 42.3, ("sp_core", "nasdaq_core")),
    CoreSymbolMeta("TSLA", "Tesla Inc.", "可选消费", 1120.0, 82.0, ("sp_core", "nasdaq_core")),
    CoreSymbolMeta("WMT", "Walmart Inc.", "可选消费", 740.0, 36.7, ("sp_core",)),
    CoreSymbolMeta("COST", "Costco Wholesale", "可选消费", 425.0, 52.4, ("sp_core", "nasdaq_core")),
    CoreSymbolMeta("HD", "Home Depot Inc.", "可选消费", 395.0, 26.8, ("sp_core",)),
    CoreSymbolMeta("MCD", "McDonald's Corp.", "可选消费", 215.0, 25.1, ("sp_core",)),
    CoreSymbolMeta("PG", "Procter & Gamble", "可选消费", 398.0, 27.4, ("sp_core",)),
    CoreSymbolMeta("KO", "Coca-Cola Co.", "可选消费", 275.0, 25.2, ("sp_core",)),
    CoreSymbolMeta("PEP", "PepsiCo Inc.", "可选消费", 218.0, 22.8, ("sp_core", "nasdaq_core")),
    CoreSymbolMeta("SBUX", "Starbucks Corp.", "可选消费", 112.0, 29.5, ("sp_core", "nasdaq_core")),
    # 金融银行
    CoreSymbolMeta("BRK-B", "Berkshire Hathaway", "金融银行", 980.0, 21.8, ("sp_core",)),
    CoreSymbolMeta("JPM", "JPMorgan Chase", "金融银行", 695.0, 13.4, ("sp_core",)),
    CoreSymbolMeta("V", "Visa Inc.", "金融银行", 625.0, 31.2, ("sp_core",)),
    CoreSymbolMeta("MA", "Mastercard Inc.", "金融银行", 492.0, 36.9, ("sp_core",)),
    CoreSymbolMeta("BAC", "Bank of America", "金融银行", 355.0, 14.2, ("sp_core",)),
    CoreSymbolMeta("GS", "Goldman Sachs", "金融银行", 185.0, 16.5, ("sp_core",)),
    CoreSymbolMeta("MS", "Morgan Stanley", "金融银行", 210.0, 17.8, ("sp_core",)),
    CoreSymbolMeta("PYPL", "PayPal Holdings", "金融银行", 88.0, 19.3, ("sp_core", "nasdaq_core")),
    # 医药生物
    CoreSymbolMeta("LLY", "Eli Lilly & Co.", "医药生物", 760.0, 62.5, ("sp_core",)),
    CoreSymbolMeta("UNH", "UnitedHealth Group", "医药生物", 485.0, 21.4, ("sp_core",)),
    CoreSymbolMeta("JNJ", "Johnson & Johnson", "医药生物", 368.0, 16.8, ("sp_core",)),
    CoreSymbolMeta("ABBV", "AbbVie Inc.", "医药生物", 322.0, 24.6, ("sp_core",)),
    CoreSymbolMeta("MRK", "Merck & Co.", "医药生物", 258.0, 15.2, ("sp_core",)),
    CoreSymbolMeta("TMO", "Thermo Fisher Scientific", "医药生物", 205.0, 28.9, ("sp_core",)),
    CoreSymbolMeta("AMGN", "Amgen Inc.", "医药生物", 155.0, 20.1, ("sp_core", "nasdaq_core")),
    CoreSymbolMeta("ISRG", "Intuitive Surgical", "医药生物", 195.0, 71.2, ("sp_core", "nasdaq_core")),
    # 工业与能源
    CoreSymbolMeta("XOM", "Exxon Mobil Corp.", "工业能源", 510.0, 14.1, ("sp_core",)),
    CoreSymbolMeta("CVX", "Chevron Corp.", "工业能源", 275.0, 14.8, ("sp_core",)),
    CoreSymbolMeta("GE", "GE Aerospace", "工业能源", 198.0, 33.4, ("sp_core",)),
    CoreSymbolMeta("CAT", "Caterpillar Inc.", "工业能源", 185.0, 17.9, ("sp_core",)),
    CoreSymbolMeta("RTX", "RTX Corp.", "工业能源", 162.0, 26.2, ("sp_core",)),
    CoreSymbolMeta("HON", "Honeywell International", "工业能源", 148.0, 24.0, ("sp_core", "nasdaq_core")),
    CoreSymbolMeta("BA", "Boeing Co.", "工业能源", 118.0, None, ("sp_core",)),
    CoreSymbolMeta("LIN", "Linde plc", "工业能源", 215.0, 31.6, ("sp_core", "nasdaq_core")),
    # ETF / 期货 / 加密
    CoreSymbolMeta("SPY", "SPDR S&P 500 ETF", "ETF与指数", 620.0, None, ("all",)),
    CoreSymbolMeta("QQQ", "Invesco QQQ Trust", "ETF与指数", 315.0, None, ("all", "nasdaq_core")),
    CoreSymbolMeta("DIA", "SPDR Dow Jones ETF", "ETF与指数", 38.0, None, ("all",)),
    CoreSymbolMeta("IWM", "iShares Russell 2000", "ETF与指数", 72.0, None, ("all",)),
    CoreSymbolMeta("ES=F", "E-Mini S&P 500 期货", "期货大宗", 120.0, None, ("all",)),
    CoreSymbolMeta("NQ=F", "Nasdaq 100 期货", "期货大宗", 110.0, None, ("all",)),
    CoreSymbolMeta("GC=F", "COMEX 黄金期货", "期货大宗", 180.0, None, ("all",)),
    CoreSymbolMeta("BTC-USD", "Bitcoin USD", "加密货币", 1850.0, None, ("all",)),
    CoreSymbolMeta("ETH-USD", "Ethereum USD", "加密货币", 420.0, None, ("all",)),
    CoreSymbolMeta("SOL-USD", "Solana USD", "加密货币", 110.0, None, ("all",)),
]

CORE_META_MAP: dict[str, CoreSymbolMeta] = {m.symbol: m for m in CORE_UNIVERSE}

CATEGORY_TO_SECTOR = {
    "美股/ETF": "美股自选",
    "期货/贵金属/外汇": "期货与外汇",
    "加密货币": "加密货币",
}


def _clean_float(val: Any) -> float | None:
    if val is None:
        return None
    try:
        f = float(val)
        return f if math.isfinite(f) else None
    except Exception:
        return None


def _compute_rsi14(closes: list[float]) -> float | None:
    if len(closes) < 6:
        return None
    period = min(14, len(closes) - 1)
    gains = 0.0
    losses = 0.0
    for i in range(len(closes) - period, len(closes)):
        diff = closes[i] - closes[i - 1]
        if diff >= 0:
            gains += diff
        else:
            losses += -diff
    avg_gain = gains / period
    avg_loss = losses / period
    if avg_loss == 0:
        return 100.0 if avg_gain > 0 else 50.0
    rs = avg_gain / avg_loss
    return round(100.0 - (100.0 / (1.0 + rs)), 2)


@dataclass
class _SymbolSnap:
    symbol: str
    name: str
    sector: str
    price: float | None
    prev_close: float | None
    change_percent: float | None
    amplitude_pct: float | None
    volume: float
    dollar_volume: float
    market_cap: float
    pe_ratio: float | None
    rsi14: float | None
    fetched_at: float


class MarketHubService:
    """提供全市场筛选器、大盘云图 Treemap、财报日历与聚合新闻服务。"""

    def __init__(self, provider: MarketDataProvider, db_path: str) -> None:
        self._provider = provider
        self._db_path = db_path
        self._snap_cache: dict[str, _SymbolSnap] = {}
        self._news_cache: dict[str, tuple[float, AggregatedNewsResponse]] = {}
        self._calendar_cache: dict[str, tuple[float, CalendarResponse]] = {}
        self._dl_sem = asyncio.Semaphore(2)

    def _infer_meta(self, symbol: str, watchlist_map: dict[str, tuple[str, str]]) -> tuple[str, str, float, float | None]:
        sym = symbol.strip().upper()
        meta = CORE_META_MAP.get(sym)
        if meta:
            return meta.name, meta.sector, meta.market_cap_b * 1e9, meta.pe_est
        wl = watchlist_map.get(sym)
        name = wl[0] if wl else sym
        sector = CATEGORY_TO_SECTOR.get(wl[1], wl[1]) if wl else "其他标的"
        return name, sector, 50e9, None

    def _load_watchlist_rows(self) -> list[dict[str, Any]]:
        with get_db(self._db_path) as conn:
            rows = conn.execute(
                "SELECT symbol, name, category, group_id, flag_color FROM watchlist ORDER BY sort_order ASC, added_at ASC"
            ).fetchall()
        return [dict(r) for r in rows]

    def _extract_snap_from_df(
        self,
        sym: str,
        df: pd.DataFrame,
        watchlist_map: dict[str, tuple[str, str]],
        now_ts: float,
    ) -> _SymbolSnap | None:
        if df is None or df.empty or "Close" not in df.columns:
            return None
        clean = df.dropna(subset=["Close"])
        if clean.empty:
            return None
        closes = [float(x) for x in clean["Close"].tolist() if _clean_float(x) is not None]
        if not closes:
            return None
        last_row = clean.iloc[-1]
        price = _clean_float(last_row.get("Close"))
        prev_close = closes[-2] if len(closes) >= 2 else _clean_float(last_row.get("Open"))
        high = _clean_float(last_row.get("High"))
        low = _clean_float(last_row.get("Low"))
        volume = _clean_float(last_row.get("Volume")) or 0.0

        change_pct: float | None = None
        if price is not None and prev_close and prev_close > 0:
            change_pct = ((price - prev_close) / prev_close) * 100.0
        amp_pct: float | None = None
        if high is not None and low is not None and prev_close and prev_close > 0:
            amp_pct = ((high - low) / prev_close) * 100.0

        dollar_vol = (price or 0.0) * volume
        name, sector, mcap, pe = self._infer_meta(sym, watchlist_map)
        return _SymbolSnap(
            symbol=sym,
            name=name,
            sector=sector,
            price=price,
            prev_close=prev_close,
            change_percent=None if change_pct is None else round(change_pct, 2),
            amplitude_pct=None if amp_pct is None else round(amp_pct, 2),
            volume=volume,
            dollar_volume=dollar_vol,
            market_cap=mcap,
            pe_ratio=pe,
            rsi14=_compute_rsi14(closes),
            fetched_at=now_ts,
        )

    def _fallback_from_sqlite_bars(
        self,
        sym: str,
        watchlist_map: dict[str, tuple[str, str]],
        now_ts: float,
    ) -> _SymbolSnap | None:
        with get_db(self._db_path) as conn:
            rows = conn.execute(
                """
                SELECT close, high, low, open, volume
                FROM bars
                WHERE symbol = ?
                ORDER BY ts DESC
                LIMIT 20
                """,
                (sym,),
            ).fetchall()
        if not rows:
            return None
        rows = list(reversed(rows))
        closes = [float(r["close"]) for r in rows]
        last = rows[-1]
        price = closes[-1]
        prev_close = closes[-2] if len(closes) >= 2 else float(last["open"])
        change_pct = ((price - prev_close) / prev_close) * 100.0 if prev_close > 0 else 0.0
        amp_pct = ((float(last["high"]) - float(last["low"])) / prev_close) * 100.0 if prev_close > 0 else 0.0
        volume = float(last["volume"] or 0.0)
        name, sector, mcap, pe = self._infer_meta(sym, watchlist_map)
        return _SymbolSnap(
            symbol=sym,
            name=name,
            sector=sector,
            price=price,
            prev_close=prev_close,
            change_percent=round(change_pct, 2),
            amplitude_pct=round(amp_pct, 2),
            volume=volume,
            dollar_volume=price * volume,
            market_cap=mcap,
            pe_ratio=pe,
            rsi14=_compute_rsi14(closes),
            fetched_at=now_ts,
        )

    async def _ensure_snapshots(self, symbols: list[str]) -> dict[str, _SymbolSnap]:
        unique_syms = []
        seen = set()
        for s in symbols:
            up = s.strip().upper()
            if up and up not in seen:
                seen.add(up)
                unique_syms.append(up)

        wl_rows = self._load_watchlist_rows()
        wl_map = {str(r["symbol"]): (str(r["name"]), str(r["category"])) for r in wl_rows}

        now_ts = time.time()
        stale: list[str] = []
        result: dict[str, _SymbolSnap] = {}
        for sym in unique_syms:
            cached = self._snap_cache.get(sym)
            if cached and now_ts - cached.fetched_at < 120:
                result[sym] = cached
            else:
                stale.append(sym)

        if stale and isinstance(self._provider, YahooProvider):
            for start in range(0, len(stale), 35):
                batch = stale[start : start + 35]

                def _batch_dl() -> Any:
                    return yf.download(
                        tickers=batch if len(batch) > 1 else batch[0],
                        period="1mo",
                        interval="1d",
                        group_by="ticker",
                        threads=True,
                        progress=False,
                        auto_adjust=False,
                    )

                try:
                    async with self._dl_sem:
                        df = await asyncio.to_thread(_batch_dl)
                    if df is not None and not df.empty:
                        if isinstance(df.columns, pd.MultiIndex):
                            level0 = set(df.columns.get_level_values(0))
                            for sym in batch:
                                if sym in level0:
                                    snap = self._extract_snap_from_df(sym, df[sym], wl_map, now_ts)
                                    if snap:
                                        self._snap_cache[sym] = snap
                                        result[sym] = snap
                        elif len(batch) == 1:
                            snap = self._extract_snap_from_df(batch[0], df, wl_map, now_ts)
                            if snap:
                                self._snap_cache[batch[0]] = snap
                                result[batch[0]] = snap
                except Exception:
                    pass

        # 对仍未命中的标的：非 Yahoo Provider 用 fetch_quote，Yahoo 用本地缓存或温和单次 quote 兜底
        missing = [s for s in stale if s not in result]
        if missing:
            async def _fetch_fallback(sym: str) -> None:
                snap = self._fallback_from_sqlite_bars(sym, wl_map, now_ts)
                if snap is not None and isinstance(self._provider, YahooProvider):
                    self._snap_cache[sym] = snap
                    result[sym] = snap
                    return
                try:
                    q = await self._provider.fetch_quote(sym)
                    name, sector, mcap, pe = self._infer_meta(sym, wl_map)
                    price = _clean_float(q.price)
                    prev_close = _clean_float(q.prev_close)
                    pct = _clean_float(q.change_percent)
                    if pct is None and price is not None and prev_close and prev_close > 0:
                        pct = ((price - prev_close) / prev_close) * 100.0
                    snap_q = _SymbolSnap(
                        symbol=sym,
                        name=name if name != sym else (q.name or sym),
                        sector=sector,
                        price=price,
                        prev_close=prev_close,
                        change_percent=None if pct is None else round(pct, 2),
                        amplitude_pct=None,
                        volume=0.0,
                        dollar_volume=0.0,
                        market_cap=mcap,
                        pe_ratio=pe,
                        rsi14=None,
                        fetched_at=now_ts,
                    )
                    self._snap_cache[sym] = snap_q
                    result[sym] = snap_q
                except Exception:
                    if snap is not None:
                        result[sym] = snap
                    else:
                        name, sector, mcap, pe = self._infer_meta(sym, wl_map)
                        result[sym] = _SymbolSnap(
                            symbol=sym,
                            name=name,
                            sector=sector,
                            price=None,
                            prev_close=None,
                            change_percent=0.0,
                            amplitude_pct=None,
                            volume=0.0,
                            dollar_volume=0.0,
                            market_cap=mcap,
                            pe_ratio=pe,
                            rsi14=None,
                            fetched_at=now_ts,
                        )

            # 非 Yahoo Provider（如单测）可全部执行；线上 Yahoo 只对少量缺失执行 quote 防 429
            target_missing = missing if not isinstance(self._provider, YahooProvider) else missing[:12]
            await asyncio.gather(*(_fetch_fallback(s) for s in target_missing))
            for sym in missing[12:] if isinstance(self._provider, YahooProvider) else []:
                name, sector, mcap, pe = self._infer_meta(sym, wl_map)
                result[sym] = _SymbolSnap(
                    symbol=sym,
                    name=name,
                    sector=sector,
                    price=None,
                    prev_close=None,
                    change_percent=0.0,
                    amplitude_pct=None,
                    volume=0.0,
                    dollar_volume=0.0,
                    market_cap=mcap,
                    pe_ratio=pe,
                    rsi14=None,
                    fetched_at=now_ts,
                )

        return result

    async def get_screener(
        self,
        pool: str = "sp_core",
        sort: str = "change_percent",
        order: str = "desc",
        q: str = "",
        sector: str = "all",
        rsi_filter: str = "all",
    ) -> ScreenerResponse:
        wl_rows = self._load_watchlist_rows()
        if pool == "watchlist":
            symbols = [str(r["symbol"]) for r in wl_rows]
        elif pool == "all":
            symbols = [m.symbol for m in CORE_UNIVERSE] + [str(r["symbol"]) for r in wl_rows]
        else:
            symbols = [m.symbol for m in CORE_UNIVERSE if "sp_core" in m.tags]

        snaps = await self._ensure_snapshots(symbols)
        rows: list[ScreenerRowModel] = []
        keyword = q.strip().lower()
        for sym in dict.fromkeys(symbols):
            s = snaps.get(sym)
            if not s:
                continue
            if keyword and keyword not in s.symbol.lower() and keyword not in s.name.lower():
                continue
            if sector != "all" and s.sector != sector:
                continue
            if rsi_filter == "overbought" and (s.rsi14 is None or s.rsi14 < 70):
                continue
            if rsi_filter == "oversold" and (s.rsi14 is None or s.rsi14 > 30):
                continue
            rows.append(
                ScreenerRowModel(
                    symbol=s.symbol,
                    name=s.name,
                    sector=s.sector,
                    price=s.price,
                    change_percent=s.change_percent,
                    amplitude_pct=s.amplitude_pct,
                    volume=s.volume,
                    dollar_volume=s.dollar_volume,
                    market_cap=s.market_cap,
                    pe_ratio=s.pe_ratio,
                    rsi14=s.rsi14,
                )
            )

        reverse = order.lower() != "asc"

        def _sort_key(item: ScreenerRowModel) -> tuple[int, float]:
            val = getattr(item, sort, None)
            if val is None:
                return (1, 0.0)
            return (0, float(val))

        if sort == "symbol":
            rows.sort(key=lambda r: r.symbol, reverse=reverse)
        else:
            # 将缺值的放最后
            rows.sort(key=lambda r: (1 if getattr(r, sort, None) is None else 0, -(float(getattr(r, sort) or 0.0)) if reverse else float(getattr(r, sort) or 0.0)))

        return ScreenerResponse(pool=pool, updated_at=int(time.time()), items=rows)

    def list_heatmap_presets(self) -> list[HeatmapPresetModel]:
        with get_db(self._db_path) as conn:
            rows = conn.execute(
                "SELECT id, name, kind, symbols_json, updated_at FROM heatmap_presets ORDER BY updated_at DESC"
            ).fetchall()
        out: list[HeatmapPresetModel] = []
        for r in rows:
            try:
                syms = json.loads(r["symbols_json"])
            except Exception:
                syms = []
            out.append(
                HeatmapPresetModel(
                    id=str(r["id"]),
                    name=str(r["name"]),
                    kind=str(r["kind"]),
                    symbols=[str(s).upper() for s in syms if str(s).strip()],
                    updated_at=int(r["updated_at"]),
                )
            )
        return out

    def create_heatmap_preset(self, name: str, symbols: list[str]) -> HeatmapPresetModel:
        pid = f"hm-{uuid.uuid4().hex[:8]}"
        now_ts = int(time.time())
        clean_syms = list(dict.fromkeys(s.strip().upper() for s in symbols if s.strip()))
        with get_db(self._db_path) as conn:
            conn.execute(
                "INSERT INTO heatmap_presets (id, name, kind, symbols_json, updated_at) VALUES (?, ?, 'custom', ?, ?)",
                (pid, name.strip(), json.dumps(clean_syms), now_ts),
            )
        return HeatmapPresetModel(id=pid, name=name.strip(), kind="custom", symbols=clean_syms, updated_at=now_ts)

    def update_heatmap_preset(
        self, preset_id: str, name: str | None = None, symbols: list[str] | None = None
    ) -> HeatmapPresetModel | None:
        now_ts = int(time.time())
        with get_db(self._db_path) as conn:
            row = conn.execute(
                "SELECT id, name, kind, symbols_json, updated_at FROM heatmap_presets WHERE id = ?", (preset_id,)
            ).fetchone()
            if not row:
                return None
            new_name = name.strip() if name is not None else str(row["name"])
            if symbols is not None:
                clean_syms = list(dict.fromkeys(s.strip().upper() for s in symbols if s.strip()))
            else:
                clean_syms = json.loads(row["symbols_json"])
            conn.execute(
                "UPDATE heatmap_presets SET name = ?, symbols_json = ?, updated_at = ? WHERE id = ?",
                (new_name, json.dumps(clean_syms), now_ts, preset_id),
            )
        return HeatmapPresetModel(
            id=preset_id,
            name=new_name,
            kind=str(row["kind"]),
            symbols=clean_syms,
            updated_at=now_ts,
        )

    def delete_heatmap_preset(self, preset_id: str) -> bool:
        with get_db(self._db_path) as conn:
            cur = conn.execute("DELETE FROM heatmap_presets WHERE id = ?", (preset_id,))
        return cur.rowcount > 0

    async def get_heatmap(self, preset: str = "sp_core", group_id: str = "all") -> HeatmapResponse:
        wl_rows = self._load_watchlist_rows()
        preset_name = "标普核心板块云图"
        kind = "system"

        if preset == "nasdaq_core":
            preset_name = "纳指核心科技云图"
            symbols = [m.symbol for m in CORE_UNIVERSE if "nasdaq_core" in m.tags]
        elif preset == "watchlist":
            preset_name = "我的自选股云图"
            kind = "watchlist"
            filtered = [
                r for r in wl_rows if group_id == "all" or str(r.get("group_id") or "default") == group_id
            ]
            symbols = [str(r["symbol"]) for r in filtered]
        elif preset == "sp_core":
            symbols = [m.symbol for m in CORE_UNIVERSE if "sp_core" in m.tags]
        else:
            presets = {p.id: p for p in self.list_heatmap_presets()}
            custom = presets.get(preset)
            if custom:
                preset_name = custom.name
                kind = custom.kind
                symbols = custom.symbols
            else:
                symbols = [m.symbol for m in CORE_UNIVERSE if "sp_core" in m.tags]

        snaps = await self._ensure_snapshots(symbols)
        sector_map: dict[str, list[HeatmapItemModel]] = {}
        for sym in dict.fromkeys(symbols):
            s = snaps.get(sym)
            if not s:
                continue
            item = HeatmapItemModel(
                symbol=s.symbol,
                name=s.name,
                sector=s.sector,
                price=s.price,
                prev_close=s.prev_close,
                change_percent=s.change_percent if s.change_percent is not None else 0.0,
                volume=s.volume,
                dollar_volume=max(s.dollar_volume, 1.0),
                market_cap=max(s.market_cap, 1e9),
            )
            sector_map.setdefault(s.sector, []).append(item)

        sectors: list[HeatmapSectorModel] = []
        for sec_name, items in sector_map.items():
            total_mcap = sum(i.market_cap for i in items)
            total_dvol = sum(i.dollar_volume for i in items)
            weighted_pct = (
                sum(i.change_percent * i.market_cap for i in items) / total_mcap
                if total_mcap > 0
                else (sum(i.change_percent for i in items) / max(len(items), 1))
            )
            items.sort(key=lambda i: i.market_cap, reverse=True)
            sectors.append(
                HeatmapSectorModel(
                    name=sec_name,
                    total_market_cap=total_mcap,
                    total_dollar_volume=total_dvol,
                    avg_change_percent=round(weighted_pct, 2),
                    items=items,
                )
            )
        sectors.sort(key=lambda s: s.total_market_cap, reverse=True)

        return HeatmapResponse(
            preset_id=preset,
            preset_name=preset_name,
            kind=kind,
            updated_at=int(time.time()),
            total_items=sum(len(s.items) for s in sectors),
            sectors=sectors,
        )

    async def get_calendar(self, scope: str = "watchlist") -> CalendarResponse:
        cache_key = scope
        cached = self._calendar_cache.get(cache_key)
        if cached and time.time() - cached[0] < 900:
            return cached[1]

        wl_rows = self._load_watchlist_rows()
        wl_name_map = {str(r["symbol"]): str(r["name"]) for r in wl_rows}
        if scope == "core":
            targets = [m.symbol for m in CORE_UNIVERSE[:14]]
        else:
            targets = [str(r["symbol"]) for r in wl_rows[:12]]

        async def _load_events(sym: str) -> list[CalendarEventItemModel]:
            try:
                events = await self._provider.fetch_events(sym)
            except Exception:
                return []
            display_name = CORE_META_MAP[sym].name if sym in CORE_META_MAP else wl_name_map.get(sym, sym)
            return [
                CalendarEventItemModel(
                    symbol=sym,
                    name=display_name,
                    ts=e.ts,
                    date=e.date,
                    event_type=e.event_type,
                    title=e.title,
                    detail=e.detail,
                    value=e.value,
                )
                for e in events
            ]

        nested = await asyncio.gather(*(_load_events(sym) for sym in targets))
        all_events = [item for sub in nested for item in sub]

        now_sec = int(time.time())
        recent_cutoff = now_sec - 45 * 86400
        future_cutoff = now_sec + 120 * 86400
        window_events = [e for e in all_events if recent_cutoff <= e.ts <= future_cutoff]
        chosen = window_events if window_events else sorted(all_events, key=lambda e: e.ts, reverse=True)[:40]

        by_date: dict[str, list[CalendarEventItemModel]] = {}
        for ev in chosen:
            by_date.setdefault(ev.date, []).append(ev)

        days = [
            CalendarDayGroupModel(date=d, events=sorted(evs, key=lambda x: (x.event_type, x.symbol)))
            for d, evs in sorted(by_date.items(), key=lambda kv: kv[0], reverse=True)
        ]
        res = CalendarResponse(scope=scope, updated_at=now_ts if (now_ts := int(time.time())) else 0, days=days[:30])
        self._calendar_cache[cache_key] = (time.time(), res)
        return res

    async def get_news(self, scope: str = "watchlist", symbol: str = "AAPL") -> AggregatedNewsResponse:
        sym = symbol.strip().upper() or "AAPL"
        cache_key = f"{scope}:{sym if scope == 'symbol' else 'all'}"
        cached = self._news_cache.get(cache_key)
        if cached and time.time() - cached[0] < 300:
            return cached[1]

        if scope == "symbol":
            targets = [sym]
        else:
            wl_rows = self._load_watchlist_rows()
            targets = [str(r["symbol"]) for r in wl_rows[:8]]
            if not targets:
                targets = ["AAPL", "NVDA", "SPY"]

        async def _load_one(s: str) -> list[AggregatedNewsItemModel]:
            try:
                fund = await self._provider.fetch_fundamentals(s, "annual")
                return [
                    AggregatedNewsItemModel(
                        symbol=s,
                        title=n.title,
                        publisher=n.publisher,
                        link=n.link,
                        published_at=n.published_at,
                        summary=n.summary,
                    )
                    for n in fund.news
                ]
            except Exception:
                return []

        nested = await asyncio.gather(*(_load_one(s) for s in targets))
        seen_titles: set[str] = set()
        merged: list[AggregatedNewsItemModel] = []
        for sub in nested:
            for item in sub:
                key = item.title.strip().lower()
                if key and key not in seen_titles:
                    seen_titles.add(key)
                    merged.append(item)

        merged.sort(key=lambda x: x.published_at, reverse=True)
        res = AggregatedNewsResponse(scope=scope, updated_at=int(time.time()), items=merged[:40])
        self._news_cache[cache_key] = (time.time(), res)
        return res
