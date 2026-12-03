"""Yahoo Finance 免费数据适配器。

封装 yfinance + Yahoo Chart/Search API，提供：
- prepost=True 拉取盘前/盘后/夜盘扩展时段
- 全局 Semaphore 并发节流防 429 限流
- 4h 周期自动基于 1h 合成聚合
- 搜索联想与本地热门标的降级兜底
"""

import asyncio
import math
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Literal

import httpx
import pandas as pd
import yfinance as yf

from app.models import (
    AnalystRatingsModel,
    BarModel,
    FinancialPeriodModel,
    FundamentalsResponse,
    MarketEventModel,
    NewsItemModel,
    QuoteModel,
    SearchResultModel,
)
from app.providers.base import MarketDataProvider
from app.sessions import classify_bar_session, detect_market_type, get_current_market_status

DEFAULT_PERIOD_MAP: dict[str, str] = {
    "1m": "7d",
    "2m": "60d",
    "3m": "7d",
    "5m": "60d",
    "10m": "60d",
    "15m": "60d",
    "30m": "60d",
    "1h": "730d",
    "2h": "730d",
    "4h": "730d",
    "6h": "730d",
    "12h": "730d",
    "1d": "10y",
    "1wk": "max",
    "1mo": "max",
}

RESAMPLE_SPEC: dict[str, tuple[str, int]] = {
    "3m": ("1m", 180),
    "10m": ("5m", 600),
    "2h": ("1h", 7200),
    "4h": ("1h", 14400),
    "6h": ("1h", 21600),
    "12h": ("1h", 43200),
}

ALIGN_STEP_SECONDS: dict[str, int] = {
    "1m": 60,
    "2m": 120,
    "5m": 300,
    "15m": 900,
    "30m": 1800,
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


def aggregate_bars(
    symbol: str,
    base_bars: list[BarModel],
    bucket_sec: int,
    target_interval: str,
) -> list[BarModel]:
    """将细粒度 K 线按指定秒数桶聚合合成为自定义周期 K 线。"""
    if not base_bars:
        return []
    buckets: dict[int, list[BarModel]] = {}
    for bar in sorted(base_bars, key=lambda b: b.ts):
        bucket_ts = (bar.ts // bucket_sec) * bucket_sec
        buckets.setdefault(bucket_ts, []).append(bar)

    result: list[BarModel] = []
    for bucket_ts in sorted(buckets):
        group = buckets[bucket_ts]
        session, trade_date = classify_bar_session(symbol, bucket_ts, interval=target_interval)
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


def aggregate_bars_4h(symbol: str, hourly_bars: list[BarModel]) -> list[BarModel]:
    """将 1h K 线按 4 小时对齐桶精确合成为 4h K 线。"""
    return aggregate_bars(symbol, hourly_bars, 4 * 3600, "4h")


class YahooProvider(MarketDataProvider):
    """基于 yfinance 与 Yahoo Search REST API 的免费数据适配器。"""

    def __init__(self, max_concurrency: int = 4) -> None:
        self._sem = asyncio.Semaphore(max_concurrency)
        self._summary_cache: dict[str, tuple[float, dict[str, Any]]] = {}
        self._search_cache: dict[str, tuple[float, list[SearchResultModel]]] = {}
        self._events_cache: dict[str, tuple[float, list[MarketEventModel]]] = {}
        self._fundamentals_cache: dict[str, tuple[float, FundamentalsResponse]] = {}

    def _df_to_bars(self, sym: str, df: pd.DataFrame, interval_for_session: str) -> list[BarModel]:
        """将 yfinance DataFrame 统一转换为 BarModel 列表，对齐进行中柱时间戳并标注交易时段。"""
        if df is None or df.empty:
            return []
        by_ts: dict[int, BarModel] = {}
        idx = df.index
        if idx.tz is None:
            idx = idx.tz_localize("UTC")
        else:
            idx = idx.tz_convert("UTC")

        align_step = ALIGN_STEP_SECONDS.get(interval_for_session)
        for ts_pd, row in zip(idx, df.itertuples(index=False)):
            open_val = getattr(row, "Open", None)
            high_val = getattr(row, "High", None)
            low_val = getattr(row, "Low", None)
            close_val = getattr(row, "Close", None)
            vol_val = getattr(row, "Volume", 0.0)
            if pd.isna(open_val) or pd.isna(high_val) or pd.isna(low_val) or pd.isna(close_val):
                continue
            ts_sec = int(ts_pd.timestamp())
            if align_step is not None:
                ts_sec -= ts_sec % align_step
            elif interval_for_session == "1h" and ts_sec % 1800 != 0:
                # 美股 1h 柱分布在 :00/:30 两种网格，丢弃进行中不整齐快照避免写库污染
                continue
            session, trade_date = classify_bar_session(sym, ts_sec, interval=interval_for_session)
            by_ts[ts_sec] = BarModel(
                ts=ts_sec,
                open=float(open_val),
                high=float(high_val),
                low=float(low_val),
                close=float(close_val),
                volume=0.0 if pd.isna(vol_val) else float(vol_val),
                session=session,
                trade_date=trade_date,
            )
        return [by_ts[ts] for ts in sorted(by_ts)]

    async def fetch_bars(self, symbol: str, interval: str, period: str | None = None) -> list[BarModel]:
        sym = symbol.strip().upper()
        spec = RESAMPLE_SPEC.get(interval)
        fetch_interval = spec[0] if spec else interval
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
            return self._df_to_bars(sym, df, fetch_interval)

        async with self._sem:
            raw_bars = await asyncio.to_thread(_sync_history)

        if spec is not None:
            return aggregate_bars(sym, raw_bars, spec[1], interval)
        return raw_bars

    async def fetch_bars_deep_history(self, symbol: str, interval: str) -> list[BarModel]:
        """按周期回补 Yahoo 允许的最大历史窗口（1m 分段拉近 28 天，1d 拉 10 年，1wk/1mo 拉 max）。"""
        sym = symbol.strip().upper()
        if interval in ("1m", "3m"):
            now_dt = datetime.now(timezone.utc)
            by_ts: dict[int, BarModel] = {}
            for chunk_idx in range(4):
                end_dt = now_dt - timedelta(days=7 * chunk_idx)
                start_dt = now_dt - timedelta(days=7 * (chunk_idx + 1))

                def _sync_chunk(s_dt: datetime = start_dt, e_dt: datetime = end_dt) -> list[BarModel]:
                    ticker = yf.Ticker(sym)
                    df = ticker.history(
                        start=s_dt,
                        end=e_dt,
                        interval="1m",
                        prepost=True,
                        auto_adjust=False,
                        actions=False,
                    )
                    return self._df_to_bars(sym, df, "1m")

                try:
                    async with self._sem:
                        chunk_bars = await asyncio.to_thread(_sync_chunk)
                    for b in chunk_bars:
                        by_ts[b.ts] = b
                except Exception:
                    # 早于可用区间时停步即可，保留已拿到的数据
                    if chunk_idx > 0:
                        break
                await asyncio.sleep(0.15)

            merged = [by_ts[ts] for ts in sorted(by_ts)]
            if interval == "3m":
                return aggregate_bars(sym, merged, 180, "3m")
            return merged

        if interval in ("2m", "5m", "10m", "15m", "30m"):
            return await self.fetch_bars(sym, interval, period="60d")
        if interval in ("1h", "2h", "4h", "6h", "12h"):
            return await self.fetch_bars(sym, interval, period="730d")
        if interval == "1d":
            return await self.fetch_bars(sym, interval, period="10y")
        return await self.fetch_bars(sym, interval, period="max")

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

    @staticmethod
    def _safe_float(val: Any) -> float | None:
        if val is None:
            return None
        try:
            f = float(val)
            return f if math.isfinite(f) else None
        except Exception:
            return None

    @staticmethod
    def _extract_statement_periods(df: Any, field_aliases: dict[str, list[str]], limit: int = 6) -> list[FinancialPeriodModel]:
        if df is None or getattr(df, "empty", True):
            return []
        cols = list(df.columns)[:limit]
        # 按时间升序排列便于图表从左到右展示
        cols = sorted(cols, key=lambda c: str(c))
        periods: list[FinancialPeriodModel] = []
        index_lookup = {str(idx).strip().lower(): idx for idx in df.index}

        for col in cols:
            period_label = col.strftime("%Y-%m-%d") if hasattr(col, "strftime") else str(col)[:10]
            metrics: dict[str, float | None] = {}
            for key, aliases in field_aliases.items():
                val = None
                for alias in aliases:
                    matched_idx = index_lookup.get(alias.lower())
                    if matched_idx is not None:
                        val = YahooProvider._safe_float(df.loc[matched_idx, col])
                        if val is not None:
                            break
                metrics[key] = val
            periods.append(FinancialPeriodModel(period=period_label, metrics=metrics))
        return periods

    async def fetch_events(self, symbol: str) -> list[MarketEventModel]:
        sym = symbol.strip().upper()
        cached = self._events_cache.get(sym)
        if cached and time.time() - cached[0] < 1800:
            return cached[1]

        def _sync_events() -> list[MarketEventModel]:
            ticker = yf.Ticker(sym)
            events: list[MarketEventModel] = []

            # 1. 分红 (D)
            try:
                divs = ticker.dividends
                if divs is not None and not divs.empty:
                    for ts_pd, val in divs.tail(30).items():
                        v = self._safe_float(val)
                        if v is None or v <= 0:
                            continue
                        dt = ts_pd.tz_localize("UTC") if ts_pd.tzinfo is None else ts_pd.tz_convert("UTC")
                        events.append(
                            MarketEventModel(
                                ts=int(dt.timestamp()),
                                date=dt.strftime("%Y-%m-%d"),
                                event_type="D",
                                title=f"分红 ${v:.3f}",
                                detail=f"每股现金分红 ${v:.4f}",
                                value=v,
                            )
                        )
            except Exception:
                pass

            # 2. 拆股 (S)
            try:
                splits = ticker.splits
                if splits is not None and not splits.empty:
                    for ts_pd, val in splits.tail(20).items():
                        v = self._safe_float(val)
                        if v is None or v <= 0:
                            continue
                        dt = ts_pd.tz_localize("UTC") if ts_pd.tzinfo is None else ts_pd.tz_convert("UTC")
                        events.append(
                            MarketEventModel(
                                ts=int(dt.timestamp()),
                                date=dt.strftime("%Y-%m-%d"),
                                event_type="S",
                                title=f"拆股 {v:g}:1",
                                detail=f"股票拆分比例 {v:g}:1",
                                value=v,
                            )
                        )
            except Exception:
                pass

            # 3. 财报 (E)
            try:
                earn = ticker.earnings_dates
                if earn is not None and not earn.empty:
                    for ts_pd, row in earn.head(16).iterrows():
                        dt = ts_pd.tz_localize("UTC") if ts_pd.tzinfo is None else ts_pd.tz_convert("UTC")
                        eps_est = self._safe_float(row.get("EPS Estimate"))
                        eps_rep = self._safe_float(row.get("Reported EPS"))
                        surp = self._safe_float(row.get("Surprise(%)"))
                        parts = []
                        if eps_est is not None:
                            parts.append(f"预期 EPS: {eps_est:.2f}")
                        if eps_rep is not None:
                            parts.append(f"实际 EPS: {eps_rep:.2f}")
                        if surp is not None:
                            parts.append(f"超预期: {surp:+.2f}%")
                        title = f"财报 EPS {eps_rep:.2f}" if eps_rep is not None else "财报发布"
                        events.append(
                            MarketEventModel(
                                ts=int(dt.timestamp()),
                                date=dt.strftime("%Y-%m-%d"),
                                event_type="E",
                                title=title,
                                detail=" | ".join(parts) if parts else "季度财务报告",
                                value=eps_rep if eps_rep is not None else eps_est,
                            )
                        )
            except Exception:
                pass

            events.sort(key=lambda e: e.ts)
            return events

        async with self._sem:
            events = await asyncio.to_thread(_sync_events)
        self._events_cache[sym] = (time.time(), events)
        return events

    async def fetch_fundamentals(
        self, symbol: str, period_type: Literal["annual", "quarterly"] = "annual"
    ) -> FundamentalsResponse:
        sym = symbol.strip().upper()
        cache_key = f"{sym}:{period_type}"
        cached = self._fundamentals_cache.get(cache_key)
        if cached and time.time() - cached[0] < 3600:
            return cached[1]

        def _sync_fundamentals() -> FundamentalsResponse:
            ticker = yf.Ticker(sym)
            market_type = detect_market_type(sym)
            income_periods: list[FinancialPeriodModel] = []
            balance_periods: list[FinancialPeriodModel] = []
            cashflow_periods: list[FinancialPeriodModel] = []
            ratings = AnalystRatingsModel()
            news_items: list[NewsItemModel] = []

            if market_type == "us_equity":
                income_aliases = {
                    "revenue": ["Total Revenue", "Operating Revenue"],
                    "gross_profit": ["Gross Profit"],
                    "operating_income": ["Operating Income", "EBIT"],
                    "net_income": ["Net Income", "Net Income Common Stockholders"],
                    "eps": ["Diluted EPS", "Basic EPS"],
                }
                balance_aliases = {
                    "total_assets": ["Total Assets"],
                    "total_liabilities": ["Total Liabilities Net Minority Interest", "Total Debt"],
                    "equity": ["Stockholders Equity", "Common Stock Equity"],
                    "cash": ["Cash And Cash Equivalents", "Cash Cash Equivalents And Short Term Investments"],
                    "total_debt": ["Total Debt", "Long Term Debt"],
                }
                cashflow_aliases = {
                    "operating_cf": ["Operating Cash Flow", "Cash Flow From Continuing Operating Activities"],
                    "investing_cf": ["Investing Cash Flow"],
                    "financing_cf": ["Financing Cash Flow"],
                    "free_cf": ["Free Cash Flow"],
                }
                try:
                    inc_df = ticker.quarterly_income_stmt if period_type == "quarterly" else ticker.income_stmt
                    income_periods = self._extract_statement_periods(inc_df, income_aliases)
                except Exception:
                    pass
                try:
                    bal_df = ticker.quarterly_balance_sheet if period_type == "quarterly" else ticker.balance_sheet
                    balance_periods = self._extract_statement_periods(bal_df, balance_aliases)
                except Exception:
                    pass
                try:
                    cf_df = ticker.quarterly_cashflow if period_type == "quarterly" else ticker.cashflow
                    cashflow_periods = self._extract_statement_periods(cf_df, cashflow_aliases)
                except Exception:
                    pass

                # 分析师评级与目标价
                try:
                    rec = ticker.recommendations_summary
                    if rec is not None and not rec.empty:
                        row = rec.iloc[0]
                        ratings.strong_buy = int(row.get("strongBuy", 0) or 0)
                        ratings.buy = int(row.get("buy", 0) or 0)
                        ratings.hold = int(row.get("hold", 0) or 0)
                        ratings.sell = int(row.get("sell", 0) or 0)
                        ratings.strong_sell = int(row.get("strongSell", 0) or 0)
                except Exception:
                    pass

                try:
                    targets = ticker.analyst_price_targets or {}
                    ratings.target_mean = self._safe_float(targets.get("mean"))
                    ratings.target_high = self._safe_float(targets.get("high"))
                    ratings.target_low = self._safe_float(targets.get("low"))
                except Exception:
                    pass

                try:
                    info = ticker.info or {}
                    ratings.recommendation = str(info.get("recommendationKey") or "")
                    if ratings.target_mean is None:
                        ratings.target_mean = self._safe_float(info.get("targetMeanPrice"))
                    if ratings.target_high is None:
                        ratings.target_high = self._safe_float(info.get("targetHighPrice"))
                    if ratings.target_low is None:
                        ratings.target_low = self._safe_float(info.get("targetLowPrice"))
                except Exception:
                    pass

            # 关联新闻（兼容 yfinance 1.x content 嵌套结构与旧版结构）
            try:
                raw_news = ticker.news or []
                for item in raw_news[:12]:
                    content = item.get("content") if isinstance(item.get("content"), dict) else item
                    title = str(content.get("title") or "").strip()
                    if not title:
                        continue
                    pub_obj = content.get("provider")
                    publisher = (
                        str(pub_obj.get("displayName") or "")
                        if isinstance(pub_obj, dict)
                        else str(content.get("publisher") or "")
                    )
                    url_obj = content.get("canonicalUrl") or content.get("clickThroughUrl")
                    link = (
                        str(url_obj.get("url") or "")
                        if isinstance(url_obj, dict)
                        else str(content.get("link") or "")
                    )
                    pub_ts = 0
                    pub_date = content.get("pubDate")
                    if isinstance(pub_date, str) and pub_date:
                        try:
                            pub_ts = int(datetime.fromisoformat(pub_date.replace("Z", "+00:00")).timestamp())
                        except Exception:
                            pub_ts = 0
                    elif content.get("providerPublishTime"):
                        pub_ts = int(content.get("providerPublishTime") or 0)
                    summary_txt = str(content.get("summary") or "")
                    news_items.append(
                        NewsItemModel(
                            title=title,
                            publisher=publisher,
                            link=link,
                            published_at=pub_ts,
                            summary=summary_txt[:220],
                        )
                    )
            except Exception:
                pass

            return FundamentalsResponse(
                symbol=sym,
                period_type=period_type,
                income=income_periods,
                balance=balance_periods,
                cashflow=cashflow_periods,
                ratings=ratings,
                news=news_items,
            )

        async with self._sem:
            res = await asyncio.to_thread(_sync_fundamentals)
        self._fundamentals_cache[cache_key] = (time.time(), res)
        return res
