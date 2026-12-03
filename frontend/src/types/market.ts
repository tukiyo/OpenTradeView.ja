export type Interval =
  | "1m"
  | "2m"
  | "3m"
  | "5m"
  | "10m"
  | "15m"
  | "30m"
  | "1h"
  | "2h"
  | "4h"
  | "6h"
  | "12h"
  | "1d"
  | "1wk"
  | "1mo";

export type SessionMode = "eth" | "rth";
export type ChartStyle = "candles" | "hollow" | "heikin_ashi" | "line" | "area";
export type TimezoneMode = "America/New_York" | "Asia/Shanghai" | "local";
export type ThemeMode = "dark" | "light";
export type ColorScheme = "intl" | "cn"; // intl: 绿涨红跌; cn: 红涨绿跌

export type PersistableDrawingTool =
  | "trend_line"
  | "ray"
  | "info_line"
  | "extended_line"
  | "horizontal_line"
  | "horizontal_ray"
  | "vertical_line"
  | "parallel_channel"
  | "pitchfork"
  | "fib_retracement"
  | "fib_extension"
  | "fib_channel"
  | "fib_time_zone"
  | "fib_speed_fan"
  | "fib_trend_time"
  | "fib_circles"
  | "fib_spiral"
  | "fib_speed_arcs"
  | "fib_wedge"
  | "pitchfan"
  | "gann_box"
  | "gann_square_fixed"
  | "gann_square"
  | "gann_fan"
  | "brush"
  | "highlighter"
  | "rectangle"
  | "ellipse"
  | "triangle"
  | "path"
  | "arrow_line"
  | "arrow_up"
  | "arrow_down"
  | "text_note"
  | "price_label"
  | "callout"
  | "long_position"
  | "short_position"
  | "price_range"
  | "date_range"
  | "date_price_range"
  | "frvp"
  | "anchored_vwap"
  | "elliott_wave"
  | "harmonic_xabcd"
  | "head_shoulders"
  | "abcd_pattern";

export type DrawingTool = "crosshair" | "measure" | "zoom_box" | PersistableDrawingTool;
export type MagnetMode = "off" | "weak" | "strong";

export interface VisibilityLayers {
  drawings: boolean;
  indicators: boolean;
  scriptsAndPositions: boolean;
}

export type SplitMode = "1" | "2h" | "2v" | "3" | "4" | "6" | "8";

export interface SyncOptions {
  symbol: boolean;
  interval: boolean;
  crosshair: boolean;
  timeRange: boolean;
}

export type SessionType =
  | "overnight"
  | "pre"
  | "regular"
  | "post"
  | "maintenance"
  | "closed"
  | "24x7"
  | "futures";

export interface Bar {
  ts: number; // UTC Unix 秒
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  session: SessionType | string;
  trade_date: string;
}

export interface BarsResponse {
  symbol: string;
  interval: string;
  session_mode: SessionMode;
  market_type: string;
  cache_hit: boolean;
  has_more?: boolean;
  bars: Bar[];
}

export interface Quote {
  symbol: string;
  name: string;
  price: number | null;
  prev_close: number | null;
  change: number | null;
  change_percent: number | null;
  market_type: string;
  session: string;
  session_label: string;
  currency: string;
  updated_at: number;
}

export interface SearchResult {
  symbol: string;
  name: string;
  exchange: string;
  quote_type: string;
  market_type: string;
}

export type WatchlistFlagColor = "red" | "orange" | "green" | "blue";

export interface WatchlistItem {
  symbol: string;
  name: string;
  category: string;
  sort_order: number;
  added_at: number;
  group_id?: string;
  flag_color?: WatchlistFlagColor | null;
}

export interface WatchlistGroup {
  id: string;
  name: string;
  sort_order: number;
  created_at: number;
}

export interface SymbolSummary {
  symbol: string;
  name: string;
  exchange: string;
  sector: string;
  industry: string;
  currency: string;
  price: number | null;
  prev_close: number | null;
  day_high: number | null;
  day_low: number | null;
  year_high: number | null;
  year_low: number | null;
  market_cap: number | null;
  pe_ratio: number | null;
  forward_pe: number | null;
  dividend_yield: number | null;
  beta: number | null;
  avg_volume: number | null;
  market_type: string;
  session: string;
  session_label: string;
}

export type IndicatorKind = "MA" | "EMA" | "BOLL" | "VWAP" | "VOL" | "MACD" | "RSI" | "KDJ" | "ATR";

export interface IndicatorConfig {
  id: string;
  kind: IndicatorKind;
  name: string;
  pane: "main" | "sub";
  visible: boolean;
  params: Record<string, number>;
}

export interface DrawingPoint {
  time: number; // UTC Unix 秒
  price: number;
}

export interface DrawingStyle {
  color?: string;
  lineWidth?: number;
  lineStyle?: "solid" | "dashed" | "dotted";
  fillColor?: string;
  text?: string;
  fontSize?: number;
  extendRight?: boolean;
}

export interface DrawingObject {
  id: string;
  symbol: string;
  layout_id: string;
  tool_type: PersistableDrawingTool;
  points: DrawingPoint[];
  style: DrawingStyle;
  locked: boolean;
  visible: boolean;
  created_at: number;
  updated_at: number;
}

export interface ChartPaneState {
  id: string;
  symbol: string;
  interval: Interval;
  sessionMode: SessionMode;
  chartStyle: ChartStyle;
  indicators: IndicatorConfig[];
  bars: Bar[];
  barsLoading: boolean;
  loadingOlderBars?: boolean;
  hasMoreHistory?: boolean;
  barsError: string | null;
  cacheHit: boolean;
  marketType: string;
  drawings: DrawingObject[];
}

export interface SerializedPaneConfig {
  id: string;
  symbol: string;
  interval: Interval;
  sessionMode: SessionMode;
  chartStyle: ChartStyle;
  indicators: IndicatorConfig[];
}

export interface LayoutConfig {
  splitMode: SplitMode;
  syncOptions: SyncOptions;
  activePaneId: string;
  panes: SerializedPaneConfig[];
}

export interface LayoutRecord {
  id: string;
  name: string;
  config: LayoutConfig;
  updated_at: number;
}

export interface MarketEvent {
  ts: number;
  date: string;
  event_type: "E" | "D" | "S";
  title: string;
  detail: string;
  value: number | null;
}

export interface FinancialPeriod {
  period: string;
  metrics: Record<string, number | null>;
}

export interface AnalystRatings {
  strong_buy: number;
  buy: number;
  hold: number;
  sell: number;
  strong_sell: number;
  target_mean: number | null;
  target_high: number | null;
  target_low: number | null;
  recommendation: string;
}

export interface NewsItem {
  title: string;
  publisher: string;
  link: string;
  published_at: number;
  summary: string;
}

export interface FundamentalsResponse {
  symbol: string;
  period_type: "annual" | "quarterly";
  income: FinancialPeriod[];
  balance: FinancialPeriod[];
  cashflow: FinancialPeriod[];
  ratings: AnalystRatings;
  news: NewsItem[];
}

export type ScriptEngine = "pine" | "python";

export interface ScriptRecord {
  id: string;
  name: string;
  engine: ScriptEngine;
  code: string;
  params: Record<string, unknown>;
  source_url?: string;
  inputs?: Record<string, unknown>;
  mounted?: boolean;
  mount_order?: number;
  updated_at: number;
}

export interface ScriptImportUrlResponse {
  name: string;
  source_url: string;
  raw_url: string;
  code: string;
  line_count: number;
}

export interface BacktestTrade {
  side: "long" | "short";
  size: number;
  entry_time: number;
  exit_time: number;
  entry_price: number;
  exit_price: number;
  pnl: number;
  return_pct: number;
}

export interface BacktestEquityPoint {
  time: number;
  equity: number;
}

export interface BacktestMetrics {
  total_return_pct: number;
  annual_return_pct: number;
  win_rate_pct: number;
  profit_factor: number;
  max_drawdown_pct: number;
  sharpe_ratio: number;
  total_trades: number;
  final_equity: number;
}

export interface BacktestRunRecord {
  id: string;
  script_id: string | null;
  symbol: string;
  interval: string;
  metrics: BacktestMetrics;
  trades: BacktestTrade[];
  equity_curve: BacktestEquityPoint[];
  created_at: number;
}

export type PinePlotStyle =
  | "line"
  | "linebr"
  | "stepline"
  | "histogram"
  | "columns"
  | "circles"
  | "cross"
  | "area"
  | "hline";

export interface ScriptPlotSeries {
  title: string;
  color: string;
  pane: "main" | "sub";
  style?: PinePlotStyle;
  lineWidth?: number;
  lineStyle?: "solid" | "dashed" | "dotted";
  display?: string;
  data: Array<{ time: number; value: number | null }>;
}

export interface PineInputMeta {
  id: string;
  name: string;
  title: string;
  varId?: string;
  type: "int" | "float" | "bool" | "string" | "color" | "source" | "timeframe" | "session" | string;
  defval: unknown;
  group?: string;
  inline?: string;
  tooltip?: string;
  minval?: number;
  maxval?: number;
  step?: number;
  options?: Array<string | number>;
}

export interface PineFillPoint {
  time: number;
  top: number;
  bottom: number;
  color: string;
}

export interface PineFillSpec {
  title: string;
  plot1: string;
  plot2: string;
  color: string;
  points: PineFillPoint[];
}

export interface PineBgColorPoint {
  time: number;
  color: string;
}

export interface PineBarColorPoint {
  time: number;
  color: string;
}

export interface PineShapePoint {
  title: string;
  time: number;
  location: "AboveBar" | "BelowBar" | "Top" | "Bottom" | "Absolute" | string;
  shape: string;
  char?: string;
  color: string;
  text: string;
  textcolor: string;
  size: "tiny" | "small" | "normal" | "large" | "auto" | string;
}

export interface PineLineDrawing {
  id: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  xloc: "bi" | "bt" | string;
  extend: "none" | "l" | "r" | "b" | "left" | "right" | "both" | string;
  color: string;
  style: string;
  width: number;
}

export interface PineLabelDrawing {
  id: number;
  x: number;
  y: number;
  text: string;
  xloc: "bi" | "bt" | string;
  yloc: "pr" | "ab" | "bl" | "price" | "abovebar" | "belowbar" | string;
  color: string;
  style: string;
  textcolor: string;
  size: "tiny" | "small" | "normal" | "large" | "huge" | "auto" | string;
  textalign?: string;
}

export interface PineBoxDrawing {
  id: number;
  left: number;
  top: number;
  right: number;
  bottom: number;
  xloc: "bi" | "bt" | string;
  extend?: string;
  border_color: string;
  border_style: string;
  border_width: number;
  bgcolor: string;
  text: string;
  text_color: string;
  text_size: string;
  text_halign?: string;
  text_valign?: string;
}

export interface PineTableCell {
  text: string;
  width?: number;
  height?: number;
  text_color?: string;
  text_halign?: string;
  text_valign?: string;
  text_size?: string;
  bgcolor?: string;
  tooltip?: string;
  _merged?: boolean;
  _merge_parent?: { row: number; col: number; colspan?: number; rowspan?: number } | null;
}

export interface PineTableDrawing {
  id: number;
  position: string;
  columns: number;
  rows: number;
  bgcolor: string;
  frame_color: string;
  frame_width: number;
  border_color: string;
  border_width: number;
  cells: PineTableCell[][];
}

export interface ScriptTradeMarker {
  time: number;
  position: "aboveBar" | "belowBar";
  shape: "arrowUp" | "arrowDown" | "circle";
  color: string;
  text: string;
}

export interface ScriptOverlayState {
  name: string;
  visible: boolean;
  plots: ScriptPlotSeries[];
  markers: ScriptTradeMarker[];
}

export interface MountedScriptOverlay {
  id: string;
  scriptId: string | null;
  name: string;
  shortTitle?: string;
  visible: boolean;
  overlay: boolean;
  running?: boolean;
  error?: string | null;
  inputs: Record<string, unknown>;
  inputMetas: PineInputMeta[];
  plots: ScriptPlotSeries[];
  fills: PineFillSpec[];
  bgcolors: PineBgColorPoint[];
  barcolors: PineBarColorPoint[];
  shapes: PineShapePoint[];
  lines: PineLineDrawing[];
  labels: PineLabelDrawing[];
  boxes: PineBoxDrawing[];
  tables: PineTableDrawing[];
  markers: ScriptTradeMarker[];
  warnings?: string[];
}

export type AlertConditionKind =
  | "price_above"
  | "price_below"
  | "price_cross_up"
  | "price_cross_down"
  | "pct_change_above"
  | "pct_change_below"
  | "drawing_cross_up"
  | "drawing_cross_down"
  | "rsi_above"
  | "rsi_below"
  | "ma_cross_up"
  | "ma_cross_down"
  | "macd_cross_up"
  | "macd_cross_down";

export interface AlertCondition {
  kind: AlertConditionKind;
  value: number;
  drawing_id?: string | null;
  period: number;
  fast: number;
  slow: number;
  signal: number;
  once: boolean;
  cooldown_sec: number;
  note: string;
}

export interface AlertChannels {
  popup: boolean;
  sound: boolean;
  feishu: boolean;
  feishu_webhook_url?: string;
  feishu_webhook_secret?: string;
}

export interface AlertRule {
  id: string;
  symbol: string;
  interval: Interval | string;
  condition: AlertCondition;
  channels: AlertChannels;
  status: "active" | "paused" | "triggered";
  last_triggered_at: number | null;
  created_at: number;
}

export interface AlertLogItem {
  id: string;
  alert_id: string;
  symbol: string;
  message: string;
  payload: Record<string, unknown>;
  triggered_at: number;
}

export interface AlertToastPayload {
  id: string;
  alert_id: string;
  symbol: string;
  interval: string;
  message: string;
  price?: number | null;
  sound?: boolean;
  triggered_at: number;
  new_status?: "active" | "paused" | "triggered";
}

export interface ChartAppearanceSettings {
  priceScaleMode: "normal" | "logarithmic" | "percentage";
  invertScale: boolean;
  showBarCountdown: boolean;
  showQuickOrderBar: boolean;
  gridMode: "both" | "horz" | "none";
  crosshairStyle: "dashed" | "solid";
  customUpColor?: string;
  customDownColor?: string;
}

export interface CompareSymbolSeries {
  symbol: string;
  color: string;
  bars: Bar[];
  loading?: boolean;
}

export interface IndicatorTemplateRecord {
  id: string;
  name: string;
  indicators: IndicatorConfig[];
  updated_at: number;
}

export interface PaperAccount {
  id: string;
  name: string;
  initial_cash: number;
  cash: number;
  updated_at: number;
}

export interface PaperPosition {
  id: string;
  account_id: string;
  symbol: string;
  side: "long" | "short";
  qty: number;
  avg_price: number;
  stop_loss: number | null;
  take_profit: number | null;
  opened_at: number;
}

export interface PaperOrder {
  id: string;
  account_id: string;
  symbol: string;
  side: "buy" | "sell";
  order_type: "market" | "limit";
  qty: number;
  limit_price: number | null;
  stop_loss: number | null;
  take_profit: number | null;
  status: "pending" | "filled" | "cancelled";
  filled_price: number | null;
  realized_pnl: number | null;
  created_at: number;
  filled_at: number | null;
}

export interface PaperAccountSnapshot {
  account: PaperAccount;
  positions: PaperPosition[];
  orders: PaperOrder[];
  triggered_events: string[];
}

export type RightPanelTab =
  | "watchlist"
  | "data_window"
  | "alerts"
  | "news"
  | "calendar"
  | "screener"
  | "notes"
  | "heatmap"
  | "fundamentals"
  | "objects";

export interface SymbolNote {
  id: string;
  symbol: string;
  title: string;
  content: string;
  created_at: number;
  updated_at: number;
}

export type HeatmapWeightMode = "market_cap" | "dollar_volume" | "equal";

export interface HeatmapPreset {
  id: string;
  name: string;
  kind: string;
  symbols: string[];
  updated_at: number;
}

export interface HeatmapItem {
  symbol: string;
  name: string;
  sector: string;
  price: number | null;
  prev_close: number | null;
  change_percent: number;
  volume: number;
  dollar_volume: number;
  market_cap: number;
}

export interface HeatmapSector {
  name: string;
  total_market_cap: number;
  total_dollar_volume: number;
  avg_change_percent: number;
  items: HeatmapItem[];
}

export interface HeatmapResponse {
  preset_id: string;
  preset_name: string;
  kind: string;
  updated_at: number;
  total_items: number;
  sectors: HeatmapSector[];
}

export interface ScreenerRow {
  symbol: string;
  name: string;
  sector: string;
  price: number | null;
  change_percent: number | null;
  amplitude_pct: number | null;
  volume: number | null;
  dollar_volume: number | null;
  market_cap: number | null;
  pe_ratio: number | null;
  rsi14: number | null;
}

export interface ScreenerResponse {
  pool: string;
  updated_at: number;
  items: ScreenerRow[];
}

export interface CalendarEventItem {
  symbol: string;
  name: string;
  ts: number;
  date: string;
  event_type: "E" | "D" | "S";
  title: string;
  detail: string;
  value: number | null;
}

export interface CalendarDayGroup {
  date: string;
  events: CalendarEventItem[];
}

export interface CalendarResponse {
  scope: string;
  updated_at: number;
  days: CalendarDayGroup[];
}

export interface AggregatedNewsItem {
  symbol: string;
  title: string;
  publisher: string;
  link: string;
  published_at: number;
  summary: string;
}

export interface AggregatedNewsResponse {
  scope: string;
  updated_at: number;
  items: AggregatedNewsItem[];
}
