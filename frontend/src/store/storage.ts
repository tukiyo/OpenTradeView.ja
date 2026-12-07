import type { ChartAppearanceSettings, DrawingTool, Interval } from "../types/market";

export const KEYS = {
  favoriteTools: "openview_favorite_tools",
  favoriteIntervals: "openview_favorite_intervals_v2",
  chartSettings: "openview_chart_settings",
  rightDrawerOpen: "openview_right_drawer_open",
  rightDrawerWidth: "openview_right_drawer_width",
  drawingsBySymbol: "openview_drawings_by_symbol_v1",
} as const;

/** MT5 風のデフォルトローソク足配色（陽線：オリーブグリーン、陰線：クリムゾンマゼンタ） */
export const DEFAULT_CANDLE_UP_COLOR = "#7ea62e";
export const DEFAULT_CANDLE_DOWN_COLOR = "#d4266f";

export const DEFAULT_CHART_SETTINGS: ChartAppearanceSettings = {
  priceScaleMode: "normal",
  invertScale: false,
  showBarCountdown: true,
  showQuickOrderBar: true,
  gridMode: "both",
  crosshairStyle: "dashed",
  customUpColor: undefined,
  customDownColor: undefined,
};

export const DEFAULT_FAVORITE_TOOLS: DrawingTool[] = [
  "trend_line", "horizontal_line", "fib_retracement", "rectangle", "brush",
];
export const DEFAULT_FAVORITE_INTERVALS: Interval[] = [
  "1m", "5m", "15m", "30m", "1h", "4h", "1d", "1wk", "1mo",
];

export function lsGetJson<T>(key: string, fallback: T, validate?: (v: unknown) => boolean): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (validate && !validate(parsed)) return fallback;
    return parsed as T;
  } catch {
    return fallback;
  }
}

export function lsGetRaw(key: string, fallback: string): string {
  try {
    return window.localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

export function lsSet(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, typeof value === "string" ? value : JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

export function lsRemove(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignore
  }
}
