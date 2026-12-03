import type {
  AggregatedNewsResponse,
  AlertChannels,
  AlertCondition,
  AlertLogItem,
  AlertRule,
  BacktestRunRecord,
  BarsResponse,
  CalendarResponse,
  DrawingObject,
  DrawingPoint,
  DrawingStyle,
  FundamentalsResponse,
  HeatmapPreset,
  HeatmapResponse,
  IndicatorConfig,
  IndicatorTemplateRecord,
  LayoutConfig,
  LayoutRecord,
  MarketEvent,
  PaperAccountSnapshot,
  PersistableDrawingTool,
  Quote,
  ScreenerResponse,
  ScriptEngine,
  ScriptImportUrlResponse,
  ScriptRecord,
  SearchResult,
  SymbolNote,
  SymbolSummary,
  WatchlistFlagColor,
  WatchlistGroup,
  WatchlistItem,
} from "../types/market";

class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: "include",
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    let msg = res.statusText;
    try {
      const body = await res.json();
      msg = body.detail || msg;
    } catch {
      // ignore json parse failure
    }
    throw new ApiError(res.status, msg);
  }
  return res.json() as Promise<T>;
}

export const api = {
  authStatus: () => request<{ auth_required: boolean; authenticated: boolean }>("/api/auth/status"),
  login: (password: string) =>
    request<{ authenticated: boolean; token: string }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ password }),
    }),
  searchSymbols: (q: string) => request<SearchResult[]>(`/api/search?q=${encodeURIComponent(q)}`),
  getBars: (
    symbol: string,
    interval: string,
    sessionMode: "eth" | "rth",
    refresh = false,
    options?: { limit?: number; beforeTs?: number }
  ) => {
    const limit = options?.limit ?? 1200;
    const beforeQuery = options?.beforeTs ? `&before_ts=${encodeURIComponent(String(options.beforeTs))}` : "";
    return request<BarsResponse>(
      `/api/bars?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}&session_mode=${sessionMode}&limit=${limit}${beforeQuery}&refresh=${refresh}`
    );
  },
  getQuote: (symbol: string) => request<Quote>(`/api/quote?symbol=${encodeURIComponent(symbol)}`),
  getSummary: (symbol: string) => request<SymbolSummary>(`/api/summary/${encodeURIComponent(symbol)}`),
  getEvents: (symbol: string) => request<MarketEvent[]>(`/api/events/${encodeURIComponent(symbol)}`),
  getFundamentals: (symbol: string, periodType: "annual" | "quarterly" = "annual") =>
    request<FundamentalsResponse>(
      `/api/fundamentals/${encodeURIComponent(symbol)}?period_type=${encodeURIComponent(periodType)}`
    ),
  getCacheStatus: () =>
    request<{ total_bars: number; symbols_cached: number; last_updated: number; last_archive_run_at: number }>(
      "/api/cache/status"
    ),
  getWatchlist: () => request<WatchlistItem[]>("/api/watchlist"),
  addWatchlist: (symbol: string, name = "", category = "自选", group_id = "default") =>
    request<WatchlistItem>("/api/watchlist", {
      method: "POST",
      body: JSON.stringify({ symbol, name, category, group_id }),
    }),
  patchWatchlistItem: (
    symbol: string,
    payload: { group_id?: string; flag_color?: WatchlistFlagColor | null }
  ) =>
    request<WatchlistItem>(`/api/watchlist/${encodeURIComponent(symbol)}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteWatchlist: (symbol: string) =>
    request<{ deleted: string }>(`/api/watchlist/${encodeURIComponent(symbol)}`, { method: "DELETE" }),
  reorderWatchlist: (symbols: string[]) =>
    request<{ updated: number }>("/api/watchlist/reorder", {
      method: "PUT",
      body: JSON.stringify({ symbols }),
    }),
  listWatchlistGroups: () => request<WatchlistGroup[]>("/api/watchlist/groups"),
  createWatchlistGroup: (name: string) =>
    request<WatchlistGroup>("/api/watchlist/groups", {
      method: "POST",
      body: JSON.stringify({ name }),
    }),
  updateWatchlistGroup: (id: string, name: string) =>
    request<WatchlistGroup>(`/api/watchlist/groups/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify({ name }),
    }),
  deleteWatchlistGroup: (id: string) =>
    request<{ deleted: string }>(`/api/watchlist/groups/${encodeURIComponent(id)}`, { method: "DELETE" }),

  getDrawings: (symbol: string, layoutId = "default") =>
    request<DrawingObject[]>(
      `/api/drawings?symbol=${encodeURIComponent(symbol)}&layout_id=${encodeURIComponent(layoutId)}`
    ),
  createDrawing: (payload: {
    id?: string;
    symbol: string;
    layout_id?: string;
    tool_type: PersistableDrawingTool;
    points: DrawingPoint[];
    style?: DrawingStyle;
    locked?: boolean;
    visible?: boolean;
  }) =>
    request<DrawingObject>("/api/drawings", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateDrawing: (
    id: string,
    payload: { points?: DrawingPoint[]; style?: DrawingStyle; locked?: boolean; visible?: boolean }
  ) =>
    request<DrawingObject>(`/api/drawings/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  deleteDrawing: (id: string) =>
    request<{ deleted: string }>(`/api/drawings/${encodeURIComponent(id)}`, { method: "DELETE" }),
  clearDrawings: (symbol: string, layoutId = "default") =>
    request<{ deleted_count: number }>(
      `/api/drawings?symbol=${encodeURIComponent(symbol)}&layout_id=${encodeURIComponent(layoutId)}`,
      { method: "DELETE" }
    ),

  listLayouts: () => request<LayoutRecord[]>("/api/layouts"),
  getLayout: (id: string) => request<LayoutRecord>(`/api/layouts/${encodeURIComponent(id)}`),
  saveLayout: (id: string, name: string, config: LayoutConfig) =>
    request<LayoutRecord>(`/api/layouts/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify({ name, config }),
    }),
  deleteLayout: (id: string) =>
    request<{ deleted: string }>(`/api/layouts/${encodeURIComponent(id)}`, { method: "DELETE" }),

  listScripts: () => request<ScriptRecord[]>("/api/scripts"),
  importScriptFromUrl: (url: string) =>
    request<ScriptImportUrlResponse>("/api/scripts/import-url", {
      method: "POST",
      body: JSON.stringify({ url }),
    }),
  createScript: (payload: {
    name: string;
    engine: ScriptEngine;
    code: string;
    params?: Record<string, unknown>;
    source_url?: string;
    inputs?: Record<string, unknown>;
    mounted?: boolean;
    mount_order?: number;
  }) =>
    request<ScriptRecord>("/api/scripts", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateScript: (
    id: string,
    payload: {
      name?: string;
      code?: string;
      params?: Record<string, unknown>;
      source_url?: string;
      inputs?: Record<string, unknown>;
      mounted?: boolean;
      mount_order?: number;
    }
  ) =>
    request<ScriptRecord>(`/api/scripts/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  deleteScript: (id: string) =>
    request<{ deleted: string }>(`/api/scripts/${encodeURIComponent(id)}`, { method: "DELETE" }),

  runBacktest: (payload: {
    symbol: string;
    interval: string;
    session_mode?: "eth" | "rth";
    script_id?: string;
    code?: string;
    initial_cash?: number;
    commission?: number;
    slippage_bps?: number;
    params?: Record<string, unknown>;
  }) =>
    request<BacktestRunRecord>("/api/backtest/run", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listBacktestRuns: (limit = 20) => request<BacktestRunRecord[]>(`/api/backtest/runs?limit=${limit}`),
  deleteBacktestRun: (id: string) =>
    request<{ deleted: string }>(`/api/backtest/runs/${encodeURIComponent(id)}`, { method: "DELETE" }),

  listAlerts: () => request<AlertRule[]>("/api/alerts"),
  listAlertLogs: (limit = 50) => request<AlertLogItem[]>(`/api/alerts/logs?limit=${limit}`),
  createAlert: (payload: {
    symbol: string;
    interval: string;
    condition: AlertCondition;
    channels: AlertChannels;
  }) =>
    request<AlertRule>("/api/alerts", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateAlert: (
    id: string,
    payload: { status?: "active" | "paused" | "triggered"; condition?: AlertCondition; channels?: AlertChannels }
  ) =>
    request<AlertRule>(`/api/alerts/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  deleteAlert: (id: string) =>
    request<{ deleted: string }>(`/api/alerts/${encodeURIComponent(id)}`, { method: "DELETE" }),
  evaluateAlertNow: (id: string) =>
    request<{ triggered: boolean; detail: string; log: AlertLogItem | null }>(
      `/api/alerts/${encodeURIComponent(id)}/evaluate`,
      { method: "POST" }
    ),
  testFeishu: (payload: { webhook_url?: string; secret?: string; message?: string }) =>
    request<{ ok: boolean; detail: string }>("/api/alerts/test-feishu", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listIndicatorTemplates: () => request<IndicatorTemplateRecord[]>("/api/indicator-templates"),
  createIndicatorTemplate: (name: string, indicators: IndicatorConfig[]) =>
    request<IndicatorTemplateRecord>("/api/indicator-templates", {
      method: "POST",
      body: JSON.stringify({ name, indicators }),
    }),
  deleteIndicatorTemplate: (id: string) =>
    request<{ deleted: string }>(`/api/indicator-templates/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),

  getPaperAccount: () => request<PaperAccountSnapshot>("/api/paper/account"),
  resetPaperAccount: (initial_cash = 100000) =>
    request<PaperAccountSnapshot>("/api/paper/reset", {
      method: "POST",
      body: JSON.stringify({ initial_cash }),
    }),
  createPaperOrder: (payload: {
    symbol: string;
    side: "buy" | "sell";
    order_type: "market" | "limit";
    qty: number;
    limit_price?: number;
    stop_loss?: number;
    take_profit?: number;
    reference_price?: number;
  }) =>
    request<PaperAccountSnapshot>("/api/paper/orders", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  cancelPaperOrder: (orderId: string) =>
    request<PaperAccountSnapshot>(`/api/paper/orders/${encodeURIComponent(orderId)}`, {
      method: "DELETE",
    }),
  closePaperPosition: (symbol: string, reference_price?: number) =>
    request<PaperAccountSnapshot>(`/api/paper/positions/${encodeURIComponent(symbol)}/close`, {
      method: "POST",
      body: JSON.stringify({ reference_price }),
    }),
  updatePaperPosition: (
    symbol: string,
    payload: {
      stop_loss?: number | null;
      take_profit?: number | null;
      clear_stop_loss?: boolean;
      clear_take_profit?: boolean;
    }
  ) =>
    request<PaperAccountSnapshot>(`/api/paper/positions/${encodeURIComponent(symbol)}`, {
      method: "PATCH",
      body: JSON.stringify({
        stop_loss: payload.stop_loss ?? undefined,
        take_profit: payload.take_profit ?? undefined,
        clear_stop_loss: payload.clear_stop_loss ?? false,
        clear_take_profit: payload.clear_take_profit ?? false,
      }),
    }),
  evaluatePaperPrice: (symbol: string, price: number) =>
    request<PaperAccountSnapshot>("/api/paper/evaluate", {
      method: "POST",
      body: JSON.stringify({ symbol, price }),
    }),

  listNotes: (symbol?: string, q?: string) => {
    const params = new URLSearchParams();
    if (symbol) params.set("symbol", symbol);
    if (q) params.set("q", q);
    const qs = params.toString();
    return request<SymbolNote[]>(`/api/notes${qs ? `?${qs}` : ""}`);
  },
  createNote: (symbol: string, title: string, content: string) =>
    request<SymbolNote>("/api/notes", {
      method: "POST",
      body: JSON.stringify({ symbol, title, content }),
    }),
  updateNote: (id: string, payload: { title?: string; content?: string }) =>
    request<SymbolNote>(`/api/notes/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  deleteNote: (id: string) =>
    request<{ deleted: string }>(`/api/notes/${encodeURIComponent(id)}`, { method: "DELETE" }),

  getMarketScreener: (params: {
    pool?: "sp_core" | "watchlist" | "all";
    sort?: string;
    order?: "asc" | "desc";
    q?: string;
    sector?: string;
    rsi_filter?: "all" | "overbought" | "oversold";
  }) => {
    const sp = new URLSearchParams();
    if (params.pool) sp.set("pool", params.pool);
    if (params.sort) sp.set("sort", params.sort);
    if (params.order) sp.set("order", params.order);
    if (params.q) sp.set("q", params.q);
    if (params.sector) sp.set("sector", params.sector);
    if (params.rsi_filter) sp.set("rsi_filter", params.rsi_filter);
    return request<ScreenerResponse>(`/api/market/screener?${sp.toString()}`);
  },
  getMarketCalendar: (scope: "watchlist" | "core" = "watchlist") =>
    request<CalendarResponse>(`/api/market/calendar?scope=${encodeURIComponent(scope)}`),
  getMarketNews: (scope: "watchlist" | "symbol" = "watchlist", symbol = "AAPL") =>
    request<AggregatedNewsResponse>(
      `/api/market/news?scope=${encodeURIComponent(scope)}&symbol=${encodeURIComponent(symbol)}`
    ),
  getMarketHeatmap: (preset = "sp_core", groupId = "all") =>
    request<HeatmapResponse>(
      `/api/market/heatmap?preset=${encodeURIComponent(preset)}&group_id=${encodeURIComponent(groupId)}`
    ),
  listHeatmapPresets: () => request<HeatmapPreset[]>("/api/heatmaps"),
  createHeatmapPreset: (name: string, symbols: string[]) =>
    request<HeatmapPreset>("/api/heatmaps", {
      method: "POST",
      body: JSON.stringify({ name, symbols }),
    }),
  updateHeatmapPreset: (id: string, payload: { name?: string; symbols?: string[] }) =>
    request<HeatmapPreset>(`/api/heatmaps/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  deleteHeatmapPreset: (id: string) =>
    request<{ deleted: string }>(`/api/heatmaps/${encodeURIComponent(id)}`, { method: "DELETE" }),
};

export function createQuoteSocket(
  onMessage: (msg: {
    type: string;
    data?: Quote;
    symbol?: string;
    interval?: string;
    bar?: unknown;
    mode?: "live" | "polling" | "reconnecting";
    provider?: string;
    connected?: boolean;
  }) => void,
  onConnectionChange?: (connected: boolean) => void
) {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  const wsUrl = `${protocol}//${window.location.host}/ws/quotes`;
  let ws: WebSocket | null = null;
  let closedByUser = false;
  let lastSub: {
    symbols: string[];
    active_symbol: string;
    interval: string;
    active_panes?: Array<{ symbol: string; interval: string }>;
  } | null = null;
  let timer: number | undefined;

  const connect = () => {
    if (closedByUser) return;
    ws = new WebSocket(wsUrl);
    ws.onopen = () => {
      onConnectionChange?.(true);
      if (lastSub) {
        ws?.send(JSON.stringify({ action: "subscribe", ...lastSub }));
      }
    };
    ws.onmessage = (ev) => {
      try {
        onMessage(JSON.parse(ev.data));
      } catch {
        // ignore invalid message
      }
    };
    ws.onclose = () => {
      onConnectionChange?.(false);
      if (!closedByUser) {
        timer = window.setTimeout(connect, 3000);
      }
    };
  };

  connect();

  return {
    subscribe(
      symbols: string[],
      activeSymbol: string,
      interval: string,
      activePanes?: Array<{ symbol: string; interval: string }>
    ) {
      lastSub = {
        symbols,
        active_symbol: activeSymbol,
        interval,
        ...(activePanes && activePanes.length > 0 ? { active_panes: activePanes } : {}),
      };
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ action: "subscribe", ...lastSub }));
      }
    },
    close() {
      closedByUser = true;
      if (timer) window.clearTimeout(timer);
      ws?.close();
    },
  };
}
