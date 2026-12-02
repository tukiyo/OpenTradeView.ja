"""可插拔行情数据源抽象接口。"""

from abc import ABC, abstractmethod
from typing import Any

from app.models import BarModel, QuoteModel, SearchResultModel


class MarketDataProvider(ABC):
    """行情数据提供者基类，便于后续接入除 Yahoo 之外的其他数据源。"""

    @abstractmethod
    async def fetch_bars(self, symbol: str, interval: str, period: str | None = None) -> list[BarModel]:
        """拉取指定标的和周期的历史 K 线。"""

    @abstractmethod
    async def fetch_quote(self, symbol: str) -> QuoteModel:
        """拉取单标的最新报价快照。"""

    @abstractmethod
    async def search_symbols(self, query: str) -> list[SearchResultModel]:
        """搜索标的联想列表。"""

    @abstractmethod
    async def fetch_summary(self, symbol: str) -> dict[str, Any]:
        """拉取标的基本面与概况信息。"""
