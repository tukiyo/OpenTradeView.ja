"""マーケットハブ＆ヒートマップ API ルーター（スクリーナー・カレンダー・ニュース・Treemap・プリセット管理）。"""

from fastapi import APIRouter, HTTPException, Query, Request

from app.models import (
    AggregatedNewsResponse,
    CalendarResponse,
    HeatmapPresetCreateRequest,
    HeatmapPresetModel,
    HeatmapPresetUpdateRequest,
    HeatmapResponse,
    ScreenerResponse,
)

router = APIRouter(tags=["market_hub"])


@router.get("/api/market/screener", response_model=ScreenerResponse)
async def get_market_screener(
    request: Request,
    pool: str = Query(default="sp_core", pattern="^(jp_core|sp_core|watchlist|all)$"),
    sort: str = Query(
        default="change_percent",
        pattern="^(symbol|price|change_percent|amplitude_pct|volume|dollar_volume|market_cap|pe_ratio|rsi14)$",
    ),
    order: str = Query(default="desc", pattern="^(asc|desc)$"),
    q: str = Query(default=""),
    sector: str = Query(default="all"),
    rsi_filter: str = Query(default="all", pattern="^(all|overbought|oversold)$"),
):
    hub = request.app.state.market_hub
    return await hub.get_screener(pool=pool, sort=sort, order=order, q=q, sector=sector, rsi_filter=rsi_filter)


@router.get("/api/market/calendar", response_model=CalendarResponse)
async def get_market_calendar(
    request: Request,
    scope: str = Query(default="watchlist", pattern="^(watchlist|core)$"),
):
    hub = request.app.state.market_hub
    return await hub.get_calendar(scope=scope)


@router.get("/api/market/news", response_model=AggregatedNewsResponse)
async def get_market_news(
    request: Request,
    scope: str = Query(default="watchlist", pattern="^(watchlist|symbol)$"),
    symbol: str = Query(default="AAPL"),
):
    hub = request.app.state.market_hub
    return await hub.get_news(scope=scope, symbol=symbol)


@router.get("/api/market/heatmap", response_model=HeatmapResponse)
async def get_market_heatmap(
    request: Request,
    preset: str = Query(default="sp_core"),
    group_id: str = Query(default="all"),
):
    hub = request.app.state.market_hub
    return await hub.get_heatmap(preset=preset, group_id=group_id)


@router.get("/api/heatmaps", response_model=list[HeatmapPresetModel])
def list_heatmap_presets(request: Request):
    hub = request.app.state.market_hub
    return hub.list_heatmap_presets()


@router.post("/api/heatmaps", response_model=HeatmapPresetModel)
def create_heatmap_preset(request: Request, payload: HeatmapPresetCreateRequest):
    hub = request.app.state.market_hub
    if not payload.name.strip():
        raise HTTPException(status_code=400, detail="ヒートマップ名は空にできません")
    return hub.create_heatmap_preset(payload.name, payload.symbols)


@router.put("/api/heatmaps/{preset_id}", response_model=HeatmapPresetModel)
def update_heatmap_preset(request: Request, preset_id: str, payload: HeatmapPresetUpdateRequest):
    hub = request.app.state.market_hub
    updated = hub.update_heatmap_preset(preset_id, name=payload.name, symbols=payload.symbols)
    if not updated:
        raise HTTPException(status_code=404, detail="カスタムヒートマップが見つかりません")
    return updated


@router.delete("/api/heatmaps/{preset_id}")
def delete_heatmap_preset(request: Request, preset_id: str):
    hub = request.app.state.market_hub
    if not hub.delete_heatmap_preset(preset_id):
        raise HTTPException(status_code=404, detail="カスタムヒートマップが見つかりません")
    return {"deleted": preset_id}
