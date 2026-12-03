"""Pydantic 数据模型定义。"""

from typing import Any, Literal
from pydantic import BaseModel, Field


class BarModel(BaseModel):
    ts: int
    open: float
    high: float
    low: float
    close: float
    volume: float = 0.0
    session: str = "regular"
    trade_date: str = ""


class BarsResponse(BaseModel):
    symbol: str
    interval: str
    session_mode: Literal["eth", "rth"]
    market_type: str
    cache_hit: bool
    has_more: bool = False
    bars: list[BarModel]


class QuoteModel(BaseModel):
    symbol: str
    name: str = ""
    price: float | None = None
    prev_close: float | None = None
    change: float | None = None
    change_percent: float | None = None
    market_type: str = "us_equity"
    session: str = "regular"
    session_label: str = "盘中"
    currency: str = "USD"
    updated_at: int = 0


class SearchResultModel(BaseModel):
    symbol: str
    name: str
    exchange: str = ""
    quote_type: str = ""
    market_type: str = "us_equity"


FlagColor = Literal["red", "orange", "green", "blue"]


class WatchlistItemModel(BaseModel):
    symbol: str
    name: str
    category: str = "美股/ETF"
    sort_order: int = 0
    added_at: int = 0
    group_id: str = "default"
    flag_color: FlagColor | None = None


class WatchlistCreateRequest(BaseModel):
    symbol: str = Field(..., min_length=1, max_length=32)
    name: str = Field(default="", max_length=120)
    category: str = Field(default="自选", max_length=40)
    group_id: str = Field(default="default", max_length=40)
    flag_color: FlagColor | None = None


class WatchlistUpdateRequest(BaseModel):
    group_id: str | None = Field(default=None, max_length=40)
    flag_color: FlagColor | Literal[""] | None = None


class WatchlistReorderRequest(BaseModel):
    symbols: list[str]


class WatchlistGroupModel(BaseModel):
    id: str
    name: str
    sort_order: int = 0
    created_at: int = 0


class WatchlistGroupCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=40)


class WatchlistGroupUpdateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=40)


class DrawingModel(BaseModel):
    id: str
    symbol: str
    layout_id: str = "default"
    tool_type: str
    points: list[dict[str, Any]]
    style: dict[str, Any] = Field(default_factory=dict)
    locked: bool = False
    visible: bool = True
    created_at: int
    updated_at: int


DrawingToolType = Literal[
    "trend_line",
    "ray",
    "info_line",
    "extended_line",
    "horizontal_line",
    "horizontal_ray",
    "vertical_line",
    "parallel_channel",
    "pitchfork",
    "fib_retracement",
    "fib_extension",
    "fib_channel",
    "fib_time_zone",
    "fib_speed_fan",
    "fib_trend_time",
    "fib_circles",
    "fib_spiral",
    "fib_speed_arcs",
    "fib_wedge",
    "pitchfan",
    "gann_box",
    "gann_square_fixed",
    "gann_square",
    "gann_fan",
    "brush",
    "highlighter",
    "rectangle",
    "ellipse",
    "triangle",
    "path",
    "arrow_line",
    "arrow_up",
    "arrow_down",
    "text_note",
    "price_label",
    "callout",
    "long_position",
    "short_position",
    "price_range",
    "date_range",
    "date_price_range",
    "frvp",
    "anchored_vwap",
    "elliott_wave",
    "harmonic_xabcd",
    "head_shoulders",
    "abcd_pattern",
]


class DrawingCreateRequest(BaseModel):
    id: str | None = None
    symbol: str
    layout_id: str = "default"
    tool_type: DrawingToolType
    points: list[dict[str, Any]]
    style: dict[str, Any] = Field(default_factory=dict)
    locked: bool = False
    visible: bool = True


class DrawingUpdateRequest(BaseModel):
    points: list[dict[str, Any]] | None = None
    style: dict[str, Any] | None = None
    locked: bool | None = None
    visible: bool | None = None


class LayoutModel(BaseModel):
    id: str
    name: str
    config: dict[str, Any]
    updated_at: int


class LayoutSaveRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=80)
    config: dict[str, Any]


class MarketEventModel(BaseModel):
    ts: int
    date: str
    event_type: Literal["E", "D", "S"]
    title: str
    detail: str = ""
    value: float | None = None


class FinancialPeriodModel(BaseModel):
    period: str
    metrics: dict[str, float | None]


class AnalystRatingsModel(BaseModel):
    strong_buy: int = 0
    buy: int = 0
    hold: int = 0
    sell: int = 0
    strong_sell: int = 0
    target_mean: float | None = None
    target_high: float | None = None
    target_low: float | None = None
    recommendation: str = ""


class NewsItemModel(BaseModel):
    title: str
    publisher: str = ""
    link: str = ""
    published_at: int = 0
    summary: str = ""


class FundamentalsResponse(BaseModel):
    symbol: str
    period_type: Literal["annual", "quarterly"]
    income: list[FinancialPeriodModel]
    balance: list[FinancialPeriodModel]
    cashflow: list[FinancialPeriodModel]
    ratings: AnalystRatingsModel
    news: list[NewsItemModel]


# ==================== M4: 脚本与回测数据模型 ====================

ScriptEngine = Literal["pine", "python"]


class ScriptModel(BaseModel):
    id: str
    name: str
    engine: ScriptEngine
    code: str
    params: dict[str, Any] = Field(default_factory=dict)
    source_url: str = ""
    inputs: dict[str, Any] = Field(default_factory=dict)
    mounted: bool = False
    mount_order: int = 0
    updated_at: int


class ScriptCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    engine: ScriptEngine
    code: str = Field(..., min_length=1, max_length=200000)
    params: dict[str, Any] = Field(default_factory=dict)
    source_url: str = Field(default="", max_length=2000)
    inputs: dict[str, Any] = Field(default_factory=dict)
    mounted: bool = False
    mount_order: int = 0


class ScriptUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    code: str | None = Field(default=None, min_length=1, max_length=200000)
    params: dict[str, Any] | None = None
    source_url: str | None = Field(default=None, max_length=2000)
    inputs: dict[str, Any] | None = None
    mounted: bool | None = None
    mount_order: int | None = None


class ScriptImportUrlRequest(BaseModel):
    url: str = Field(..., min_length=8, max_length=2000)


class ScriptImportUrlResponse(BaseModel):
    name: str
    source_url: str
    raw_url: str
    code: str
    line_count: int


class BacktestRequest(BaseModel):
    symbol: str = Field(..., min_length=1, max_length=32)
    interval: str = Field(default="1d", pattern="^(1m|2m|3m|5m|10m|15m|30m|1h|2h|4h|6h|12h|1d|1wk|1mo)$")
    session_mode: Literal["eth", "rth"] = "eth"
    script_id: str | None = None
    code: str | None = None
    initial_cash: float = Field(default=100000.0, gt=0, le=100000000)
    commission: float = Field(default=0.001, ge=0.0, le=0.05)
    slippage_bps: float = Field(default=0.0, ge=0.0, le=200.0)
    params: dict[str, Any] = Field(default_factory=dict)


class BacktestTradeModel(BaseModel):
    side: Literal["long", "short"]
    size: float
    entry_time: int
    exit_time: int
    entry_price: float
    exit_price: float
    pnl: float
    return_pct: float


class BacktestEquityPointModel(BaseModel):
    time: int
    equity: float


class BacktestMetricsModel(BaseModel):
    total_return_pct: float
    annual_return_pct: float
    win_rate_pct: float
    profit_factor: float
    max_drawdown_pct: float
    sharpe_ratio: float
    total_trades: int
    final_equity: float


class BacktestRunModel(BaseModel):
    id: str
    script_id: str | None = None
    symbol: str
    interval: str
    metrics: BacktestMetricsModel
    trades: list[BacktestTradeModel]
    equity_curve: list[BacktestEquityPointModel]
    created_at: int


# ==================== M5: 24/7 告警与飞书通知模型 ====================

AlertConditionKind = Literal[
    "price_above",
    "price_below",
    "price_cross_up",
    "price_cross_down",
    "pct_change_above",
    "pct_change_below",
    "drawing_cross_up",
    "drawing_cross_down",
    "rsi_above",
    "rsi_below",
    "ma_cross_up",
    "ma_cross_down",
    "macd_cross_up",
    "macd_cross_down",
]


class AlertConditionModel(BaseModel):
    kind: AlertConditionKind
    value: float = 0.0
    drawing_id: str | None = None
    period: int = 14
    fast: int = 12
    slow: int = 26
    signal: int = 9
    once: bool = False
    cooldown_sec: int = 60
    note: str = ""


class AlertChannelsModel(BaseModel):
    popup: bool = True
    sound: bool = True
    feishu: bool = False
    feishu_webhook_url: str = ""
    feishu_webhook_secret: str = ""


class AlertCreateRequest(BaseModel):
    symbol: str = Field(..., min_length=1, max_length=32)
    interval: str = Field(default="5m", pattern="^(1m|2m|3m|5m|10m|15m|30m|1h|2h|4h|6h|12h|1d|1wk|1mo)$")
    condition: AlertConditionModel
    channels: AlertChannelsModel = Field(default_factory=AlertChannelsModel)


class AlertUpdateRequest(BaseModel):
    status: Literal["active", "paused", "triggered"] | None = None
    condition: AlertConditionModel | None = None
    channels: AlertChannelsModel | None = None


class AlertModel(BaseModel):
    id: str
    symbol: str
    interval: str
    condition: AlertConditionModel
    channels: AlertChannelsModel
    status: Literal["active", "paused", "triggered"]
    last_triggered_at: int | None = None
    created_at: int


class AlertLogModel(BaseModel):
    id: str
    alert_id: str
    symbol: str
    message: str
    payload: dict[str, Any] = Field(default_factory=dict)
    triggered_at: int


class FeishuTestRequest(BaseModel):
    webhook_url: str = ""
    secret: str = ""
    message: str = "OpenView 告警通道连通性测试通知"


# ==================== M8: 指标模板与实时纸面模拟交易模型 ====================


class IndicatorTemplateModel(BaseModel):
    id: str
    name: str
    indicators: list[dict[str, Any]]
    updated_at: int


class IndicatorTemplateCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=80)
    indicators: list[dict[str, Any]] = Field(..., min_length=1)


class PaperAccountModel(BaseModel):
    id: str
    name: str
    initial_cash: float
    cash: float
    updated_at: int


class PaperPositionModel(BaseModel):
    id: str
    account_id: str
    symbol: str
    side: Literal["long", "short"]
    qty: float
    avg_price: float
    stop_loss: float | None = None
    take_profit: float | None = None
    opened_at: int


class PaperOrderModel(BaseModel):
    id: str
    account_id: str
    symbol: str
    side: Literal["buy", "sell"]
    order_type: Literal["market", "limit"]
    qty: float
    limit_price: float | None = None
    stop_loss: float | None = None
    take_profit: float | None = None
    status: Literal["pending", "filled", "cancelled"]
    filled_price: float | None = None
    realized_pnl: float | None = None
    created_at: int
    filled_at: int | None = None


class PaperOrderCreateRequest(BaseModel):
    symbol: str = Field(..., min_length=1, max_length=32)
    side: Literal["buy", "sell"]
    order_type: Literal["market", "limit"] = "market"
    qty: float = Field(..., gt=0, le=1000000)
    limit_price: float | None = Field(default=None, gt=0)
    stop_loss: float | None = Field(default=None, gt=0)
    take_profit: float | None = Field(default=None, gt=0)
    reference_price: float | None = Field(default=None, gt=0)


class PaperPositionPatchRequest(BaseModel):
    stop_loss: float | None = Field(default=None, gt=0)
    take_profit: float | None = Field(default=None, gt=0)
    clear_stop_loss: bool = False
    clear_take_profit: bool = False


class PaperCloseRequest(BaseModel):
    reference_price: float | None = Field(default=None, gt=0)


class PaperResetRequest(BaseModel):
    initial_cash: float = Field(default=100000.0, gt=0, le=100000000)


class PaperEvaluateRequest(BaseModel):
    symbol: str = Field(..., min_length=1, max_length=32)
    price: float = Field(..., gt=0)


class PaperAccountSnapshot(BaseModel):
    account: PaperAccountModel
    positions: list[PaperPositionModel]
    orders: list[PaperOrderModel]
    triggered_events: list[str] = Field(default_factory=list)


# ==================== M9: 复盘笔记、市场全景与大盘云图模型 ====================


class SymbolNoteModel(BaseModel):
    id: str
    symbol: str
    title: str
    content: str
    created_at: int
    updated_at: int


class SymbolNoteCreateRequest(BaseModel):
    symbol: str = Field(..., min_length=1, max_length=32)
    title: str = Field(..., min_length=1, max_length=120)
    content: str = Field(default="", max_length=20000)


class SymbolNoteUpdateRequest(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=120)
    content: str | None = Field(default=None, max_length=20000)


class HeatmapPresetModel(BaseModel):
    id: str
    name: str
    kind: str = "custom"
    symbols: list[str]
    updated_at: int


class HeatmapPresetCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=60)
    symbols: list[str] = Field(default_factory=list, max_length=200)


class HeatmapPresetUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=60)
    symbols: list[str] | None = Field(default=None, max_length=200)


class HeatmapItemModel(BaseModel):
    symbol: str
    name: str
    sector: str
    price: float | None = None
    prev_close: float | None = None
    change_percent: float = 0.0
    volume: float = 0.0
    dollar_volume: float = 0.0
    market_cap: float = 0.0


class HeatmapSectorModel(BaseModel):
    name: str
    total_market_cap: float
    total_dollar_volume: float
    avg_change_percent: float
    items: list[HeatmapItemModel]


class HeatmapResponse(BaseModel):
    preset_id: str
    preset_name: str
    kind: str
    updated_at: int
    total_items: int
    sectors: list[HeatmapSectorModel]


class ScreenerRowModel(BaseModel):
    symbol: str
    name: str
    sector: str
    price: float | None = None
    change_percent: float | None = None
    amplitude_pct: float | None = None
    volume: float | None = None
    dollar_volume: float | None = None
    market_cap: float | None = None
    pe_ratio: float | None = None
    rsi14: float | None = None


class ScreenerResponse(BaseModel):
    pool: str
    updated_at: int
    items: list[ScreenerRowModel]


class CalendarEventItemModel(BaseModel):
    symbol: str
    name: str
    ts: int
    date: str
    event_type: Literal["E", "D", "S"]
    title: str
    detail: str = ""
    value: float | None = None


class CalendarDayGroupModel(BaseModel):
    date: str
    events: list[CalendarEventItemModel]


class CalendarResponse(BaseModel):
    scope: str
    updated_at: int
    days: list[CalendarDayGroupModel]


class AggregatedNewsItemModel(BaseModel):
    symbol: str
    title: str
    publisher: str = ""
    link: str = ""
    published_at: int = 0
    summary: str = ""


class AggregatedNewsResponse(BaseModel):
    scope: str
    updated_at: int
    items: list[AggregatedNewsItemModel]
