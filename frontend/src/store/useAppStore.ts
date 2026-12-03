import { create } from "zustand";
import { api } from "../services/api";
import { extractPineInputs, runPineScript } from "../utils/pineRunner";
import {
  closeReplayPosition,
  createInitialReplayAccount,
  evaluateBarStopTake,
  openReplayPosition,
  type ReplayAccountState,
} from "../utils/replayEngine";
import type {
  AlertChannels,
  AlertCondition,
  AlertConditionKind,
  AlertLogItem,
  AlertRule,
  AlertToastPayload,
  BacktestRunRecord,
  Bar,
  ChartAppearanceSettings,
  ChartPaneState,
  ChartStyle,
  ColorScheme,
  CompareSymbolSeries,
  DrawingObject,
  DrawingPoint,
  DrawingStyle,
  DrawingTool,
  FundamentalsResponse,
  HeatmapPreset,
  IndicatorConfig,
  IndicatorTemplateRecord,
  Interval,
  LayoutConfig,
  LayoutRecord,
  MagnetMode,
  MarketEvent,
  MountedScriptOverlay,
  PaperAccountSnapshot,
  PersistableDrawingTool,
  Quote,
  RightPanelTab,
  ScriptEngine,
  ScriptOverlayState,
  ScriptRecord,
  SessionMode,
  SplitMode,
  SymbolSummary,
  SyncOptions,
  ThemeMode,
  TimezoneMode,
  VisibilityLayers,
  WatchlistFlagColor,
  WatchlistGroup,
  WatchlistItem,
} from "../types/market";

const FAVORITE_TOOLS_KEY = "openview_favorite_tools";
const FAVORITE_INTERVALS_KEY = "openview_favorite_intervals";
const CHART_SETTINGS_KEY = "openview_chart_settings";
const RIGHT_DRAWER_OPEN_KEY = "openview_right_drawer_open";
const RIGHT_DRAWER_WIDTH_KEY = "openview_right_drawer_width";
const COMPARE_COLORS = ["#f59e0b", "#a855f7", "#06b6d4", "#ec4899", "#22c55e"];

const DEFAULT_FAVORITE_INTERVALS: Interval[] = ["3m", "5m", "15m", "1h", "1d"];
const DEFAULT_CHART_SETTINGS: ChartAppearanceSettings = {
  priceScaleMode: "normal",
  invertScale: false,
  showBarCountdown: true,
  showQuickOrderBar: true,
  gridMode: "both",
  crosshairStyle: "dashed",
  customUpColor: undefined,
  customDownColor: undefined,
};

function loadFavoriteIntervals(): Interval[] {
  try {
    const raw = window.localStorage.getItem(FAVORITE_INTERVALS_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr) && arr.length > 0) return arr as Interval[];
    }
  } catch {
    // ignore
  }
  return DEFAULT_FAVORITE_INTERVALS;
}

function loadChartSettings(): ChartAppearanceSettings {
  try {
    const raw = window.localStorage.getItem(CHART_SETTINGS_KEY);
    if (raw) {
      return { ...DEFAULT_CHART_SETTINGS, ...JSON.parse(raw) };
    }
  } catch {
    // ignore
  }
  return DEFAULT_CHART_SETTINGS;
}

function loadRightDrawerOpen(): boolean {
  try {
    const raw = window.localStorage.getItem(RIGHT_DRAWER_OPEN_KEY);
    if (raw !== null) return raw === "true";
  } catch {
    // ignore
  }
  return true;
}

function loadRightDrawerWidth(): number {
  try {
    const raw = window.localStorage.getItem(RIGHT_DRAWER_WIDTH_KEY);
    const num = raw ? Number(raw) : NaN;
    if (Number.isFinite(num) && num >= 260 && num <= 520) return num;
  } catch {
    // ignore
  }
  return 304;
}

const paperEvalLastRun = new Map<string, number>();

const DEFAULT_FAVORITES: DrawingTool[] = [
  "trend_line",
  "horizontal_line",
  "fib_retracement",
  "rectangle",
  "brush",
];

function loadInitialFavorites(): DrawingTool[] {
  try {
    const raw = window.localStorage.getItem(FAVORITE_TOOLS_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return arr as DrawingTool[];
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_FAVORITES;
}

function persistFavorites(list: DrawingTool[]) {
  try {
    window.localStorage.setItem(FAVORITE_TOOLS_KEY, JSON.stringify(list));
  } catch {
    // ignore storage errors
  }
}

export type DrawingCommand =
  | { kind: "add"; symbol: string; drawing: DrawingObject }
  | {
      kind: "update";
      id: string;
      before: { points: DrawingPoint[]; style: DrawingStyle; locked: boolean; visible: boolean };
      after: { points: DrawingPoint[]; style: DrawingStyle; locked: boolean; visible: boolean };
    }
  | { kind: "delete"; symbol: string; drawing: DrawingObject }
  | { kind: "clear"; symbol: string; layoutId: string; drawings: DrawingObject[] };

// 为同一会话内的 request.security 多周期拉取提供 15s 内存级 Promise 去重缓存
const securityBarsCache = new Map<string, { ts: number; promise: Promise<Bar[]> }>();
const groupQuoteLastPrefetch = new Map<string, number>();

async function fetchBarsCached(symbol: string, interval: string, sessionMode: SessionMode): Promise<Bar[]> {
  const key = `${symbol}::${interval}::${sessionMode}`;
  const now = Date.now();
  const cached = securityBarsCache.get(key);
  if (cached && now - cached.ts < 15_000) {
    return cached.promise;
  }
  const promise = api.getBars(symbol, interval, sessionMode, false).then((res) => res.bars);
  securityBarsCache.set(key, { ts: now, promise });
  return promise;
}

const DEFAULT_SYMBOLS_POOL = ["AAPL", "NVDA", "TSLA", "SPY", "GC=F", "BTC-USD", "ETH-USD", "QQQ"];

const SPLIT_COUNT_MAP: Record<SplitMode, number> = {
  "1": 1,
  "2h": 2,
  "2v": 2,
  "3": 3,
  "4": 4,
  "6": 6,
  "8": 8,
};

const DEFAULT_INDICATORS: IndicatorConfig[] = [
  { id: "vol-default", kind: "VOL", name: "成交量 VOL", pane: "sub", visible: true, params: {} },
  { id: "ma-default", kind: "MA", name: "移动平均线 MA", pane: "main", visible: true, params: { p1: 5, p2: 10, p3: 20, p4: 60 } },
  { id: "macd-default", kind: "MACD", name: "MACD", pane: "sub", visible: true, params: { fast: 12, slow: 26, signal: 9 } },
];

const INDICATOR_TEMPLATES: Record<
  IndicatorConfig["kind"],
  { name: string; pane: "main" | "sub"; params: Record<string, number> }
> = {
  MA: { name: "移动平均线 MA", pane: "main", params: { p1: 5, p2: 10, p3: 20, p4: 60 } },
  EMA: { name: "指数移动平均 EMA", pane: "main", params: { p1: 12, p2: 26, p3: 200 } },
  BOLL: { name: "布林带 BOLL", pane: "main", params: { period: 20, mult: 2 } },
  VWAP: { name: "成交量加权均价 VWAP", pane: "main", params: {} },
  VOL: { name: "成交量 VOL", pane: "sub", params: {} },
  MACD: { name: "MACD", pane: "sub", params: { fast: 12, slow: 26, signal: 9 } },
  RSI: { name: "相对强弱指标 RSI", pane: "sub", params: { period: 14 } },
  KDJ: { name: "随机指标 KDJ", pane: "sub", params: { n: 9, m1: 3, m2: 3 } },
  ATR: { name: "平均真实波幅 ATR", pane: "sub", params: { period: 14 } },
};

function makePane(id: string, symbol: string, interval: Interval = "5m", indicators?: IndicatorConfig[]): ChartPaneState {
  return {
    id,
    symbol,
    interval,
    sessionMode: "eth",
    chartStyle: "candles",
    indicators: (indicators ?? DEFAULT_INDICATORS).map((i) => ({ ...i, params: { ...i.params } })),
    bars: [],
    barsLoading: false,
    loadingOlderBars: false,
    hasMoreHistory: true,
    barsError: null,
    cacheHit: false,
    marketType: "us_equity",
    drawings: [],
  };
}

interface AppState {
  layoutId: string;
  layoutName: string;
  savedLayouts: LayoutRecord[];
  splitMode: SplitMode;
  syncOptions: SyncOptions;
  panes: ChartPaneState[];
  activePaneId: string;

  showSessionHighlight: boolean;
  timezone: TimezoneMode;
  theme: ThemeMode;
  colorScheme: ColorScheme;
  activeTool: DrawingTool;
  magnetMode: MagnetMode;
  stayInDrawingMode: boolean;
  allDrawingsLocked: boolean;
  allDrawingsVisible: boolean;
  visibilityLayers: VisibilityLayers;
  favoriteTools: DrawingTool[];
  showFavoritesBar: boolean;
  drawingUndoStack: DrawingCommand[];
  drawingRedoStack: DrawingCommand[];
  selectedDrawingId: string | null;
  rightPanelTab: RightPanelTab;
  rightDrawerOpen: boolean;
  rightDrawerWidth: number;
  heatmapFullscreen: boolean;
  activeHoverTs: number | null;

  showEventMarkers: boolean;
  eventsBySymbol: Record<string, MarketEvent[]>;
  fundamentals: FundamentalsResponse | null;
  fundamentalsPeriod: "annual" | "quarterly";
  fundamentalsLoading: boolean;
  fundamentalsError: string | null;

  replay: {
    active: boolean;
    selectingCutPoint: boolean;
    paneId: string | null;
    cutoffIndex: number | null;
    playing: boolean;
    speed: 1 | 2 | 5 | 10;
    account: ReplayAccountState;
  };

  scripts: ScriptRecord[];
  activeScriptId: string | null;
  mountedScripts: MountedScriptOverlay[];
  editingInputsScriptId: string | null;
  pineImportModalOpen: boolean;
  scriptOverlay: ScriptOverlayState | null;
  backtestRuns: BacktestRunRecord[];
  lastBacktestRun: BacktestRunRecord | null;

  alerts: AlertRule[];
  alertLogs: AlertLogItem[];
  alertToasts: AlertToastPayload[];
  alertDraft: {
    symbol: string;
    interval: Interval;
    kind: AlertConditionKind;
    value: number;
    drawingId: string | null;
  } | null;

  watchlist: WatchlistItem[];
  watchlistGroups: WatchlistGroup[];
  activeWatchlistGroupId: string;
  activeFlagFilter: WatchlistFlagColor | "all";
  heatmapPresets: HeatmapPreset[];
  quotes: Record<string, Quote>;
  quoteDirections: Record<string, { dir: "up" | "down"; ts: number }>;
  streamStatus: {
    connected: boolean;
    mode: "live" | "polling" | "reconnecting";
    provider: string;
    lastTickAt: number;
  };
  summary: SymbolSummary | null;

  searchModalOpen: boolean;
  indicatorModalOpen: boolean;
  chartSettingsModalOpen: boolean;
  compareModalOpen: boolean;
  bottomDrawerOpen: boolean;
  bottomTab: "pine" | "backtest" | "alerts" | "paper";
  mobileSheet: "none" | "watchlist" | "market" | "fundamentals" | "objects" | "drawing";
  layoutToast: string | null;

  favoriteIntervals: Interval[];
  chartSettings: ChartAppearanceSettings;
  compareSymbols: CompareSymbolSeries[];
  indicatorTemplates: IndicatorTemplateRecord[];
  paperSnapshot: PaperAccountSnapshot | null;
  paperLoading: boolean;
  screenshotRequest: { id: number; mode: "download" | "copy" } | null;

  authRequired: boolean;
  authenticated: boolean;
  authChecked: boolean;

  setActivePane: (paneId: string) => void;
  setSplitMode: (mode: SplitMode) => void;
  setSyncOption: (key: keyof SyncOptions, value: boolean) => void;
  setRightPanelTab: (tab: RightPanelTab) => void;
  toggleRightPanelTab: (tab: RightPanelTab) => void;
  setRightDrawerOpen: (open: boolean) => void;
  setRightDrawerWidth: (width: number) => void;
  setHeatmapFullscreen: (open: boolean) => void;
  setActiveHoverTs: (ts: number | null) => void;

  toggleEventMarkers: () => void;
  loadEvents: (symbol: string) => Promise<void>;
  loadFundamentals: (symbol?: string, periodType?: "annual" | "quarterly") => Promise<void>;
  setFundamentalsPeriod: (period: "annual" | "quarterly") => void;

  startReplaySelection: () => void;
  enterReplayAtIndex: (paneId: string, index: number) => void;
  stepReplay: () => void;
  toggleReplayPlay: () => void;
  setReplaySpeed: (speed: 1 | 2 | 5 | 10) => void;
  setReplayCutoffIndex: (index: number) => void;
  exitReplay: () => void;
  replayPlaceOrder: (side: "long" | "short", qty: number, slPct?: number, tpPct?: number) => void;
  replayClosePosition: () => void;
  resetReplayAccount: () => void;

  loadScripts: () => Promise<void>;
  createScript: (
    name: string,
    engine: ScriptEngine,
    code: string,
    extra?: { source_url?: string; inputs?: Record<string, unknown>; mounted?: boolean; mount_order?: number }
  ) => Promise<ScriptRecord>;
  saveScript: (
    id: string,
    payload: {
      name?: string;
      code?: string;
      source_url?: string;
      inputs?: Record<string, unknown>;
      mounted?: boolean;
      mount_order?: number;
    }
  ) => Promise<ScriptRecord>;
  deleteScript: (id: string) => Promise<void>;
  setActiveScriptId: (id: string | null) => void;
  setEditingInputsScriptId: (id: string | null) => void;
  setPineImportModalOpen: (open: boolean) => void;
  mountScript: (
    scriptId: string,
    options?: { code?: string; name?: string; inputs?: Record<string, unknown>; persist?: boolean }
  ) => Promise<MountedScriptOverlay | null>;
  unmountScript: (id: string) => Promise<void>;
  toggleMountedScriptVisible: (id: string) => void;
  moveMountedScript: (id: string, dir: "up" | "down") => void;
  updateScriptInputs: (id: string, inputs: Record<string, unknown>) => Promise<void>;
  rerunMountedScripts: () => Promise<void>;
  importPineFromUrl: (url: string) => Promise<ScriptRecord>;
  importPineFromFile: (file: File) => Promise<ScriptRecord>;
  setScriptOverlay: (overlay: ScriptOverlayState | null) => void;
  toggleScriptOverlayVisible: () => void;
  loadBacktestRuns: () => Promise<void>;
  setLastBacktestRun: (run: BacktestRunRecord | null) => void;
  deleteBacktestRun: (id: string) => Promise<void>;

  loadAlerts: () => Promise<void>;
  createAlert: (payload: {
    symbol: string;
    interval: string;
    condition: AlertCondition;
    channels: AlertChannels;
  }) => Promise<AlertRule>;
  updateAlert: (
    id: string,
    payload: { status?: "active" | "paused" | "triggered"; condition?: AlertCondition; channels?: AlertChannels }
  ) => Promise<void>;
  deleteAlert: (id: string) => Promise<void>;
  evaluateAlertNow: (id: string) => Promise<{ triggered: boolean; detail: string }>;
  pushAlertToast: (toast: AlertToastPayload) => void;
  dismissAlertToast: (id: string) => void;
  openAlertCreator: (draft?: {
    symbol?: string;
    interval?: Interval;
    kind?: AlertConditionKind;
    value?: number;
    drawingId?: string | null;
  }) => void;

  setSymbol: (symbol: string, targetPaneId?: string) => void;
  setInterval: (interval: Interval, targetPaneId?: string) => void;
  setSessionMode: (mode: SessionMode) => void;
  toggleSessionHighlight: () => void;
  setChartStyle: (style: ChartStyle) => void;
  setTimezone: (tz: TimezoneMode) => void;
  toggleTheme: () => void;
  toggleColorScheme: () => void;
  setActiveTool: (tool: DrawingTool) => void;
  cycleMagnetMode: () => void;
  toggleStayInDrawingMode: () => void;
  toggleAllDrawingsLocked: () => void;
  toggleAllDrawingsVisible: () => void;
  setVisibilityLayer: (layer: keyof VisibilityLayers, visible: boolean) => void;
  toggleHideAllLayers: () => void;
  toggleFavoriteTool: (tool: DrawingTool) => void;
  toggleFavoritesBar: () => void;
  undoDrawing: () => Promise<void>;
  redoDrawing: () => Promise<void>;
  setSelectedDrawingId: (id: string | null) => void;

  setSearchModalOpen: (open: boolean) => void;
  setIndicatorModalOpen: (open: boolean) => void;
  setChartSettingsModalOpen: (open: boolean) => void;
  setCompareModalOpen: (open: boolean) => void;
  setBottomDrawer: (open: boolean, tab?: "pine" | "backtest" | "alerts" | "paper") => void;
  setMobileSheet: (sheet: "none" | "watchlist" | "market" | "fundamentals" | "objects" | "drawing") => void;
  showToast: (msg: string) => void;

  toggleFavoriteInterval: (iv: Interval) => void;
  updateChartSettings: (patch: Partial<ChartAppearanceSettings>) => void;
  resetChartSettings: () => void;
  addCompareSymbol: (symbol: string) => Promise<void>;
  removeCompareSymbol: (symbol: string) => void;
  refreshCompareSymbols: () => Promise<void>;
  loadIndicatorTemplates: () => Promise<void>;
  saveIndicatorTemplate: (name: string) => Promise<IndicatorTemplateRecord>;
  applyIndicatorTemplate: (id: string) => void;
  deleteIndicatorTemplate: (id: string) => Promise<void>;

  loadPaperAccount: () => Promise<void>;
  placePaperOrder: (payload: {
    symbol: string;
    side: "buy" | "sell";
    order_type: "market" | "limit";
    qty: number;
    limit_price?: number;
    stop_loss?: number;
    take_profit?: number;
    reference_price?: number;
  }) => Promise<void>;
  cancelPaperOrder: (orderId: string) => Promise<void>;
  closePaperPosition: (symbol: string, referencePrice?: number) => Promise<void>;
  updatePaperPositionSlTp: (
    symbol: string,
    payload: { stop_loss?: number | null; take_profit?: number | null; clear_stop_loss?: boolean; clear_take_profit?: boolean }
  ) => Promise<void>;
  resetPaperAccount: (initialCash?: number) => Promise<void>;
  requestChartScreenshot: (mode: "download" | "copy") => void;

  checkAuth: () => Promise<void>;
  login: (password: string) => Promise<boolean>;

  loadWatchlist: () => Promise<void>;
  addToWatchlist: (symbol: string, name?: string) => Promise<void>;
  removeFromWatchlist: (symbol: string) => Promise<void>;
  reorderWatchlist: (nextList: WatchlistItem[]) => Promise<void>;
  loadWatchlistGroups: () => Promise<void>;
  createWatchlistGroup: (name: string) => Promise<WatchlistGroup>;
  renameWatchlistGroup: (id: string, name: string) => Promise<void>;
  deleteWatchlistGroup: (id: string) => Promise<void>;
  patchWatchlistItem: (
    symbol: string,
    payload: { group_id?: string; flag_color?: WatchlistFlagColor | null }
  ) => Promise<void>;
  setActiveWatchlistGroupId: (groupId: string) => void;
  setActiveFlagFilter: (flag: WatchlistFlagColor | "all") => void;

  loadHeatmapPresets: () => Promise<void>;
  createHeatmapPreset: (name: string, symbols: string[]) => Promise<HeatmapPreset>;
  updateHeatmapPreset: (id: string, payload: { name?: string; symbols?: string[] }) => Promise<HeatmapPreset>;
  deleteHeatmapPreset: (id: string) => Promise<void>;

  loadPaneData: (paneId: string, refresh?: boolean) => Promise<void>;
  loadOlderPaneBars: (paneId: string) => Promise<number>;
  loadAllPanesData: (refresh?: boolean) => Promise<void>;
  prefetchGroupQuotes: (symbols: string[]) => Promise<void>;
  upsertLiveBar: (symbol: string, interval: string, bar: Bar) => void;
  upsertQuote: (quote: Quote) => void;
  setStreamStatus: (
    patch: Partial<{
      connected: boolean;
      mode: "live" | "polling" | "reconnecting";
      provider: string;
      lastTickAt: number;
    }>
  ) => void;

  toggleIndicator: (id: string) => void;
  addIndicator: (kind: IndicatorConfig["kind"]) => void;
  updateIndicatorParams: (id: string, params: Record<string, number>) => void;
  removeIndicator: (id: string) => void;

  addDrawing: (
    paneId: string,
    toolType: PersistableDrawingTool,
    points: DrawingPoint[],
    style?: DrawingStyle
  ) => Promise<void>;
  updateDrawing: (
    id: string,
    payload: { points?: DrawingPoint[]; style?: DrawingStyle; locked?: boolean; visible?: boolean }
  ) => Promise<void>;
  deleteDrawing: (id: string) => Promise<void>;
  clearPaneDrawings: (paneId?: string) => Promise<void>;

  loadLayoutsList: () => Promise<void>;
  bootstrapDefaultLayout: () => Promise<void>;
  saveCurrentLayout: (id?: string, name?: string) => Promise<void>;
  applyLayoutById: (id: string) => Promise<void>;
  deleteLayoutById: (id: string) => Promise<void>;
}

export const useAppStore = create<AppState>((set, get) => ({
  layoutId: "default",
  layoutName: "默认工作区",
  savedLayouts: [],
  splitMode: "1",
  syncOptions: { symbol: false, interval: false, crosshair: true, timeRange: false },
  panes: [makePane("pane-1", "AAPL", "5m")],
  activePaneId: "pane-1",

  showSessionHighlight: true,
  timezone: "America/New_York",
  theme: "dark",
  colorScheme: "intl",
  activeTool: "crosshair",
  magnetMode: "off",
  stayInDrawingMode: false,
  allDrawingsLocked: false,
  allDrawingsVisible: true,
  visibilityLayers: { drawings: true, indicators: true, scriptsAndPositions: true },
  favoriteTools: loadInitialFavorites(),
  showFavoritesBar: true,
  drawingUndoStack: [],
  drawingRedoStack: [],
  selectedDrawingId: null,
  rightPanelTab: "watchlist",
  rightDrawerOpen: loadRightDrawerOpen(),
  rightDrawerWidth: loadRightDrawerWidth(),
  heatmapFullscreen: false,
  activeHoverTs: null,

  showEventMarkers: true,
  eventsBySymbol: {},
  fundamentals: null,
  fundamentalsPeriod: "annual",
  fundamentalsLoading: false,
  fundamentalsError: null,

  replay: {
    active: false,
    selectingCutPoint: false,
    paneId: null,
    cutoffIndex: null,
    playing: false,
    speed: 1,
    account: createInitialReplayAccount(100000),
  },

  scripts: [],
  activeScriptId: null,
  mountedScripts: [],
  editingInputsScriptId: null,
  pineImportModalOpen: false,
  scriptOverlay: null,
  backtestRuns: [],
  lastBacktestRun: null,

  alerts: [],
  alertLogs: [],
  alertToasts: [],
  alertDraft: null,

  watchlist: [],
  watchlistGroups: [],
  activeWatchlistGroupId: "all",
  activeFlagFilter: "all",
  heatmapPresets: [],
  quotes: {},
  quoteDirections: {},
  streamStatus: {
    connected: false,
    mode: "reconnecting",
    provider: "yahoo_ws",
    lastTickAt: 0,
  },
  summary: null,

  searchModalOpen: false,
  indicatorModalOpen: false,
  chartSettingsModalOpen: false,
  compareModalOpen: false,
  bottomDrawerOpen: false,
  bottomTab: "pine",
  mobileSheet: "none",
  layoutToast: null,

  favoriteIntervals: loadFavoriteIntervals(),
  chartSettings: loadChartSettings(),
  compareSymbols: [],
  indicatorTemplates: [],
  paperSnapshot: null,
  paperLoading: false,
  screenshotRequest: null,

  authRequired: false,
  authenticated: true,
  authChecked: false,

  setActivePane: (paneId) => {
    const pane = get().panes.find((p) => p.id === paneId);
    if (!pane || get().activePaneId === paneId) return;
    if (get().replay.active && get().replay.paneId !== paneId) {
      get().exitReplay();
    }
    set({ activePaneId: paneId, selectedDrawingId: null });
    api.getSummary(pane.symbol).then((sum) => {
      if (get().activePaneId === paneId) set({ summary: sum });
    }).catch(() => undefined);
    if (get().rightPanelTab === "fundamentals") {
      void get().loadFundamentals(pane.symbol, get().fundamentalsPeriod);
    }
    void get().rerunMountedScripts();
  },

  setSplitMode: (mode) => {
    const targetCount = SPLIT_COUNT_MAP[mode];
    const current = get().panes;
    let nextPanes: ChartPaneState[];
    if (current.length >= targetCount) {
      nextPanes = current.slice(0, targetCount);
    } else {
      nextPanes = [...current];
      const baseInterval = current[0]?.interval ?? "5m";
      while (nextPanes.length < targetCount) {
        const idx = nextPanes.length;
        const sym = DEFAULT_SYMBOLS_POOL[idx % DEFAULT_SYMBOLS_POOL.length];
        nextPanes.push(makePane(`pane-${idx + 1}`, sym, baseInterval));
      }
    }
    const activeValid = nextPanes.some((p) => p.id === get().activePaneId);
    set({
      splitMode: mode,
      panes: nextPanes,
      activePaneId: activeValid ? get().activePaneId : nextPanes[0].id,
      selectedDrawingId: null,
    });
    // 为新增或尚无数据的分屏拉取行情
    for (const p of nextPanes) {
      if (p.bars.length === 0) {
        void get().loadPaneData(p.id, false);
      }
    }
  },

  setSyncOption: (key, value) =>
    set((s) => ({
      syncOptions: { ...s.syncOptions, [key]: value },
    })),

  setRightPanelTab: (rightPanelTab) => {
    set({ rightPanelTab, rightDrawerOpen: true });
    try {
      window.localStorage.setItem(RIGHT_DRAWER_OPEN_KEY, "true");
    } catch {
      // ignore
    }
    if (rightPanelTab === "fundamentals") {
      const pane = get().panes.find((p) => p.id === get().activePaneId) ?? get().panes[0];
      if (pane) {
        void get().loadFundamentals(pane.symbol, get().fundamentalsPeriod);
      }
    }
  },

  toggleRightPanelTab: (tab) => {
    const curTab = get().rightPanelTab;
    const isOpen = get().rightDrawerOpen;
    if (isOpen && curTab === tab) {
      get().setRightDrawerOpen(false);
    } else {
      get().setRightPanelTab(tab);
    }
  },

  setRightDrawerOpen: (open) => {
    set({ rightDrawerOpen: open });
    try {
      window.localStorage.setItem(RIGHT_DRAWER_OPEN_KEY, String(open));
    } catch {
      // ignore
    }
  },

  setRightDrawerWidth: (width) => {
    const clamped = Math.max(260, Math.min(520, Math.round(width)));
    set({ rightDrawerWidth: clamped });
    try {
      window.localStorage.setItem(RIGHT_DRAWER_WIDTH_KEY, String(clamped));
    } catch {
      // ignore
    }
  },

  setHeatmapFullscreen: (open) => set({ heatmapFullscreen: open }),

  setActiveHoverTs: (ts) => {
    if (get().activeHoverTs !== ts) {
      set({ activeHoverTs: ts });
    }
  },

  toggleEventMarkers: () => set((s) => ({ showEventMarkers: !s.showEventMarkers })),

  loadEvents: async (symbol) => {
    const clean = symbol.trim().toUpperCase();
    if (!clean) return;
    try {
      const events = await api.getEvents(clean);
      set((s) => ({
        eventsBySymbol: { ...s.eventsBySymbol, [clean]: events },
      }));
    } catch {
      // 公司事件拉取失败不阻塞主图看盘
    }
  },

  loadFundamentals: async (symbol, periodType) => {
    const pane = get().panes.find((p) => p.id === get().activePaneId) ?? get().panes[0];
    const targetSymbol = (symbol || pane?.symbol || "").trim().toUpperCase();
    if (!targetSymbol) return;
    const targetPeriod = periodType ?? get().fundamentalsPeriod;
    set({ fundamentalsLoading: true, fundamentalsError: null });
    try {
      const data = await api.getFundamentals(targetSymbol, targetPeriod);
      const currentPane = get().panes.find((p) => p.id === get().activePaneId) ?? get().panes[0];
      if (currentPane?.symbol === targetSymbol && get().fundamentalsPeriod === targetPeriod) {
        set({ fundamentals: data, fundamentalsLoading: false });
      } else {
        set({ fundamentalsLoading: false });
      }
    } catch (err) {
      set({
        fundamentalsLoading: false,
        fundamentalsError: err instanceof Error ? err.message : "加载财务数据失败",
      });
    }
  },

  setFundamentalsPeriod: (fundamentalsPeriod) => {
    set({ fundamentalsPeriod });
    const pane = get().panes.find((p) => p.id === get().activePaneId) ?? get().panes[0];
    if (pane) {
      void get().loadFundamentals(pane.symbol, fundamentalsPeriod);
    }
  },

  startReplaySelection: () => {
    const pid = get().activePaneId;
    set((s) => ({
      activeTool: "crosshair",
      replay: {
        ...s.replay,
        active: false,
        selectingCutPoint: true,
        paneId: pid,
        playing: false,
      },
    }));
  },

  enterReplayAtIndex: (paneId, index) => {
    const pane = get().panes.find((p) => p.id === paneId);
    if (!pane || pane.bars.length === 0) return;
    const clamped = Math.max(0, Math.min(index, pane.bars.length - 1));
    set((s) => ({
      activeTool: "crosshair",
      replay: {
        ...s.replay,
        active: true,
        selectingCutPoint: false,
        paneId,
        cutoffIndex: clamped,
        playing: false,
        account: createInitialReplayAccount(100000),
      },
    }));
  },

  stepReplay: () => {
    const { replay, panes } = get();
    if (!replay.active || !replay.paneId || replay.cutoffIndex === null) return;
    const pane = panes.find((p) => p.id === replay.paneId);
    if (!pane || pane.bars.length === 0) return;
    if (replay.cutoffIndex >= pane.bars.length - 1) {
      set((s) => ({ replay: { ...s.replay, playing: false } }));
      return;
    }
    const nextIdx = replay.cutoffIndex + 1;
    const nextBar = pane.bars[nextIdx];
    const nextAccount = evaluateBarStopTake(replay.account, nextBar);
    const reachedEnd = nextIdx >= pane.bars.length - 1;
    set((s) => ({
      replay: {
        ...s.replay,
        cutoffIndex: nextIdx,
        playing: reachedEnd ? false : s.replay.playing,
        account: nextAccount,
      },
    }));
  },

  toggleReplayPlay: () =>
    set((s) => {
      if (!s.replay.active) return s;
      return { replay: { ...s.replay, playing: !s.replay.playing } };
    }),

  setReplaySpeed: (speed) =>
    set((s) => ({
      replay: { ...s.replay, speed },
    })),

  setReplayCutoffIndex: (index) => {
    const { replay, panes } = get();
    if (!replay.paneId) return;
    const pane = panes.find((p) => p.id === replay.paneId);
    if (!pane || pane.bars.length === 0) return;
    const clamped = Math.max(0, Math.min(index, pane.bars.length - 1));
    set((s) => ({
      replay: {
        ...s.replay,
        cutoffIndex: clamped,
        playing: false,
      },
    }));
  },

  exitReplay: () =>
    set((s) => ({
      replay: {
        ...s.replay,
        active: false,
        selectingCutPoint: false,
        paneId: null,
        cutoffIndex: null,
        playing: false,
      },
    })),

  replayPlaceOrder: (side, qty, slPct, tpPct) => {
    const { replay, panes } = get();
    if (!replay.active || !replay.paneId || replay.cutoffIndex === null) return;
    const pane = panes.find((p) => p.id === replay.paneId);
    const curBar = pane?.bars[replay.cutoffIndex];
    if (!curBar) return;
    const nextAccount = openReplayPosition(replay.account, side, qty, curBar, slPct, tpPct);
    set((s) => ({ replay: { ...s.replay, account: nextAccount } }));
  },

  replayClosePosition: () => {
    const { replay, panes } = get();
    if (!replay.active || !replay.paneId || replay.cutoffIndex === null) return;
    const pane = panes.find((p) => p.id === replay.paneId);
    const curBar = pane?.bars[replay.cutoffIndex];
    if (!curBar) return;
    const nextAccount = closeReplayPosition(replay.account, curBar);
    set((s) => ({ replay: { ...s.replay, account: nextAccount } }));
  },

  resetReplayAccount: () =>
    set((s) => ({
      replay: {
        ...s.replay,
        account: createInitialReplayAccount(100000),
      },
    })),

  loadScripts: async () => {
    const list = await api.listScripts();
    set((s) => ({
      scripts: list,
      activeScriptId: s.activeScriptId && list.some((x) => x.id === s.activeScriptId)
        ? s.activeScriptId
        : list[0]?.id ?? null,
    }));

    // 首次加载时自动恢复数据库中标记为 mounted=true 的 Pine 脚本叠加层
    const mountedList = list
      .filter((sc) => sc.engine === "pine" && sc.mounted)
      .sort((a, b) => (a.mount_order ?? 0) - (b.mount_order ?? 0));
    if (mountedList.length > 0 && get().mountedScripts.length === 0) {
      const pane = get().panes.find((p) => p.id === get().activePaneId) ?? get().panes[0];
      const hasBars = Boolean(pane && pane.bars.length > 0);
      set({
        mountedScripts: mountedList.map((sc) => ({
          id: sc.id,
          scriptId: sc.id,
          name: sc.name,
          visible: true,
          overlay: true,
          running: hasBars,
          inputs: sc.inputs ?? {},
          inputMetas: extractPineInputs(sc.code),
          plots: [],
          fills: [],
          bgcolors: [],
          barcolors: [],
          shapes: [],
          lines: [],
          labels: [],
          boxes: [],
          tables: [],
          markers: [],
        })),
      });
      if (hasBars) {
        void get().rerunMountedScripts();
      }
    }
  },

  createScript: async (name, engine, code, extra) => {
    const created = await api.createScript({ name, engine, code, ...extra });
    set((s) => ({
      scripts: [created, ...s.scripts],
      activeScriptId: created.id,
    }));
    return created;
  },

  saveScript: async (id, payload) => {
    const updated = await api.updateScript(id, payload);
    set((s) => ({
      scripts: s.scripts.map((sc) => (sc.id === id ? updated : sc)),
    }));
    return updated;
  },

  deleteScript: async (id) => {
    await api.deleteScript(id);
    set((s) => {
      const remaining = s.scripts.filter((sc) => sc.id !== id);
      return {
        scripts: remaining,
        activeScriptId: s.activeScriptId === id ? remaining[0]?.id ?? null : s.activeScriptId,
        mountedScripts: s.mountedScripts.filter((m) => m.id !== id && m.scriptId !== id),
      };
    });
  },

  setActiveScriptId: (activeScriptId) => set({ activeScriptId }),
  setEditingInputsScriptId: (editingInputsScriptId) => set({ editingInputsScriptId }),
  setPineImportModalOpen: (pineImportModalOpen) => set({ pineImportModalOpen }),

  mountScript: async (scriptId, options) => {
    const pane = get().panes.find((p) => p.id === get().activePaneId) ?? get().panes[0];
    const saved = get().scripts.find((s) => s.id === scriptId);
    const code = options?.code ?? saved?.code ?? "";
    const name = options?.name ?? saved?.name ?? "Pine 脚本";
    const inputs = options?.inputs ?? saved?.inputs ?? {};
    if (!code.trim()) return null;

    const existingIdx = get().mountedScripts.findIndex((m) => m.id === scriptId);
    const inputMetas = extractPineInputs(code);
    const placeholder: MountedScriptOverlay = {
      id: scriptId,
      scriptId: saved ? saved.id : null,
      name,
      visible: true,
      overlay: true,
      running: Boolean(pane && pane.bars.length > 0),
      error: null,
      inputs,
      inputMetas,
      plots: [],
      fills: [],
      bgcolors: [],
      barcolors: [],
      shapes: [],
      lines: [],
      labels: [],
      boxes: [],
      tables: [],
      markers: [],
    };

    set((s) => {
      const next = [...s.mountedScripts];
      if (existingIdx >= 0) {
        next[existingIdx] = { ...next[existingIdx], ...placeholder, visible: next[existingIdx].visible };
      } else {
        next.push(placeholder);
      }
      return { mountedScripts: next };
    });

    if (options?.persist !== false && saved) {
      const order = existingIdx >= 0 ? existingIdx : get().mountedScripts.length - 1;
      void get().saveScript(saved.id, {
        mounted: true,
        mount_order: Math.max(0, order),
        ...(options?.inputs ? { inputs: options.inputs } : {}),
      });
    }

    if (!pane || pane.bars.length === 0) {
      return placeholder;
    }

    try {
      const res = await runPineScript(code, pane.bars, pane.symbol, pane.interval, {
        inputs,
        fetchBars: (sym, iv) => fetchBarsCached(sym, iv, pane.sessionMode),
      });
      const doneOverlay: MountedScriptOverlay = {
        id: scriptId,
        scriptId: saved ? saved.id : null,
        name: res.title || name,
        shortTitle: res.shortTitle || res.title || name,
        visible: get().mountedScripts.find((m) => m.id === scriptId)?.visible ?? true,
        overlay: res.overlay,
        running: false,
        error: null,
        inputs,
        inputMetas: res.inputMetas.length > 0 ? res.inputMetas : inputMetas,
        plots: res.plots,
        fills: res.fills,
        bgcolors: res.bgcolors,
        barcolors: res.barcolors,
        shapes: res.shapes,
        lines: res.lines,
        labels: res.labels,
        boxes: res.boxes,
        tables: res.tables,
        markers: res.markers,
        warnings: res.warnings,
      };
      set((s) => ({
        mountedScripts: s.mountedScripts.map((m) => (m.id === scriptId ? doneOverlay : m)),
      }));
      return doneOverlay;
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : "Pine 脚本编译或运行失败";
      set((s) => ({
        mountedScripts: s.mountedScripts.map((m) =>
          m.id === scriptId ? { ...m, running: false, error: errMsg } : m
        ),
      }));
      throw err;
    }
  },

  unmountScript: async (id) => {
    set((s) => ({
      mountedScripts: s.mountedScripts.filter((m) => m.id !== id),
      scriptOverlay: id === "backtest-overlay" ? null : s.scriptOverlay,
      editingInputsScriptId: s.editingInputsScriptId === id ? null : s.editingInputsScriptId,
    }));
    const saved = get().scripts.find((s) => s.id === id);
    if (saved) {
      await get().saveScript(id, { mounted: false });
    }
  },

  toggleMountedScriptVisible: (id) =>
    set((s) => ({
      mountedScripts: s.mountedScripts.map((m) => (m.id === id ? { ...m, visible: !m.visible } : m)),
      scriptOverlay:
        id === "backtest-overlay" && s.scriptOverlay
          ? { ...s.scriptOverlay, visible: !s.scriptOverlay.visible }
          : s.scriptOverlay,
    })),

  moveMountedScript: (id, dir) =>
    set((s) => {
      const idx = s.mountedScripts.findIndex((m) => m.id === id);
      if (idx < 0) return s;
      const target = dir === "up" ? idx - 1 : idx + 1;
      if (target < 0 || target >= s.mountedScripts.length) return s;
      const next = [...s.mountedScripts];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      next.forEach((m, order) => {
        if (m.scriptId) {
          void api.updateScript(m.scriptId, { mount_order: order }).catch(() => undefined);
        }
      });
      return { mountedScripts: next };
    }),

  updateScriptInputs: async (id, inputs) => {
    const saved = get().scripts.find((s) => s.id === id);
    const mounted = get().mountedScripts.find((m) => m.id === id);
    if (saved) {
      await get().saveScript(saved.id, { inputs });
    }
    if (mounted) {
      await get().mountScript(id, { inputs, persist: false });
    }
  },

  rerunMountedScripts: async () => {
    const pane = get().panes.find((p) => p.id === get().activePaneId) ?? get().panes[0];
    if (!pane || pane.bars.length === 0) return;
    const targets = get().mountedScripts.filter((m) => m.id !== "backtest-overlay");
    for (const target of targets) {
      const saved = target.scriptId ? get().scripts.find((s) => s.id === target.scriptId) : null;
      if (!saved) continue;
      try {
        await get().mountScript(saved.id, {
          code: saved.code,
          name: saved.name,
          inputs: target.inputs,
          persist: false,
        });
      } catch {
        // 单个脚本运行失败写入自身 error 字段，不中断其余脚本刷新
      }
    }
  },

  importPineFromUrl: async (url) => {
    const imported = await api.importScriptFromUrl(url);
    const created = await get().createScript(imported.name, "pine", imported.code, {
      source_url: imported.source_url,
      mounted: true,
      mount_order: get().mountedScripts.length,
    });
    await get().mountScript(created.id, { code: created.code, name: created.name, persist: false });
    return created;
  },

  importPineFromFile: async (file) => {
    const text = await file.text();
    const cleaned = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
    const titleMatch = /^\s*(?:indicator|strategy|library)\s*\(\s*(?:title\s*=\s*)?(["'])([^"'\r\n]+)\1/m.exec(cleaned);
    const fallbackName = file.name.replace(/\.(pine|txt|pinescript)$/i, "") || "本地导入脚本";
    const name = titleMatch?.[2]?.trim() || fallbackName;
    const created = await get().createScript(name, "pine", cleaned, {
      mounted: true,
      mount_order: get().mountedScripts.length,
    });
    await get().mountScript(created.id, { code: created.code, name: created.name, persist: false });
    return created;
  },

  setScriptOverlay: (scriptOverlay) =>
    set((s) => {
      const withoutBt = s.mountedScripts.filter((m) => m.id !== "backtest-overlay");
      if (!scriptOverlay) {
        return { scriptOverlay: null, mountedScripts: withoutBt };
      }
      const btItem: MountedScriptOverlay = {
        id: "backtest-overlay",
        scriptId: null,
        name: scriptOverlay.name,
        shortTitle: scriptOverlay.name,
        visible: scriptOverlay.visible,
        overlay: true,
        running: false,
        error: null,
        inputs: {},
        inputMetas: [],
        plots: scriptOverlay.plots,
        fills: [],
        bgcolors: [],
        barcolors: [],
        shapes: [],
        lines: [],
        labels: [],
        boxes: [],
        tables: [],
        markers: scriptOverlay.markers,
      };
      return {
        scriptOverlay,
        mountedScripts: [...withoutBt, btItem],
      };
    }),
  toggleScriptOverlayVisible: () =>
    set((s) => {
      if (!s.scriptOverlay) return s;
      const nextVis = !s.scriptOverlay.visible;
      return {
        scriptOverlay: { ...s.scriptOverlay, visible: nextVis },
        mountedScripts: s.mountedScripts.map((m) =>
          m.id === "backtest-overlay" ? { ...m, visible: nextVis } : m
        ),
      };
    }),

  loadBacktestRuns: async () => {
    const runs = await api.listBacktestRuns(20);
    set({ backtestRuns: runs });
  },

  setLastBacktestRun: (lastBacktestRun) =>
    set((s) => ({
      lastBacktestRun,
      backtestRuns: lastBacktestRun
        ? [lastBacktestRun, ...s.backtestRuns.filter((r) => r.id !== lastBacktestRun.id)].slice(0, 20)
        : s.backtestRuns,
    })),

  deleteBacktestRun: async (id) => {
    await api.deleteBacktestRun(id);
    set((s) => ({
      backtestRuns: s.backtestRuns.filter((r) => r.id !== id),
      lastBacktestRun: s.lastBacktestRun?.id === id ? null : s.lastBacktestRun,
    }));
  },

  loadAlerts: async () => {
    const [rules, logs] = await Promise.all([api.listAlerts(), api.listAlertLogs(50)]);
    set({ alerts: rules, alertLogs: logs });
  },

  createAlert: async (payload) => {
    const created = await api.createAlert(payload);
    set((s) => ({ alerts: [created, ...s.alerts] }));
    return created;
  },

  updateAlert: async (id, payload) => {
    const updated = await api.updateAlert(id, payload);
    set((s) => ({
      alerts: s.alerts.map((a) => (a.id === id ? updated : a)),
    }));
  },

  deleteAlert: async (id) => {
    await api.deleteAlert(id);
    set((s) => ({
      alerts: s.alerts.filter((a) => a.id !== id),
    }));
  },

  evaluateAlertNow: async (id) => {
    const res = await api.evaluateAlertNow(id);
    if (res.triggered) {
      await get().loadAlerts();
    }
    return { triggered: res.triggered, detail: res.detail };
  },

  pushAlertToast: (toast) => {
    set((s) => ({
      alertToasts: [toast, ...s.alertToasts.filter((t) => t.id !== toast.id)].slice(0, 5),
      alerts:
        toast.new_status
          ? s.alerts.map((a) =>
              a.id === toast.alert_id
                ? { ...a, status: toast.new_status!, last_triggered_at: toast.triggered_at }
                : a
            )
          : s.alerts,
    }));
    void get().loadAlerts();
  },

  dismissAlertToast: (id) =>
    set((s) => ({
      alertToasts: s.alertToasts.filter((t) => t.id !== id),
    })),

  openAlertCreator: (draft) => {
    const pane = get().panes.find((p) => p.id === get().activePaneId) ?? get().panes[0];
    const lastClose = pane?.bars.length ? pane.bars[pane.bars.length - 1].close : 100;
    set({
      bottomDrawerOpen: true,
      bottomTab: "alerts",
      mobileSheet: "none",
      alertDraft: {
        symbol: draft?.symbol ?? pane?.symbol ?? "AAPL",
        interval: draft?.interval ?? pane?.interval ?? "5m",
        kind: draft?.kind ?? "price_cross_up",
        value: draft?.value ?? Number(lastClose.toFixed(2)),
        drawingId: draft?.drawingId ?? null,
      },
    });
  },

  setSymbol: (symbol, targetPaneId) => {
    const clean = symbol.trim().toUpperCase();
    if (!clean) return;
    const { syncOptions, activePaneId, panes, replay } = get();
    const pid = targetPaneId ?? activePaneId;
    const affectedIds = syncOptions.symbol ? panes.map((p) => p.id) : [pid];

    if (replay.paneId && affectedIds.includes(replay.paneId)) {
      get().exitReplay();
    }

    set({
      panes: panes.map((p) => (affectedIds.includes(p.id) ? { ...p, symbol: clean } : p)),
      selectedDrawingId: null,
    });
    for (const id of affectedIds) {
      void get().loadPaneData(id, false);
    }
    if (get().rightPanelTab === "fundamentals") {
      void get().loadFundamentals(clean, get().fundamentalsPeriod);
    }
  },

  setInterval: (interval, targetPaneId) => {
    const { syncOptions, activePaneId, panes, replay } = get();
    const pid = targetPaneId ?? activePaneId;
    const affectedIds = syncOptions.interval ? panes.map((p) => p.id) : [pid];

    if (replay.paneId && affectedIds.includes(replay.paneId)) {
      get().exitReplay();
    }

    set({
      panes: panes.map((p) => (affectedIds.includes(p.id) ? { ...p, interval } : p)),
    });
    for (const id of affectedIds) {
      void get().loadPaneData(id, false);
    }
  },

  setSessionMode: (sessionMode) => {
    const pid = get().activePaneId;
    set((s) => ({
      panes: s.panes.map((p) => (p.id === pid ? { ...p, sessionMode } : p)),
    }));
    void get().loadPaneData(pid, false);
  },

  toggleSessionHighlight: () => set((s) => ({ showSessionHighlight: !s.showSessionHighlight })),

  setChartStyle: (chartStyle) => {
    const pid = get().activePaneId;
    set((s) => ({
      panes: s.panes.map((p) => (p.id === pid ? { ...p, chartStyle } : p)),
    }));
  },

  setTimezone: (timezone) => set({ timezone }),

  toggleTheme: () =>
    set((s) => {
      const next = s.theme === "dark" ? "light" : "dark";
      if (next === "light") document.documentElement.classList.add("theme-light");
      else document.documentElement.classList.remove("theme-light");
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute("content", next === "dark" ? "#131722" : "#f8f9fd");
      return { theme: next };
    }),

  toggleColorScheme: () => set((s) => ({ colorScheme: s.colorScheme === "intl" ? "cn" : "intl" })),
  setActiveTool: (activeTool) => set({ activeTool }),

  cycleMagnetMode: () =>
    set((s) => ({
      magnetMode: s.magnetMode === "off" ? "weak" : s.magnetMode === "weak" ? "strong" : "off",
    })),

  toggleStayInDrawingMode: () => set((s) => ({ stayInDrawingMode: !s.stayInDrawingMode })),
  toggleAllDrawingsLocked: () => set((s) => ({ allDrawingsLocked: !s.allDrawingsLocked })),

  toggleAllDrawingsVisible: () =>
    set((s) => {
      const next = !s.allDrawingsVisible;
      return {
        allDrawingsVisible: next,
        visibilityLayers: { ...s.visibilityLayers, drawings: next },
      };
    }),

  setVisibilityLayer: (layer, visible) =>
    set((s) => {
      const nextLayers = { ...s.visibilityLayers, [layer]: visible };
      return {
        visibilityLayers: nextLayers,
        allDrawingsVisible: nextLayers.drawings,
      };
    }),

  toggleHideAllLayers: () =>
    set((s) => {
      const anyVisible =
        s.visibilityLayers.drawings || s.visibilityLayers.indicators || s.visibilityLayers.scriptsAndPositions;
      const nextVal = !anyVisible;
      return {
        allDrawingsVisible: nextVal,
        visibilityLayers: {
          drawings: nextVal,
          indicators: nextVal,
          scriptsAndPositions: nextVal,
        },
      };
    }),

  toggleFavoriteTool: (tool) =>
    set((s) => {
      const exists = s.favoriteTools.includes(tool);
      const next = exists ? s.favoriteTools.filter((t) => t !== tool) : [...s.favoriteTools, tool];
      persistFavorites(next);
      return { favoriteTools: next, showFavoritesBar: next.length > 0 ? s.showFavoritesBar : false };
    }),

  toggleFavoritesBar: () => set((s) => ({ showFavoritesBar: !s.showFavoritesBar })),

  setSelectedDrawingId: (selectedDrawingId) => set({ selectedDrawingId }),

  setSearchModalOpen: (searchModalOpen) => set({ searchModalOpen }),
  setIndicatorModalOpen: (indicatorModalOpen) => set({ indicatorModalOpen }),
  setChartSettingsModalOpen: (chartSettingsModalOpen) => set({ chartSettingsModalOpen }),
  setCompareModalOpen: (compareModalOpen) => set({ compareModalOpen }),
  setBottomDrawer: (open, tab) =>
    set((s) => ({
      bottomDrawerOpen: open,
      bottomTab: tab ?? s.bottomTab,
      mobileSheet: open ? "none" : s.mobileSheet,
    })),

  showToast: (msg) => {
    set({ layoutToast: msg });
    window.setTimeout(() => {
      if (get().layoutToast === msg) set({ layoutToast: null });
    }, 2800);
  },

  toggleFavoriteInterval: (iv) =>
    set((s) => {
      const exists = s.favoriteIntervals.includes(iv);
      const next = exists
        ? s.favoriteIntervals.length > 1
          ? s.favoriteIntervals.filter((i) => i !== iv)
          : s.favoriteIntervals
        : [...s.favoriteIntervals, iv];
      try {
        window.localStorage.setItem(FAVORITE_INTERVALS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return { favoriteIntervals: next };
    }),

  updateChartSettings: (patch) =>
    set((s) => {
      const next = { ...s.chartSettings, ...patch };
      try {
        window.localStorage.setItem(CHART_SETTINGS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return { chartSettings: next };
    }),

  resetChartSettings: () => {
    try {
      window.localStorage.removeItem(CHART_SETTINGS_KEY);
    } catch {
      // ignore
    }
    set({ chartSettings: DEFAULT_CHART_SETTINGS });
  },

  addCompareSymbol: async (symbol) => {
    const clean = symbol.trim().toUpperCase();
    if (!clean) return;
    const pane = get().panes.find((p) => p.id === get().activePaneId) ?? get().panes[0];
    if (!pane || clean === pane.symbol) return;
    if (get().compareSymbols.some((c) => c.symbol === clean)) return;
    const color = COMPARE_COLORS[get().compareSymbols.length % COMPARE_COLORS.length];
    set((s) => ({
      compareSymbols: [...s.compareSymbols, { symbol: clean, color, bars: [], loading: true }],
    }));
    try {
      const res = await api.getBars(clean, pane.interval, pane.sessionMode, false);
      set((s) => ({
        compareSymbols: s.compareSymbols.map((c) =>
          c.symbol === clean ? { ...c, bars: res.bars, loading: false } : c
        ),
        chartSettings:
          s.chartSettings.priceScaleMode === "normal"
            ? { ...s.chartSettings, priceScaleMode: "percentage" }
            : s.chartSettings,
      }));
    } catch {
      set((s) => ({
        compareSymbols: s.compareSymbols.map((c) => (c.symbol === clean ? { ...c, loading: false } : c)),
      }));
    }
  },

  removeCompareSymbol: (symbol) =>
    set((s) => ({
      compareSymbols: s.compareSymbols.filter((c) => c.symbol !== symbol),
    })),

  refreshCompareSymbols: async () => {
    const list = get().compareSymbols;
    if (list.length === 0) return;
    const pane = get().panes.find((p) => p.id === get().activePaneId) ?? get().panes[0];
    if (!pane) return;
    const results = await Promise.all(
      list.map(async (c) => {
        try {
          const res = await api.getBars(c.symbol, pane.interval, pane.sessionMode, false);
          return { ...c, bars: res.bars, loading: false };
        } catch {
          return { ...c, loading: false };
        }
      })
    );
    set({ compareSymbols: results });
  },

  loadIndicatorTemplates: async () => {
    try {
      const list = await api.listIndicatorTemplates();
      set({ indicatorTemplates: list });
    } catch {
      // ignore
    }
  },

  saveIndicatorTemplate: async (name) => {
    const pane = get().panes.find((p) => p.id === get().activePaneId) ?? get().panes[0];
    const created = await api.createIndicatorTemplate(name, pane?.indicators ?? []);
    set((s) => ({ indicatorTemplates: [created, ...s.indicatorTemplates] }));
    get().showToast(`已保存指标模板「${created.name}」`);
    return created;
  },

  applyIndicatorTemplate: (id) => {
    const tpl = get().indicatorTemplates.find((t) => t.id === id);
    if (!tpl) return;
    const pid = get().activePaneId;
    set((s) => ({
      panes: s.panes.map((p) =>
        p.id === pid
          ? {
              ...p,
              indicators: tpl.indicators.map((ind, idx) => ({
                ...ind,
                id: `${ind.kind.toLowerCase()}-tpl-${Date.now()}-${idx}`,
                params: { ...ind.params },
              })),
            }
          : p
      ),
    }));
    get().showToast(`已应用指标模板「${tpl.name}」`);
  },

  deleteIndicatorTemplate: async (id) => {
    await api.deleteIndicatorTemplate(id);
    set((s) => ({ indicatorTemplates: s.indicatorTemplates.filter((t) => t.id !== id) }));
  },

  loadPaperAccount: async () => {
    try {
      const snap = await api.getPaperAccount();
      set({ paperSnapshot: snap });
    } catch {
      // ignore
    }
  },

  placePaperOrder: async (payload) => {
    set({ paperLoading: true });
    try {
      const snap = await api.createPaperOrder(payload);
      set({ paperSnapshot: snap, paperLoading: false });
      const actLabel = payload.order_type === "limit" ? "挂限价单" : payload.side === "buy" ? "市价买入" : "市价卖出";
      get().showToast(`${payload.symbol} ${actLabel} ${payload.qty} 股已提交`);
    } catch (err) {
      set({ paperLoading: false });
      throw err;
    }
  },

  cancelPaperOrder: async (orderId) => {
    const snap = await api.cancelPaperOrder(orderId);
    set({ paperSnapshot: snap });
    get().showToast("已撤回限价挂单");
  },

  closePaperPosition: async (symbol, referencePrice) => {
    const snap = await api.closePaperPosition(symbol, referencePrice);
    set({ paperSnapshot: snap });
    get().showToast(`已一键平仓 ${symbol}`);
  },

  updatePaperPositionSlTp: async (symbol, payload) => {
    const snap = await api.updatePaperPosition(symbol, payload);
    set({ paperSnapshot: snap });
    get().showToast(`已更新 ${symbol} 止损止盈`);
  },

  resetPaperAccount: async (initialCash = 100000) => {
    const snap = await api.resetPaperAccount(initialCash);
    set({ paperSnapshot: snap });
    get().showToast(`模拟盘已重置（初始 $${initialCash.toLocaleString()}）`);
  },

  requestChartScreenshot: (mode) =>
    set({
      screenshotRequest: { id: Date.now(), mode },
    }),

  setMobileSheet: (sheet) => {
    if (sheet === "watchlist" || sheet === "fundamentals" || sheet === "objects") {
      set({ mobileSheet: sheet, rightPanelTab: sheet, bottomDrawerOpen: false });
      if (sheet === "fundamentals") {
        const pane = get().panes.find((p) => p.id === get().activePaneId) ?? get().panes[0];
        if (pane) {
          void get().loadFundamentals(pane.symbol, get().fundamentalsPeriod);
        }
      }
      return;
    }
    if (sheet === "market") {
      const curTab = get().rightPanelTab;
      const nextTab: RightPanelTab = curTab === "watchlist" ? "heatmap" : curTab;
      set({ mobileSheet: "market", rightPanelTab: nextTab, bottomDrawerOpen: false });
      if (nextTab === "fundamentals") {
        const pane = get().panes.find((p) => p.id === get().activePaneId) ?? get().panes[0];
        if (pane) void get().loadFundamentals(pane.symbol, get().fundamentalsPeriod);
      }
      return;
    }
    set((s) => ({
      mobileSheet: sheet,
      bottomDrawerOpen: sheet === "none" ? s.bottomDrawerOpen : false,
    }));
  },

  checkAuth: async () => {
    try {
      const res = await api.authStatus();
      set({ authRequired: res.auth_required, authenticated: res.authenticated, authChecked: true });
    } catch {
      set({ authChecked: true });
    }
  },

  login: async (password) => {
    try {
      await api.login(password);
      set({ authenticated: true });
      return true;
    } catch {
      return false;
    }
  },

  loadWatchlist: async () => {
    const list = await api.getWatchlist();
    set({ watchlist: list });
    for (const item of list.slice(0, 8)) {
      api.getQuote(item.symbol).then((q) => get().upsertQuote(q)).catch(() => undefined);
    }
  },

  prefetchGroupQuotes: async (symbols) => {
    const now = Date.now();
    const currentQuotes = get().quotes;
    const candidates: string[] = [];
    for (const raw of symbols) {
      const sym = raw.trim().toUpperCase();
      if (!sym) continue;
      if (currentQuotes[sym]?.price !== null && currentQuotes[sym]?.price !== undefined) {
        const lastAt = groupQuoteLastPrefetch.get(sym) ?? 0;
        if (now - lastAt < 60_000) continue;
      }
      const lastAt = groupQuoteLastPrefetch.get(sym) ?? 0;
      if (now - lastAt < 60_000) continue;
      groupQuoteLastPrefetch.set(sym, now);
      candidates.push(sym);
      if (candidates.length >= 25) break;
    }
    if (candidates.length === 0) return;

    const concurrency = 4;
    let cursor = 0;
    const workers = Array.from({ length: Math.min(concurrency, candidates.length) }, async () => {
      while (cursor < candidates.length) {
        const sym = candidates[cursor++];
        try {
          const q = await api.getQuote(sym);
          get().upsertQuote(q);
        } catch {
          // ignore
        }
      }
    });
    await Promise.all(workers);
  },

  addToWatchlist: async (symbol, name = "") => {
    const grp = get().activeWatchlistGroupId;
    await api.addWatchlist(symbol, name, "自选", grp && grp !== "all" ? grp : "default");
    await get().loadWatchlist();
  },

  removeFromWatchlist: async (symbol) => {
    await api.deleteWatchlist(symbol);
    set((s) => ({ watchlist: s.watchlist.filter((w) => w.symbol !== symbol) }));
  },

  reorderWatchlist: async (nextList) => {
    const prev = get().watchlist;
    set({ watchlist: nextList });
    try {
      await api.reorderWatchlist(nextList.map((w) => w.symbol));
    } catch {
      set({ watchlist: prev });
      get().showToast("保存自选排序失败，已恢复原顺序");
    }
  },

  loadWatchlistGroups: async () => {
    try {
      const groups = await api.listWatchlistGroups();
      set({ watchlistGroups: groups });
    } catch {
      // ignore
    }
  },

  createWatchlistGroup: async (name) => {
    const created = await api.createWatchlistGroup(name);
    await get().loadWatchlistGroups();
    set({ activeWatchlistGroupId: created.id });
    get().showToast(`已新建自选分组「${created.name}」`);
    return created;
  },

  renameWatchlistGroup: async (id, name) => {
    await api.updateWatchlistGroup(id, name);
    await get().loadWatchlistGroups();
    get().showToast(`已重命名分组为「${name}」`);
  },

  deleteWatchlistGroup: async (id) => {
    await api.deleteWatchlistGroup(id);
    if (get().activeWatchlistGroupId === id) {
      set({ activeWatchlistGroupId: "all" });
    }
    await Promise.all([get().loadWatchlistGroups(), get().loadWatchlist()]);
    get().showToast("已删除自定义分组，所属标的已归回默认分组");
  },

  patchWatchlistItem: async (symbol, payload) => {
    const updated = await api.patchWatchlistItem(symbol, payload);
    set((s) => ({
      watchlist: s.watchlist.map((w) => (w.symbol === updated.symbol ? updated : w)),
    }));
  },

  setActiveWatchlistGroupId: (groupId) => set({ activeWatchlistGroupId: groupId }),

  setActiveFlagFilter: (flag) => set({ activeFlagFilter: flag }),

  loadHeatmapPresets: async () => {
    try {
      const presets = await api.listHeatmapPresets();
      set({ heatmapPresets: presets });
    } catch {
      // ignore
    }
  },

  createHeatmapPreset: async (name, symbols) => {
    const created = await api.createHeatmapPreset(name, symbols);
    await get().loadHeatmapPresets();
    get().showToast(`已保存自定义云图「${created.name}」`);
    return created;
  },

  updateHeatmapPreset: async (id, payload) => {
    const updated = await api.updateHeatmapPreset(id, payload);
    await get().loadHeatmapPresets();
    get().showToast(`已更新云图「${updated.name}」`);
    return updated;
  },

  deleteHeatmapPreset: async (id) => {
    await api.deleteHeatmapPreset(id);
    await get().loadHeatmapPresets();
    get().showToast("已删除自定义云图");
  },

  loadPaneData: async (paneId, refresh = false) => {
    const pane = get().panes.find((p) => p.id === paneId);
    if (!pane) return;
    const { symbol, interval, sessionMode } = pane;
    const layoutId = get().layoutId;

    set((s) => ({
      panes: s.panes.map((p) => (p.id === paneId ? { ...p, barsLoading: true, barsError: null } : p)),
    }));

    try {
      const [barsRes, drawingsRes] = await Promise.all([
        api.getBars(symbol, interval, sessionMode, refresh),
        api.getDrawings(symbol, layoutId),
      ]);
      set((s) => ({
        panes: s.panes.map((p) => {
          if (p.id !== paneId) return p;
          if (p.symbol !== symbol || p.interval !== interval || p.sessionMode !== sessionMode) return p;
          return {
            ...p,
            bars: barsRes.bars,
            cacheHit: barsRes.cache_hit,
            hasMoreHistory: barsRes.has_more ?? false,
            marketType: barsRes.market_type,
            drawings: drawingsRes,
            barsLoading: false,
            loadingOlderBars: false,
          };
        }),
      }));
      if (get().activePaneId === paneId) {
        api.getSummary(symbol).then((sum) => {
          if (get().activePaneId === paneId) set({ summary: sum });
        }).catch(() => undefined);
        void get().rerunMountedScripts();
        void get().refreshCompareSymbols();
      }
      if (!get().eventsBySymbol[symbol]) {
        void get().loadEvents(symbol);
      }
    } catch (err) {
      set((s) => ({
        panes: s.panes.map((p) =>
          p.id === paneId
            ? { ...p, barsLoading: false, barsError: err instanceof Error ? err.message : "加载 K 线失败" }
            : p
        ),
      }));
    }
  },

  loadOlderPaneBars: async (paneId) => {
    const pane = get().panes.find((p) => p.id === paneId);
    if (
      !pane ||
      pane.loadingOlderBars ||
      pane.hasMoreHistory === false ||
      pane.bars.length === 0 ||
      get().replay.active
    ) {
      return 0;
    }
    const { symbol, interval, sessionMode } = pane;
    const beforeTs = pane.bars[0].ts;

    set((s) => ({
      panes: s.panes.map((p) => (p.id === paneId ? { ...p, loadingOlderBars: true } : p)),
    }));

    try {
      const res = await api.getBars(symbol, interval, sessionMode, false, { limit: 1200, beforeTs });
      let addedCount = 0;
      set((s) => ({
        panes: s.panes.map((p) => {
          if (p.id !== paneId) return p;
          if (p.symbol !== symbol || p.interval !== interval || p.sessionMode !== sessionMode) {
            return { ...p, loadingOlderBars: false };
          }
          const existingFirstTs = p.bars[0]?.ts ?? beforeTs;
          const older = res.bars.filter((b) => b.ts < existingFirstTs);
          addedCount = older.length;
          return {
            ...p,
            bars: older.length > 0 ? [...older, ...p.bars] : p.bars,
            hasMoreHistory: Boolean(res.has_more),
            loadingOlderBars: false,
          };
        }),
      }));
      return addedCount;
    } catch {
      set((s) => ({
        panes: s.panes.map((p) => (p.id === paneId ? { ...p, loadingOlderBars: false } : p)),
      }));
      return 0;
    }
  },

  loadAllPanesData: async (refresh = false) => {
    const ids = get().panes.map((p) => p.id);
    await Promise.all(ids.map((id) => get().loadPaneData(id, refresh)));
  },

  upsertLiveBar: (symbol, interval, bar) => {
    set((s) => ({
      panes: s.panes.map((p) => {
        if (p.symbol !== symbol || p.interval !== interval) return p;
        if (p.sessionMode === "rth" && p.marketType === "us_equity" && bar.session !== "regular") {
          return p;
        }
        const prev = p.bars;
        if (prev.length === 0) return { ...p, bars: [bar] };
        const last = prev[prev.length - 1];
        if (last.ts === bar.ts) {
          const next = prev.slice();
          next[next.length - 1] = bar;
          return { ...p, bars: next };
        }
        if (bar.ts > last.ts) {
          return { ...p, bars: [...prev, bar] };
        }
        return p;
      }),
    }));
  },

  setStreamStatus: (patch) => {
    set((s) => ({
      streamStatus: { ...s.streamStatus, ...patch },
    }));
  },

  upsertQuote: (quote) => {
    const now = Date.now();
    set((s) => {
      const prevPrice = s.quotes[quote.symbol]?.price;
      const nextPrice = quote.price;
      let nextDirections = s.quoteDirections;
      if (
        prevPrice !== null &&
        prevPrice !== undefined &&
        nextPrice !== null &&
        nextPrice !== undefined &&
        prevPrice !== nextPrice
      ) {
        nextDirections = {
          ...s.quoteDirections,
          [quote.symbol]: { dir: nextPrice > prevPrice ? "up" : "down", ts: now },
        };
      }
      return {
        quotes: { ...s.quotes, [quote.symbol]: quote },
        quoteDirections: nextDirections,
        streamStatus: { ...s.streamStatus, lastTickAt: now },
      };
    });
    const snap = get().paperSnapshot;
    const price = quote.price;
    if (!snap || price === null || price <= 0) return;
    const hasActive =
      snap.positions.some((p) => p.symbol === quote.symbol) ||
      snap.orders.some((o) => o.symbol === quote.symbol && o.status === "pending");
    if (!hasActive) return;

    const lastTs = paperEvalLastRun.get(quote.symbol) ?? 0;
    if (now - lastTs < 3000) return;
    paperEvalLastRun.set(quote.symbol, now);
    api
      .evaluatePaperPrice(quote.symbol, price)
      .then((nextSnap) => {
        set({ paperSnapshot: nextSnap });
        if (nextSnap.triggered_events.length > 0) {
          get().showToast(nextSnap.triggered_events[0]);
        }
      })
      .catch(() => undefined);
  },

  toggleIndicator: (id) => {
    const pid = get().activePaneId;
    set((s) => ({
      panes: s.panes.map((p) =>
        p.id === pid
          ? { ...p, indicators: p.indicators.map((ind) => (ind.id === id ? { ...ind, visible: !ind.visible } : ind)) }
          : p
      ),
    }));
  },

  addIndicator: (kind) => {
    const pid = get().activePaneId;
    const tpl = INDICATOR_TEMPLATES[kind];
    set((s) => ({
      panes: s.panes.map((p) => {
        if (p.id !== pid) return p;
        const existing = p.indicators.find((i) => i.kind === kind);
        if (existing) {
          return {
            ...p,
            indicators: p.indicators.map((i) => (i.id === existing.id ? { ...i, visible: true } : i)),
          };
        }
        const next: IndicatorConfig = {
          id: `${kind.toLowerCase()}-${Date.now()}`,
          kind,
          name: tpl.name,
          pane: tpl.pane,
          visible: true,
          params: { ...tpl.params },
        };
        return { ...p, indicators: [...p.indicators, next] };
      }),
    }));
  },

  updateIndicatorParams: (id, params) => {
    const pid = get().activePaneId;
    set((s) => ({
      panes: s.panes.map((p) =>
        p.id === pid
          ? {
              ...p,
              indicators: p.indicators.map((ind) =>
                ind.id === id ? { ...ind, params: { ...ind.params, ...params } } : ind
              ),
            }
          : p
      ),
    }));
  },

  removeIndicator: (id) => {
    const pid = get().activePaneId;
    set((s) => ({
      panes: s.panes.map((p) =>
        p.id === pid ? { ...p, indicators: p.indicators.filter((ind) => ind.id !== id) } : p
      ),
    }));
  },

  addDrawing: async (paneId, toolType, points, style) => {
    const pane = get().panes.find((p) => p.id === paneId);
    if (!pane) return;
    const layoutId = get().layoutId;
    const created = await api.createDrawing({
      symbol: pane.symbol,
      layout_id: layoutId,
      tool_type: toolType,
      points,
      style: style ?? { color: "#2962ff", lineWidth: 2, lineStyle: "solid" },
    });
    const stay = get().stayInDrawingMode;
    const cmd: DrawingCommand = { kind: "add", symbol: pane.symbol, drawing: created };
    set((s) => ({
      panes: s.panes.map((p) =>
        p.symbol === pane.symbol ? { ...p, drawings: [...p.drawings, created] } : p
      ),
      activeTool: stay ? s.activeTool : "crosshair",
      selectedDrawingId: created.id,
      drawingUndoStack: [...s.drawingUndoStack, cmd].slice(-50),
      drawingRedoStack: [],
    }));
  },

  updateDrawing: async (id, payload) => {
    const prevTarget = get().panes.flatMap((p) => p.drawings).find((d) => d.id === id);
    if (!prevTarget) return;
    const before = {
      points: prevTarget.points.map((p) => ({ ...p })),
      style: { ...prevTarget.style },
      locked: prevTarget.locked,
      visible: prevTarget.visible,
    };

    set((s) => ({
      panes: s.panes.map((p) => ({
        ...p,
        drawings: p.drawings.map((d) =>
          d.id === id
            ? {
                ...d,
                points: payload.points ?? d.points,
                style: payload.style ? { ...d.style, ...payload.style } : d.style,
                locked: payload.locked ?? d.locked,
                visible: payload.visible ?? d.visible,
              }
            : d
        ),
      })),
    }));
    const target = get().panes.flatMap((p) => p.drawings).find((d) => d.id === id);
    if (!target) return;
    const after = {
      points: target.points.map((p) => ({ ...p })),
      style: { ...target.style },
      locked: target.locked,
      visible: target.visible,
    };
    const updCmd: DrawingCommand = { kind: "update", id, before, after };
    set((s) => ({
      drawingUndoStack: [...s.drawingUndoStack, updCmd].slice(-50),
      drawingRedoStack: [],
    }));
    await api.updateDrawing(id, {
      points: payload.points,
      style: payload.style ? target.style : undefined,
      locked: payload.locked,
      visible: payload.visible,
    });
  },

  deleteDrawing: async (id) => {
    const target = get().panes.flatMap((p) => p.drawings).find((d) => d.id === id);
    await api.deleteDrawing(id);
    const delCmd: DrawingCommand | null = target ? { kind: "delete", symbol: target.symbol, drawing: target } : null;
    set((s) => ({
      panes: s.panes.map((p) => ({
        ...p,
        drawings: p.drawings.filter((d) => d.id !== id),
      })),
      selectedDrawingId: s.selectedDrawingId === id ? null : s.selectedDrawingId,
      drawingUndoStack: delCmd ? [...s.drawingUndoStack, delCmd].slice(-50) : s.drawingUndoStack,
      drawingRedoStack: [],
    }));
  },

  clearPaneDrawings: async (paneId) => {
    const pid = paneId ?? get().activePaneId;
    const pane = get().panes.find((p) => p.id === pid);
    if (!pane || pane.drawings.length === 0) return;
    const layoutId = get().layoutId;
    const snapshot = pane.drawings.map((d) => ({ ...d, points: d.points.map((pt) => ({ ...pt })), style: { ...d.style } }));
    await api.clearDrawings(pane.symbol, layoutId);
    const clearCmd: DrawingCommand = { kind: "clear", symbol: pane.symbol, layoutId, drawings: snapshot };
    set((s) => ({
      panes: s.panes.map((p) => (p.symbol === pane.symbol ? { ...p, drawings: [] } : p)),
      selectedDrawingId: null,
      drawingUndoStack: [...s.drawingUndoStack, clearCmd].slice(-50),
      drawingRedoStack: [],
    }));
  },

  undoDrawing: async () => {
    const stack = get().drawingUndoStack;
    if (stack.length === 0) return;
    const cmd = stack[stack.length - 1];
    set((s) => ({
      drawingUndoStack: s.drawingUndoStack.slice(0, -1),
      drawingRedoStack: [...s.drawingRedoStack, cmd].slice(-50),
    }));

    if (cmd.kind === "add") {
      await api.deleteDrawing(cmd.drawing.id).catch(() => undefined);
      set((s) => ({
        panes: s.panes.map((p) =>
          p.symbol === cmd.symbol
            ? { ...p, drawings: p.drawings.filter((d) => d.id !== cmd.drawing.id) }
            : p
        ),
        selectedDrawingId: s.selectedDrawingId === cmd.drawing.id ? null : s.selectedDrawingId,
      }));
    } else if (cmd.kind === "delete") {
      const recreated = await api.createDrawing({
        id: cmd.drawing.id,
        symbol: cmd.drawing.symbol,
        layout_id: cmd.drawing.layout_id,
        tool_type: cmd.drawing.tool_type,
        points: cmd.drawing.points,
        style: cmd.drawing.style,
        locked: cmd.drawing.locked,
        visible: cmd.drawing.visible,
      });
      set((s) => ({
        panes: s.panes.map((p) =>
          p.symbol === cmd.symbol ? { ...p, drawings: [...p.drawings, recreated] } : p
        ),
        selectedDrawingId: recreated.id,
      }));
    } else if (cmd.kind === "update") {
      await api.updateDrawing(cmd.id, cmd.before);
      set((s) => ({
        panes: s.panes.map((p) => ({
          ...p,
          drawings: p.drawings.map((d) => (d.id === cmd.id ? { ...d, ...cmd.before } : d)),
        })),
      }));
    } else if (cmd.kind === "clear") {
      const restored: DrawingObject[] = [];
      for (const item of cmd.drawings) {
        const r = await api.createDrawing({
          id: item.id,
          symbol: item.symbol,
          layout_id: item.layout_id,
          tool_type: item.tool_type,
          points: item.points,
          style: item.style,
          locked: item.locked,
          visible: item.visible,
        });
        restored.push(r);
      }
      set((s) => ({
        panes: s.panes.map((p) => (p.symbol === cmd.symbol ? { ...p, drawings: restored } : p)),
      }));
    }
  },

  redoDrawing: async () => {
    const stack = get().drawingRedoStack;
    if (stack.length === 0) return;
    const cmd = stack[stack.length - 1];
    set((s) => ({
      drawingRedoStack: s.drawingRedoStack.slice(0, -1),
      drawingUndoStack: [...s.drawingUndoStack, cmd].slice(-50),
    }));

    if (cmd.kind === "add") {
      const recreated = await api.createDrawing({
        id: cmd.drawing.id,
        symbol: cmd.drawing.symbol,
        layout_id: cmd.drawing.layout_id,
        tool_type: cmd.drawing.tool_type,
        points: cmd.drawing.points,
        style: cmd.drawing.style,
        locked: cmd.drawing.locked,
        visible: cmd.drawing.visible,
      });
      set((s) => ({
        panes: s.panes.map((p) =>
          p.symbol === cmd.symbol ? { ...p, drawings: [...p.drawings, recreated] } : p
        ),
        selectedDrawingId: recreated.id,
      }));
    } else if (cmd.kind === "delete") {
      await api.deleteDrawing(cmd.drawing.id).catch(() => undefined);
      set((s) => ({
        panes: s.panes.map((p) =>
          p.symbol === cmd.symbol
            ? { ...p, drawings: p.drawings.filter((d) => d.id !== cmd.drawing.id) }
            : p
        ),
        selectedDrawingId: s.selectedDrawingId === cmd.drawing.id ? null : s.selectedDrawingId,
      }));
    } else if (cmd.kind === "update") {
      await api.updateDrawing(cmd.id, cmd.after);
      set((s) => ({
        panes: s.panes.map((p) => ({
          ...p,
          drawings: p.drawings.map((d) => (d.id === cmd.id ? { ...d, ...cmd.after } : d)),
        })),
      }));
    } else if (cmd.kind === "clear") {
      await api.clearDrawings(cmd.symbol, cmd.layoutId);
      set((s) => ({
        panes: s.panes.map((p) => (p.symbol === cmd.symbol ? { ...p, drawings: [] } : p)),
        selectedDrawingId: null,
      }));
    }
  },

  loadLayoutsList: async () => {
    try {
      const list = await api.listLayouts();
      set({ savedLayouts: list });
    } catch {
      // ignore
    }
  },

  bootstrapDefaultLayout: async () => {
    await get().loadLayoutsList();
    try {
      const hasDefault = get().savedLayouts.some((l) => l.id === "default");
      const layout = hasDefault ? await api.getLayout("default") : null;
      const cfg = layout?.config;
      if (layout && cfg && cfg.panes && cfg.panes.length > 0) {
        const restoredPanes = cfg.panes.map((pc) =>
          makePane(pc.id, pc.symbol, pc.interval, pc.indicators?.length ? pc.indicators : undefined)
        );
        restoredPanes.forEach((p, idx) => {
          p.sessionMode = cfg.panes[idx].sessionMode ?? "eth";
          p.chartStyle = cfg.panes[idx].chartStyle ?? "candles";
        });
        set({
          layoutId: layout.id,
          layoutName: layout.name,
          splitMode: cfg.splitMode ?? "1",
          syncOptions: cfg.syncOptions ?? { symbol: false, interval: false, crosshair: true, timeRange: false },
          panes: restoredPanes,
          activePaneId: restoredPanes.some((p) => p.id === cfg.activePaneId)
            ? cfg.activePaneId
            : restoredPanes[0].id,
        });
      }
    } catch {
      // 首次运行无已保存布局时使用默认配置
    }
    await get().loadAllPanesData(false);
  },

  saveCurrentLayout: async (id, name) => {
    const s = get();
    const targetId = id || s.layoutId || "default";
    const targetName = name || s.layoutName || "默认工作区";
    const config: LayoutConfig = {
      splitMode: s.splitMode,
      syncOptions: s.syncOptions,
      activePaneId: s.activePaneId,
      panes: s.panes.map((p) => ({
        id: p.id,
        symbol: p.symbol,
        interval: p.interval,
        sessionMode: p.sessionMode,
        chartStyle: p.chartStyle,
        indicators: p.indicators,
      })),
    };
    const saved = await api.saveLayout(targetId, targetName, config);
    await get().loadLayoutsList();
    set({ layoutId: saved.id, layoutName: saved.name, layoutToast: `已保存布局「${saved.name}」` });
    window.setTimeout(() => {
      if (get().layoutToast?.includes(saved.name)) set({ layoutToast: null });
    }, 2500);
  },

  applyLayoutById: async (id) => {
    const layout = await api.getLayout(id);
    const cfg = layout.config;
    const restoredPanes = cfg.panes.map((pc) => {
      const p = makePane(pc.id, pc.symbol, pc.interval, pc.indicators?.length ? pc.indicators : undefined);
      p.sessionMode = pc.sessionMode ?? "eth";
      p.chartStyle = pc.chartStyle ?? "candles";
      return p;
    });
    set({
      layoutId: layout.id,
      layoutName: layout.name,
      splitMode: cfg.splitMode,
      syncOptions: cfg.syncOptions,
      panes: restoredPanes,
      activePaneId: cfg.activePaneId || restoredPanes[0]?.id || "pane-1",
      selectedDrawingId: null,
    });
    await get().loadAllPanesData(false);
  },

  deleteLayoutById: async (id) => {
    await api.deleteLayout(id);
    await get().loadLayoutsList();
    if (get().layoutId === id) {
      await get().applyLayoutById("default");
    }
  },
}));

/** 方便组件直接获取当前激活分屏配置 */
export function useActivePane(): ChartPaneState {
  return useAppStore((s) => s.panes.find((p) => p.id === s.activePaneId) ?? s.panes[0]);
}
