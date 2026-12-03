"""可插拔行情数据源抽象接口。"""

from abc import ABC, abstractmethod
from typing import Any, Literal

from app.models import (
    AnalystRatingsModel,
    BarModel,
    FundamentalsResponse,
    MarketEventModel,
    QuoteModel,
    SearchResultModel,
)


class MarketDataProvider(ABC):
    """行情数据提供者基类，便于后续接入除 Yahoo 之外的其他数据源。"""

    @abstractmethod
    async def fetch_bars(self, symbol: str, interval: str, period: str | None = None) -> list[BarModel]:
        """拉取指定标的和周期的历史 K 线。"""

    async def fetch_bars_deep_history(self, symbol: str, interval: str) -> list[BarModel]:
        """拉取该数据源允许的最大深度历史 K 线，默认回退到 fetch_bars。"""
        return await self.fetch_bars(symbol, interval, period=None)

    @abstractmethod
    async def fetch_quote(self, symbol: str) -> QuoteModel:
        """拉取单标的最新报价快照。"""

    @abstractmethod
    async def search_symbols(self, query: str) -> list[SearchResultModel]:
        """搜索标的联想列表。"""

    @abstractmethod
    async def fetch_summary(self, symbol: str) -> dict[str, Any]:
        """拉取标的基本面与概况信息。"""

    async def fetch_events(self, symbol: str) -> list[MarketEventModel]:
        """拉取财报(E)/分红(D)/拆股(S)事件。"""
        return []

    async def fetch_fundamentals(
        self, symbol: str, period_type: Literal["annual", "quarterly"] = "annual"
    ) -> FundamentalsResponse:
        """拉取财务三表、分析师评级与关联新闻。"""
        return FundamentalsResponse(
            symbol=symbol.strip().upper(),
            period_type=period_type,
            income=[],
            balance=[],
            cashflow=[],
            ratings=AnalystRatingsModel(),
            news=[],
        )
