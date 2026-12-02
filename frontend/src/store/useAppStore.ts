import { create } from "zustand";
import { api } from "../services/api";
import type {
  Bar,
  ChartStyle,
  ColorScheme,
  DrawingObject,
  DrawingTool,
  IndicatorConfig,
  Interval,
  Quote,
  SessionMode,
  SymbolSummary,
  ThemeMode,
  TimezoneMode,
  WatchlistItem,
} from "../types/market";

interface AppState {
  symbol: string;
  interval: Interval;
  sessionMode: SessionMode;
  showSessionHighlight: boolean;
  chartStyle: ChartStyle;
  timezone: TimezoneMode;
  theme: ThemeMode;
  colorScheme: ColorScheme;
  activeTool: DrawingTool;
  selectedDrawingId: string | null;

  bars: Bar[];
  barsLoading: boolean;
  barsError: string | null;
  cacheHit: boolean;
  marketType: string;

  watchlist: WatchlistItem[];
  quotes: Record<string, Quote>;
  summary: SymbolSummary | null;
  drawings: DrawingObject[];
  indicators: IndicatorConfig[];

  searchModalOpen: boolean;
  indicatorModalOpen: boolean;
  bottomDrawerOpen: boolean;
  bottomTab: "pine" | "backtest" | "alerts";

  authRequired: boolean;
  authenticated: boolean;
  authChecked: boolean;

  setSymbol: (symbol: string) => void;
  setInterval: (interval: Interval) => void;
  setSessionMode: (mode: SessionMode) => void;
  toggleSessionHighlight: () => void;
  setChartStyle: (style: ChartStyle) => void;
  setTimezone: (tz: TimezoneMode) => void;
  toggleTheme: () => void;
  toggleColorScheme: () => void;
  setActiveTool: (tool: DrawingTool) => void;
  setSelectedDrawingId: (id: string | null) => void;

  setSearchModalOpen: (open: boolean) => void;
  setIndicatorModalOpen: (open: boolean) => void;
  setBottomDrawer: (open: boolean, tab?: "pine" | "backtest" | "alerts") => void;

  checkAuth: () => Promise<void>;
  login: (password: string) => Promise<boolean>;

  loadWatchlist: () => Promise<void>;
  addToWatchlist: (symbol: string, name?: string) => Promise<void>;
  removeFromWatchlist: (symbol: string) => Promise<void>;

  loadChartData: (refresh?: boolean) => Promise<void>;
  upsertLiveBar: (symbol: string, interval: string, bar: Bar) => void;
  upsertQuote: (quote: Quote) => void;

  toggleIndicator: (id: string) => void;
  addIndicator: (kind: IndicatorConfig["kind"]) => void;
  updateIndicatorParams: (id: string, params: Record<string, number>) => void;
  removeIndicator: (id: string) => void;

  addDrawing: (toolType: "horizontal_line" | "trend_line", points: Array<{ time: number; price: number }>) => Promise<void>;
  updateDrawingPoints: (id: string, points: Array<{ time: number; price: number }>) => Promise<void>;
  deleteDrawing: (id: string) => Promise<void>;
}

const DEFAULT_INDICATORS: IndicatorConfig[] = [
  { id: "vol-default", kind: "VOL", name: "成交量 VOL", pane: "sub", visible: true, params: {} },
  { id: "ma-default", kind: "MA", name: "移动平均线 MA", pane: "main", visible: true, params: { p1: 5, p2: 10, p3: 20, p4: 60 } },
  { id: "macd-default", kind: "MACD", name: "MACD", pane: "sub", visible: true, params: { fast: 12, slow: 26, signal: 9 } },
];

const INDICATOR_TEMPLATES: Record<IndicatorConfig["kind"], { name: string; pane: "main" | "sub"; params: Record<string, number> }> = {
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

export const useAppStore = create<AppState>((set, get) => ({
  symbol: "AAPL",
  interval: "5m",
  sessionMode: "eth",
  showSessionHighlight: true,
  chartStyle: "candles",
  timezone: "America/New_York",
  theme: "dark",
  colorScheme: "intl",
  activeTool: "crosshair",
  selectedDrawingId: null,

  bars: [],
  barsLoading: false,
  barsError: null,
  cacheHit: false,
  marketType: "us_equity",

  watchlist: [],
  quotes: {},
  summary: null,
  drawings: [],
  indicators: DEFAULT_INDICATORS,

  searchModalOpen: false,
  indicatorModalOpen: false,
  bottomDrawerOpen: false,
  bottomTab: "pine",

  authRequired: false,
  authenticated: true,
  authChecked: false,

  setSymbol: (symbol) => {
    const clean = symbol.trim().toUpperCase();
    if (!clean) return;
    set({ symbol: clean, selectedDrawingId: null });
    void get().loadChartData(false);
  },
  setInterval: (interval) => {
    set({ interval });
    void get().loadChartData(false);
  },
  setSessionMode: (sessionMode) => {
    set({ sessionMode });
    void get().loadChartData(false);
  },
  toggleSessionHighlight: () => set((s) => ({ showSessionHighlight: !s.showSessionHighlight })),
  setChartStyle: (chartStyle) => set({ chartStyle }),
  setTimezone: (timezone) => set({ timezone }),
  toggleTheme: () =>
    set((s) => {
      const next = s.theme === "dark" ? "light" : "dark";
      if (next === "light") document.documentElement.classList.add("theme-light");
      else document.documentElement.classList.remove("theme-light");
      return { theme: next };
    }),
  toggleColorScheme: () => set((s) => ({ colorScheme: s.colorScheme === "intl" ? "cn" : "intl" })),
  setActiveTool: (activeTool) => set({ activeTool }),
  setSelectedDrawingId: (selectedDrawingId) => set({ selectedDrawingId }),

  setSearchModalOpen: (searchModalOpen) => set({ searchModalOpen }),
  setIndicatorModalOpen: (indicatorModalOpen) => set({ indicatorModalOpen }),
  setBottomDrawer: (open, tab) =>
    set((s) => ({ bottomDrawerOpen: open, bottomTab: tab ?? s.bottomTab })),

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
    // 首屏轻拉前几只实时快照，其余由 WebSocket 陆续补齐
    for (const item of list.slice(0, 6)) {
      api.getQuote(item.symbol).then((q) => get().upsertQuote(q)).catch(() => undefined);
    }
  },

  addToWatchlist: async (symbol, name = "") => {
    await api.addWatchlist(symbol, name);
    await get().loadWatchlist();
  },

  removeFromWatchlist: async (symbol) => {
    await api.deleteWatchlist(symbol);
    set((s) => ({ watchlist: s.watchlist.filter((w) => w.symbol !== symbol) }));
  },

  loadChartData: async (refresh = false) => {
    const { symbol, interval, sessionMode } = get();
    set({ barsLoading: true, barsError: null });
    try {
      const [barsRes, drawingsRes] = await Promise.all([
        api.getBars(symbol, interval, sessionMode, refresh),
        api.getDrawings(symbol, "default"),
      ]);
      // 防止切换标的后的过期响应覆盖
      if (get().symbol === symbol && get().interval === interval && get().sessionMode === sessionMode) {
        set({
          bars: barsRes.bars,
          cacheHit: barsRes.cache_hit,
          marketType: barsRes.market_type,
          drawings: drawingsRes,
          barsLoading: false,
        });
      }
      api.getSummary(symbol).then((sum) => {
        if (get().symbol === symbol) set({ summary: sum });
      }).catch(() => undefined);
    } catch (err) {
      set({
        barsLoading: false,
        barsError: err instanceof Error ? err.message : "加载 K 线失败",
      });
    }
  },

  upsertLiveBar: (symbol, interval, bar) => {
    const state = get();
    if (state.symbol !== symbol || state.interval !== interval) return;
    if (state.sessionMode === "rth" && state.marketType === "us_equity" && bar.session !== "regular") {
      return;
    }
    const prev = state.bars;
    if (prev.length === 0) {
      set({ bars: [bar] });
      return;
    }
    const last = prev[prev.length - 1];
    if (last.ts === bar.ts) {
      const next = prev.slice();
      next[next.length - 1] = bar;
      set({ bars: next });
    } else if (bar.ts > last.ts) {
      set({ bars: [...prev, bar] });
    }
  },

  upsertQuote: (quote) =>
    set((s) => ({
      quotes: { ...s.quotes, [quote.symbol]: quote },
    })),

  toggleIndicator: (id) =>
    set((s) => ({
      indicators: s.indicators.map((ind) => (ind.id === id ? { ...ind, visible: !ind.visible } : ind)),
    })),

  addIndicator: (kind) =>
    set((s) => {
      const tpl = INDICATOR_TEMPLATES[kind];
      const existing = s.indicators.find((i) => i.kind === kind);
      if (existing) {
        return {
          indicators: s.indicators.map((i) => (i.id === existing.id ? { ...i, visible: true } : i)),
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
      return { indicators: [...s.indicators, next] };
    }),

  updateIndicatorParams: (id, params) =>
    set((s) => ({
      indicators: s.indicators.map((ind) => (ind.id === id ? { ...ind, params: { ...ind.params, ...params } } : ind)),
    })),

  removeIndicator: (id) =>
    set((s) => ({
      indicators: s.indicators.filter((ind) => ind.id !== id),
    })),

  addDrawing: async (toolType, points) => {
    const symbol = get().symbol;
    const created = await api.createDrawing({
      symbol,
      layout_id: "default",
      tool_type: toolType,
      points,
      style: { color: "#2962ff", lineWidth: 2 },
    });
    set((s) => ({
      drawings: [...s.drawings, created],
      activeTool: "crosshair",
      selectedDrawingId: created.id,
    }));
  },

  updateDrawingPoints: async (id, points) => {
    set((s) => ({
      drawings: s.drawings.map((d) => (d.id === id ? { ...d, points } : d)),
    }));
    await api.updateDrawing(id, { points });
  },

  deleteDrawing: async (id) => {
    await api.deleteDrawing(id);
    set((s) => ({
      drawings: s.drawings.filter((d) => d.id !== id),
      selectedDrawingId: s.selectedDrawingId === id ? null : s.selectedDrawingId,
    }));
  },
}));
