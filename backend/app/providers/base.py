"""プラガブル相場データソース抽象インターフェース。"""

from abc import ABC, abstractmethod
from typing import Any, Literal

from app.models import (
    AnalystRatingsModel,
    BarModel,
    FundamentalsResponse,
    MarketEventModel,
    NewsItemModel,
    QuoteModel,
    SearchResultModel,
)


class MarketDataProvider(ABC):
    """相場データプロバイダー基底クラス。"""

    @abstractmethod
    async def fetch_bars(self, symbol: str, interval: str, period: str | None = None) -> list[BarModel]:
        """指定銘柄・時間足の過去ローソク足を取得する。"""

    async def fetch_bars_deep_history(self, symbol: str, interval: str) -> list[BarModel]:
        return await self.fetch_bars(symbol, interval, period=None)

    @abstractmethod
    async def fetch_quote(self, symbol: str) -> QuoteModel:
        """単一銘柄の最新気配スナップショットを取得する。"""

    @abstractmethod
    async def search_symbols(self, query: str) -> list[SearchResultModel]:
        """銘柄サジェスト候補を検索する。"""

    @abstractmethod
    async def fetch_summary(self, symbol: str) -> dict[str, Any]:
        """銘柄のファンダメンタルズと概要情報を取得する。"""

    async def fetch_events(self, symbol: str) -> list[MarketEventModel]:
        return []

    async def fetch_news(self, symbol: str) -> list[NewsItemModel]:
        """単一銘柄のニュースフィードを軽量取得する。デフォルトは fetch_fundamentals へフォールバック。"""
        return (await self.fetch_fundamentals(symbol, "annual")).news

    async def fetch_fundamentals(
        self, symbol: str, period_type: Literal["annual", "quarterly"] = "annual"
    ) -> FundamentalsResponse:
        return FundamentalsResponse(
            symbol=symbol.strip().upper(),
            period_type=period_type,
            income=[],
            balance=[],
            cashflow=[],
            ratings=AnalystRatingsModel(),
            news=[],
        )
