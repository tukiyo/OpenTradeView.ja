import { describe, expect, it } from "vitest";
import type { Quote, WatchlistItem } from "../../types/market";
import {
  getVisibleWatchlist,
  moveSymbolByStep,
  moveSymbolRelative,
  reorderSubsetInWatchlist,
  sortWatchlistByQuotes,
  stepWatchlistSymbol,
} from "../watchlistOrder";
import { formatTvChange, formatTvPercent, formatTvPrice, formatWatchlistTicker } from "../watchlistDisplay";

function makeQuote(symbol: string, change: number | null, change_percent: number | null): Quote {
  return {
    symbol,
    name: symbol,
    price: 100,
    prev_close: 100,
    change,
    change_percent,
    market_type: "us_equity",
    session: "regular",
    session_label: "盘中",
    currency: "USD",
    updated_at: 1700000000,
  };
}

function makeItem(symbol: string, group_id: string, sort_order: number): WatchlistItem {
  return {
    symbol,
    name: symbol,
    category: group_id,
    sort_order,
    added_at: 1700000000 + sort_order,
    group_id,
    flag_color: null,
  };
}

describe("watchlistOrder", () => {
  const sample: WatchlistItem[] = [
    makeItem("QQQ", "g1", 0),
    makeItem("NVDA", "g2", 1),
    makeItem("SPY", "g1", 2),
    makeItem("TSLA", "g2", 3),
    makeItem("SOXL", "g1", 4),
  ];

  it("仅在当前分组子集内拖拽重排，其他分组相对位置完全保持不变", () => {
    const g1Visible = ["QQQ", "SPY", "SOXL"];

    // 向上拖：把 SOXL 拖到 QQQ 前面（before）
    const movedUp = moveSymbolRelative(sample, g1Visible, "SOXL", "QQQ", "before");
    expect(movedUp.map((w) => w.symbol)).toEqual(["SOXL", "NVDA", "QQQ", "TSLA", "SPY"]);
    expect(movedUp.map((w) => w.sort_order)).toEqual([0, 1, 2, 3, 4]);

    // 向下拖：把 QQQ 拖到 SOXL 后面（after）
    const movedDown = moveSymbolRelative(sample, g1Visible, "QQQ", "SOXL", "after");
    expect(movedDown.map((w) => w.symbol)).toEqual(["SPY", "NVDA", "SOXL", "TSLA", "QQQ"]);

    // 拖到自身位置不变时直接返回原数组引用
    expect(moveSymbolRelative(sample, g1Visible, "QQQ", "QQQ", "before")).toBe(sample);
    expect(moveSymbolRelative(sample, g1Visible, "QQQ", "SPY", "before")).toBe(sample);
  });

  it("支持置顶、上移与下移快捷步进排序并守住首尾边界", () => {
    const g1Visible = ["QQQ", "SPY", "SOXL"];

    const upRes = moveSymbolByStep(sample, g1Visible, "SOXL", "up");
    expect(upRes.filter((w) => w.group_id === "g1").map((w) => w.symbol)).toEqual(["QQQ", "SOXL", "SPY"]);

    const downRes = moveSymbolByStep(sample, g1Visible, "QQQ", "down");
    expect(downRes.filter((w) => w.group_id === "g1").map((w) => w.symbol)).toEqual(["SPY", "QQQ", "SOXL"]);

    const topRes = moveSymbolByStep(sample, g1Visible, "SOXL", "top");
    expect(topRes.filter((w) => w.group_id === "g1").map((w) => w.symbol)).toEqual(["SOXL", "QQQ", "SPY"]);
    expect(topRes.filter((w) => w.group_id === "g2").map((w) => w.symbol)).toEqual(["NVDA", "TSLA"]);

    // 首项置顶/上移与末项下移均不越界
    expect(moveSymbolByStep(sample, g1Visible, "QQQ", "up")).toBe(sample);
    expect(moveSymbolByStep(sample, g1Visible, "QQQ", "top")).toBe(sample);
    expect(moveSymbolByStep(sample, g1Visible, "SOXL", "down")).toBe(sample);
  });

  it("子集参数异常时安全返回原数组", () => {
    expect(reorderSubsetInWatchlist(sample, ["QQQ"], ["QQQ", "SPY"])).toBe(sample);
    expect(reorderSubsetInWatchlist(sample, [], [])).toBe(sample);
  });

  it("支持按涨跌幅和涨跌额升降序排序，无报价标的始终排在最后且不改原数组", () => {
    const quotes: Record<string, Quote> = {
      QQQ: makeQuote("QQQ", 8.1, 1.21),
      NVDA: makeQuote("NVDA", -2.5, -1.5),
      SPY: makeQuote("SPY", 0.5, 0.08),
      SOXL: makeQuote("SOXL", 6.26, 14.87),
      // TSLA 故意缺少报价
    };

    expect(sortWatchlistByQuotes(sample, quotes, "manual")).toBe(sample);

    const byPctDesc = sortWatchlistByQuotes(sample, quotes, "change_percent_desc");
    expect(byPctDesc.map((w) => w.symbol)).toEqual(["SOXL", "QQQ", "SPY", "NVDA", "TSLA"]);

    const byPctAsc = sortWatchlistByQuotes(sample, quotes, "change_percent_asc");
    expect(byPctAsc.map((w) => w.symbol)).toEqual(["NVDA", "SPY", "QQQ", "SOXL", "TSLA"]);

    const byChgDesc = sortWatchlistByQuotes(sample, quotes, "change_desc");
    expect(byChgDesc.map((w) => w.symbol)).toEqual(["QQQ", "SOXL", "SPY", "NVDA", "TSLA"]);

    const byChgAsc = sortWatchlistByQuotes(sample, quotes, "change_asc");
    expect(byChgAsc.map((w) => w.symbol)).toEqual(["NVDA", "SPY", "SOXL", "QQQ", "TSLA"]);

    // 确认未改动原数组顺序
    expect(sample.map((w) => w.symbol)).toEqual(["QQQ", "NVDA", "SPY", "TSLA", "SOXL"]);
  });

  it("上下キーでの銘柄切替（stepWatchlistSymbol）と表示リスト整形（getVisibleWatchlist）", () => {
    const syms = ["SI=F", "GC=F", "USDJPY=X"];
    expect(stepWatchlistSymbol(syms, "SI=F", "down")).toBe("GC=F");
    expect(stepWatchlistSymbol(syms, "USDJPY=X", "down")).toBe("SI=F");
    expect(stepWatchlistSymbol(syms, "SI=F", "up")).toBe("USDJPY=X");
    expect(stepWatchlistSymbol(syms, "GC=F", "up")).toBe("SI=F");
    expect(stepWatchlistSymbol(syms, "AAPL", "down")).toBe("SI=F");
    expect(stepWatchlistSymbol(syms, "AAPL", "up")).toBe("USDJPY=X");
    expect(stepWatchlistSymbol([], "GC=F", "down")).toBeNull();

    const g1 = getVisibleWatchlist(sample, "g1", "all", {}, "manual");
    expect(g1.map((w) => w.symbol)).toEqual(["QQQ", "SPY", "SOXL"]);
  });

  it("TradingView 風ティッカー変換と価格・変動・変動率フォーマット", () => {
    expect(formatWatchlistTicker("GC=F")).toBe("XAUUSD");
    expect(formatWatchlistTicker("SI=F")).toBe("XAGUSD");
    expect(formatWatchlistTicker("USDJPY=X")).toBe("USDJPY");
    expect(formatWatchlistTicker("BTC-USD")).toBe("BTCUSD");
    expect(formatWatchlistTicker("^N225")).toBe("JP225");
    expect(formatTvPrice(160.8834, "USDJPY=X")).toBe("160.883");
    expect(formatTvPrice(1.08456, "EURUSD=X")).toBe("1.0846");
    expect(formatTvPrice(3766.68, "GC=F")).toBe("3,766.68");
    expect(formatTvChange(-28.21, "GC=F")).toBe("−28.21");
    expect(formatTvPercent(-0.742)).toBe("−0.74%");
  });
});
