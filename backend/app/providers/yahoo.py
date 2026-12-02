"""Yahoo Finance 免费数据适配器。

封装 yfinance + Yahoo Chart/Search API，提供：
- prepost=True 拉取盘前/盘后/夜盘扩展时段
- 全局 Semaphore 并发节流防 429 限流
- 4h 周期自动基于 1h 合成聚合
- 搜索联想与本地热门标的降级兜底
"""

import asyncio
import time
from typing import Any

import httpx
import pandas as pd
import yfinance as yf

from app.models import BarModel, QuoteModel, SearchResultModel
from app.providers.base import MarketDataProvider
from app.sessions import classify_bar_session, detect_market_type, get_current_market_status

DEFAULT_PERIOD_MAP: dict[str, str] = {
    "1m": "7d",
    "2m": "30d",
    "5m": "60d",
    "15m": "60d",
    "30m": "60d",
    "1h": "730d",
    "4h": "730d",
    "1d": "10y",
    "1wk": "max",
    "1mo": "max",
}

FALLBACK_SYMBOLS = [
    SearchResultModel(symbol="AAPL", name="Apple Inc.", exchange="NASDAQ", quote_type="EQUITY", market_type="us_equity"),
    SearchResultModel(symbol="NVDA", name="NVIDIA Corporation", exchange="NASDAQ", quote_type="EQUITY", market_type="us_equity"),
    SearchResultModel(symbol="TSLA", name="Tesla, Inc.", exchange="NASDAQ", quote_type="EQUITY", market_type="us_equity"),
    SearchResultModel(symbol="MSFT", name="Microsoft Corporation", exchange="NASDAQ", quote_type="EQUITY", market_type="us_equity"),
    SearchResultModel(symbol="AMZN", name="Amazon.com, Inc.", exchange="NASDAQ", quote_type="EQUITY", market_type="us_equity"),
    SearchResultModel(symbol="META", name="Meta Platforms, Inc.", exchange="NASDAQ", quote_type="EQUITY", market_type="us_equity"),
    SearchResultModel(symbol="GOOGL", name="Alphabet Inc.", exchange="NASDAQ", quote_type="EQUITY", market_type="us_equity"),
    ("SPY", "SPDR S&P 500 ETF Trust", "NYSEARCA", "ETF", "us_equity"),
    ("QQQ", "Invesco QQQ Trust", "NASDAQ", "ETF", "us_equity"),
    ("ES=F", "E-Mini S&P 500 Futures", "CME", "FUTURE", "futures"),
    ("NQ=F", "Nasdaq 100 Futures", "CME", "FUTURE", "futures"),
    ("GC=F", "COMEX Gold Futures", "COMEX", "FUTURE", "futures"),
    ("SI=F", "COMEX Silver Futures", "COMEX", "FUTURE", "futures"),
    ("CL=F", "WTI Crude Oil Futures", "NYMEX", "FUTURE", "futures"),
    ("EURUSD=X", "EUR/USD", "CCY", "CURRENCY", "forex"),
    ("USDJPY=X", "USD/JPY", "CCY", "CURRENCY", "forex"),
    ("BTC-USD", "Bitcoin USD", "CCC", "CRYPTOCURRENCY", "crypto"),
    ("ETH-USD", "Ethereum USD", "CCC", "CRYPTOCURRENCY", "crypto"),
    ("SOL-USD", "Solana USD", "CCC", "CRYPTOCURRENCY", "crypto"),
]

_NORMALIZED_FALLBACK: list[SearchResultModel] = [
    item if isinstance(item, SearchResultModel)
    else SearchResultModel(symbol=item[0], name=item[1], exchange=item[2], quote_type=item[3], market_type=item[4])
    for item in FALLBACK_SYMBOLS
]


def aggregate_bars_4h(symbol: str, hourly_bars: list[BarModel]) -> list[BarModel]:
    """将 1h K 线按 4 小时对齐桶精确合成为 4h K 线。"""
    if not hourly_bars:
        return []
    bucket_sec = 4 * 3600
    buckets: dict[int, list[BarModel]] = {}
    for bar in sorted(hourly_bars, key=lambda b: b.ts):
        bucket_ts = (bar.ts // bucket_sec) * bucket_sec
        buckets.setdefault(bucket_ts, []).append(bar)

    result: list[BarModel] = []
    for bucket_ts in sorted(buckets):
        group = buckets[bucket_ts]
        session, trade_date = classify_bar_session(symbol, bucket_ts, interval="4h")
        result.append(
            BarModel(
                ts=bucket_ts,
                open=group[0].open,
                high=max(b.high for b in group),
                low=min(b.low for b in group),
                close=group[-1].close,
                volume=sum(b.volume for b in group),
                session=session,
                trade_date=trade_date,
            )
        )
    return result


class YahooProvider(MarketDataProvider):
    """基于 yfinance 与 Yahoo Search REST API 的免费数据适配器。"""

    def __init__(self, max_concurrency: int = 4) -> None:
        self._sem = asyncio.Semaphore(max_concurrency)
        self._summary_cache: dict[str, tuple[float, dict[str, Any]]] = {}
        self._search_cache: dict[str, tuple[float, list[SearchResultModel]]] = {}

    async def fetch_bars(self, symbol: str, interval: str, period: str | None = None) -> list[BarModel]:
        sym = symbol.strip().upper()
        fetch_interval = "1h" if interval == "4h" else interval
        fetch_period = period or DEFAULT_PERIOD_MAP.get(interval, "60d")

        def _sync_history() -> list[BarModel]:
            ticker = yf.Ticker(sym)
            df = ticker.history(
                period=fetch_period,
                interval=fetch_interval,
                prepost=True,
                auto_adjust=False,
                actions=False,
            )
            if df is None or df.empty:
                return []

            bars: list[BarModel] = []
            # 统一转成 UTC Unix 秒级时间戳
            idx = df.index
            if idx.tz is None:
                idx = idx.tz_localize("UTC")
            else:
                idx = idx.tz_convert("UTC")

            for ts_pd, row in zip(idx, df.itertuples(index=False)):
                open_val = getattr(row, "Open", None)
                high_val = getattr(row, "High", None)
                low_val = getattr(row, "Low", None)
                close_val = getattr(row, "Close", None)
                vol_val = getattr(row, "Volume", 0.0)
                if pd.isna(open_val) or pd.isna(high_val) or pd.isna(low_val) or pd.isna(close_val):
                    continue
                ts_sec = int(ts_pd.timestamp())
                session, trade_date = classify_bar_session(sym, ts_sec, interval=fetch_interval)
                bars.append(
                    BarModel(
                        ts=ts_sec,
                        open=float(open_val),
                        high=float(high_val),
                        low=float(low_val),
                        close=float(close_val),
                        volume=0.0 if pd.isna(vol_val) else float(vol_val),
                        session=session,
                        trade_date=trade_date,
                    )
                )
            return bars

        async with self._sem:
            raw_bars = await asyncio.to_thread(_sync_history)

        if interval == "4h":
            return aggregate_bars_4h(sym, raw_bars)
        return raw_bars

    async def fetch_quote(self, symbol: str) -> QuoteModel:
        sym = symbol.strip().upper()

        def _sync_quote() -> QuoteModel:
            ticker = yf.Ticker(sym)
            fast = ticker.fast_info
            price = getattr(fast, "last_price", None)
            prev_close = getattr(fast, "previous_close", None)
            currency = getattr(fast, "currency", None) or "USD"

            if price is None:
                df = ticker.history(period="5d", interval="1m", prepost=True, actions=False)
                if df is not None and not df.empty:
                    price = float(df["Close"].dropna().iloc[-1])

            change = None
            change_pct = None
            if price is not None and prev_close:
                change = float(price) - float(prev_close)
                change_pct = (change / float(prev_close)) * 100.0

            status = get_current_market_status(sym)
            return QuoteModel(
                symbol=sym,
                name=sym,
                price=None if price is None else float(price),
                prev_close=None if prev_close is None else float(prev_close),
                change=change,
                change_percent=change_pct,
                market_type=status["market_type"],
                session=status["session"],
                session_label=status["session_label"],
                currency=str(currency),
                updated_at=int(time.time()),
            )

        async with self._sem:
            return await asyncio.to_thread(_sync_quote)

    async def search_symbols(self, query: str) -> list[SearchResultModel]:
        q = query.strip()
        if not q:
            return _NORMALIZED_FALLBACK[:12]

        cache_key = q.upper()
        cached = self._search_cache.get(cache_key)
        if cached and time.time() - cached[0] < 300:
            return cached[1]

        url = "https://query2.finance.yahoo.com/v1/finance/search"
        params = {"q": q, "quotesCount": 15, "newsCount": 0}
        headers = {"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36"}

        results: list[SearchResultModel] = []
        try:
            async with self._sem:
                async with httpx.AsyncClient(timeout=6.0, headers=headers) as client:
                    resp = await client.get(url, params=params)
                    resp.raise_for_status()
                    data = resp.json()
            for item in data.get("quotes", []):
                sym = item.get("symbol")
                if not sym:
                    continue
                name = item.get("shortname") or item.get("longname") or sym
                results.append(
                    SearchResultModel(
                        symbol=sym,
                        name=name,
                        exchange=item.get("exchDisp") or item.get("exchange") or "",
                        quote_type=item.get("quoteType") or "",
                        market_type=detect_market_type(sym),
                    )
                )
        except Exception:
            results = []

        if not results:
            lower_q = q.lower()
            results = [
                item
                for item in _NORMALIZED_FALLBACK
                if lower_q in item.symbol.lower() or lower_q in item.name.lower()
            ]

        self._search_cache[cache_key] = (time.time(), results)
        return results

    async def fetch_summary(self, symbol: str) -> dict[str, Any]:
        sym = symbol.strip().upper()
        cached = self._summary_cache.get(sym)
        if cached and time.time() - cached[0] < 600:
            return cached[1]

        def _sync_summary() -> dict[str, Any]:
            ticker = yf.Ticker(sym)
            fast = ticker.fast_info
            info: dict[str, Any] = {}
            try:
                info = ticker.info or {}
            except Exception:
                info = {}

            status = get_current_market_status(sym)
            price = getattr(fast, "last_price", None) or info.get("regularMarketPrice")
            prev_close = getattr(fast, "previous_close", None) or info.get("previousClose")
            day_high = getattr(fast, "day_high", None) or info.get("dayHigh")
            day_low = getattr(fast, "day_low", None) or info.get("dayLow")
            year_high = getattr(fast, "year_high", None) or info.get("fiftyTwoWeekHigh")
            year_low = getattr(fast, "year_low", None) or info.get("fiftyTwoWeekLow")
            market_cap = getattr(fast, "market_cap", None) or info.get("marketCap")

            return {
                "symbol": sym,
                "name": info.get("shortName") or info.get("longName") or sym,
                "exchange": info.get("exchange") or getattr(fast, "exchange", "") or "",
                "sector": info.get("sector") or "",
                "industry": info.get("industry") or "",
                "currency": getattr(fast, "currency", None) or info.get("currency") or "USD",
                "price": price,
                "prev_close": prev_close,
                "day_high": day_high,
                "day_low": day_low,
                "year_high": year_high,
                "year_low": year_low,
                "market_cap": market_cap,
                "pe_ratio": info.get("trailingPE"),
                "forward_pe": info.get("forwardPE"),
                "dividend_yield": info.get("dividendYield"),
                "beta": info.get("beta"),
                "avg_volume": info.get("averageVolume"),
                **status,
            }

        async with self._sem:
            summary = await asyncio.to_thread(_sync_summary)
        self._summary_cache[sym] = (time.time(), summary)
        return summary
