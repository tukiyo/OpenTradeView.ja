/**
 * TradingView 風ウォッチリスト表示向けのティッカー整形・価格/変動フォーマットユーティリティ。
 */

const DISPLAY_TICKER_MAP: Record<string, string> = {
  "SI=F": "XAGUSD",
  "GC=F": "XAUUSD",
  "ES=F": "US500",
  "NQ=F": "US100",
  "YM=F": "US30",
  "^N225": "JP225",
  "CL=F": "USOIL",
  "NG=F": "NATGAS",
  "^GSPC": "SPX",
  "^NDX": "NDX",
  "^DJI": "DJI",
  "^TOPX": "TOPIX",
};

/**
 * Yahoo Finance / OKX 形式の内部シンボルを TradingView 風の簡潔なティッカー表記に変換する。
 * 例: GC=F -> XAUUSD, USDJPY=X -> USDJPY, BTC-USD -> BTCUSD
 */
export function formatWatchlistTicker(symbol: string): string {
  const clean = symbol.trim().toUpperCase();
  if (DISPLAY_TICKER_MAP[clean]) return DISPLAY_TICKER_MAP[clean];
  if (clean.endsWith("=X")) return clean.slice(0, -2);
  if (/^[A-Z0-9]+-(USD|USDT)$/.test(clean)) return clean.replace("-", "");
  return clean;
}

export function isForexSymbol(symbol: string): boolean {
  return symbol.trim().toUpperCase().endsWith("=X");
}

export function isJpyPair(symbol: string): boolean {
  const clean = symbol.trim().toUpperCase();
  return clean.endsWith("JPY=X");
}

export function isJpyEquityOrIndex(symbol?: string | null, currency?: string | null): boolean {
  return Boolean(
    symbol &&
      !symbol.endsWith("=X") &&
      (symbol.endsWith(".T") || symbol === "^N225" || symbol === "^TOPX" || currency === "JPY")
  );
}

/**
 * TradingView 風の現在値フォーマット（FX・JPYペア・指数・貴金属・暗号資産の小数桁を最適化）。
 */
export function formatTvPrice(price: number | null | undefined, symbol?: string | null, currency?: string | null): string {
  if (price === null || price === undefined || Number.isNaN(price)) return "--";
  const sym = (symbol || "").trim().toUpperCase();
  if (isForexSymbol(sym)) {
    if (isJpyPair(sym)) return price.toFixed(3);
    return price.toFixed(4);
  }
  if (isJpyEquityOrIndex(sym, currency)) {
    return Math.abs(price) >= 100
      ? price.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })
      : price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  if (Math.abs(price) >= 1000) {
    return price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  if (Math.abs(price) >= 10) return price.toFixed(2);
  if (Math.abs(price) >= 1) return price.toFixed(3);
  return price.toFixed(4);
}

/**
 * TradingView 風の変動額（前日比）フォーマット。
 */
export function formatTvChange(change: number | null | undefined, symbol?: string | null, currency?: string | null): string {
  if (change === null || change === undefined || Number.isNaN(change)) return "--";
  const sym = (symbol || "").trim().toUpperCase();
  const sign = change < 0 ? "−" : "";
  const abs = Math.abs(change);
  if (isForexSymbol(sym)) {
    return `${sign}${isJpyPair(sym) ? abs.toFixed(3) : abs.toFixed(4)}`;
  }
  if (isJpyEquityOrIndex(sym, currency)) {
    return `${sign}${abs >= 100 ? abs.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : abs.toFixed(1)}`;
  }
  if (abs >= 100) return `${sign}${abs.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;
  if (abs >= 1) return `${sign}${abs.toFixed(2)}`;
  if (abs >= 0.01) return `${sign}${abs.toFixed(3)}`;
  return `${sign}${abs.toFixed(4)}`;
}

/**
 * TradingView 風の変動率フォーマット（例: −0.74%, 0.10%）。
 */
export function formatTvPercent(pct: number | null | undefined): string {
  if (pct === null || pct === undefined || Number.isNaN(pct)) return "--";
  const sign = pct < 0 ? "−" : "";
  return `${sign}${Math.abs(pct).toFixed(2)}%`;
}
