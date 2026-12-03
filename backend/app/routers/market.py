"""行情检索、K 线、报价、基本面与缓存状态路由。"""

from typing import Literal
from fastapi import APIRouter, HTTPException, Query, Request

from app.models import BarsResponse, FundamentalsResponse, MarketEventModel, QuoteModel, SearchResultModel

router = APIRouter(prefix="/api", tags=["market"])


@router.get("/search", response_model=list[SearchResultModel])
async def search_symbols(request: Request, q: str = Query(default="", max_length=60)):
    provider = request.app.state.provider
    return await provider.search_symbols(q)


@router.get("/bars", response_model=BarsResponse)
async def get_bars(
    request: Request,
    symbol: str = Query(..., min_length=1, max_length=32),
    interval: str = Query(default="5m", pattern="^(1m|2m|3m|5m|10m|15m|30m|1h|2h|4h|6h|12h|1d|1wk|1mo)$"),
    session_mode: Literal["eth", "rth"] = Query(default="eth"),
    limit: int = Query(default=800, ge=10, le=5000),
    before_ts: int | None = Query(default=None, ge=1),
    refresh: bool = Query(default=False),
):
    bar_store = request.app.state.bar_store
    try:
        return await bar_store.get_bars(
            symbol=symbol,
            interval=interval,
            session_mode=session_mode,
            limit=limit,
            before_ts=before_ts,
            refresh=refresh,
        )
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"获取 {symbol} K线数据失败: {exc}") from exc


@router.get("/quote", response_model=QuoteModel)
async def get_quote(request: Request, symbol: str = Query(..., min_length=1, max_length=32)):
    provider = request.app.state.provider
    try:
        return await provider.fetch_quote(symbol)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"获取 {symbol} 实时报价失败: {exc}") from exc


@router.get("/summary/{symbol}")
async def get_summary(request: Request, symbol: str):
    provider = request.app.state.provider
    try:
        return await provider.fetch_summary(symbol)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"获取 {symbol} 基本面摘要失败: {exc}") from exc


@router.get("/events/{symbol}", response_model=list[MarketEventModel])
async def get_events(request: Request, symbol: str):
    provider = request.app.state.provider
    try:
        return await provider.fetch_events(symbol)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"获取 {symbol} 公司事件失败: {exc}") from exc


@router.get("/fundamentals/{symbol}", response_model=FundamentalsResponse)
async def get_fundamentals(
    request: Request,
    symbol: str,
    period_type: Literal["annual", "quarterly"] = Query(default="annual"),
):
    provider = request.app.state.provider
    try:
        return await provider.fetch_fundamentals(symbol, period_type=period_type)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"获取 {symbol} 财务数据失败: {exc}") from exc


@router.get("/cache/status")
async def get_cache_status(request: Request):
    bar_store = request.app.state.bar_store
    archiver = request.app.state.archiver
    stats = bar_store.get_cache_stats()
    return {
        **stats,
        "last_archive_run_at": archiver.last_run_at,
        "last_archived_bars": archiver.last_archived_bars,
    }
