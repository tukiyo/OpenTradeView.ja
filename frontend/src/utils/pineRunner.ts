import { PineTS } from "pinets";
import type {
  BacktestEquityPoint,
  BacktestMetrics,
  BacktestTrade,
  Bar,
  ScriptPlotSeries,
  ScriptTradeMarker,
} from "../types/market";

export interface PineExecutionResult {
  title: string;
  plots: ScriptPlotSeries[];
  markers: ScriptTradeMarker[];
  trades: BacktestTrade[];
  equityCurve: BacktestEquityPoint[];
  metrics: BacktestMetrics | null;
  warnings: string[];
}

const DEFAULT_PLOT_COLORS = ["#f59e0b", "#38bdf8", "#a855f7", "#26a69a", "#ec4899", "#ef5350"];

function toSec(msOrSec: number): number {
  return msOrSec > 1e12 ? Math.floor(msOrSec / 1000) : Math.floor(msOrSec);
}

/**
 * 将本地 Bar 数组转换为 PineTS 要求的 Kline 格式，并在浏览器内执行 Pine v5/v6 脚本。
 */
export async function runPineScript(
  code: string,
  bars: Bar[],
  symbol = "AAPL",
  interval = "1d"
): Promise<PineExecutionResult> {
  if (bars.length === 0) {
    throw new Error("当前图表没有可用的 K 线数据，请等待行情加载完成");
  }

  const klines = bars.map((b, idx) => {
    const nextTs = idx + 1 < bars.length ? bars[idx + 1].ts * 1000 - 1 : b.ts * 1000 + 60000;
    return {
      openTime: b.ts * 1000,
      closeTime: nextTs,
      open: b.open,
      high: b.high,
      low: b.low,
      close: b.close,
      volume: b.volume,
      quoteAssetVolume: b.close * b.volume,
      numberOfTrades: 1,
      takerBuyBaseAssetVolume: b.volume * 0.5,
      takerBuyQuoteAssetVolume: b.close * b.volume * 0.5,
      ignore: 0,
    };
  });

  const engine = new PineTS(klines, symbol, interval);
  const ctx = await engine.run(code);

  const isOverlay =
    Boolean(ctx.strategy?.config?.overlay) ||
    Boolean(ctx.indicator?.overlay) ||
    /overlay\s*=\s*true/i.test(code);
  const title =
    String(ctx.strategy?.config?.title || ctx.indicator?.title || "Pine 自定义脚本").trim();

  const plots: ScriptPlotSeries[] = [];
  const rawPlots = (ctx.plots ?? {}) as Record<string, { data?: Array<{ time: number; value: unknown }>; options?: { color?: string; overlay?: boolean } }>;

  let colorIdx = 0;
  for (const [key, seriesObj] of Object.entries(rawPlots)) {
    if (key.startsWith("__") && key.endsWith("__")) continue;
    const rawData = seriesObj?.data;
    if (!Array.isArray(rawData)) continue;

    const points: Array<{ time: number; value: number }> = [];
    for (const pt of rawData) {
      if (typeof pt.value === "number" && Number.isFinite(pt.value)) {
        points.push({ time: toSec(pt.time), value: pt.value });
      }
    }
    if (points.length === 0) continue;

    const plotColor = seriesObj.options?.color || DEFAULT_PLOT_COLORS[colorIdx % DEFAULT_PLOT_COLORS.length];
    colorIdx++;
    plots.push({
      title: key,
      color: plotColor,
      pane: isOverlay || seriesObj.options?.overlay ? "main" : "sub",
      data: points,
    });
  }

  const trades: BacktestTrade[] = [];
  const markers: ScriptTradeMarker[] = [];
  const equityCurve: BacktestEquityPoint[] = [];
  let metrics: BacktestMetrics | null = null;

  if (ctx.strategy) {
    const st = ctx.strategy;
    const allRawTrades = [...(st.closedtrades ?? []), ...(st.opentrades ?? [])];
    for (const tr of allRawTrades) {
      const side: "long" | "short" = tr.size >= 0 ? "long" : "short";
      const entrySec = toSec(tr.entry_time);
      const exitSec = tr.exit_time ? toSec(tr.exit_time) : bars[bars.length - 1].ts;
      const entryPrice = tr.entry_price;
      const exitPrice = tr.exit_price ?? bars[bars.length - 1].close;
      const pnl = typeof tr.profit === "number" ? tr.profit : (exitPrice - entryPrice) * tr.size;
      const notional = Math.abs(entryPrice * tr.size);
      const returnPct = notional > 0 ? (pnl / notional) * 100 : 0;

      trades.push({
        side,
        size: Math.abs(tr.size),
        entry_time: entrySec,
        exit_time: exitSec,
        entry_price: entryPrice,
        exit_price: exitPrice,
        pnl: Number(pnl.toFixed(2)),
        return_pct: Number(returnPct.toFixed(2)),
      });

      markers.push({
        time: entrySec,
        position: side === "long" ? "belowBar" : "aboveBar",
        shape: side === "long" ? "arrowUp" : "arrowDown",
        color: side === "long" ? "#26a69a" : "#ef5350",
        text: side === "long" ? "Pine 买" : "Pine 空",
      });

      if (tr.status === "closed" && tr.exit_time) {
        markers.push({
          time: exitSec,
          position: side === "long" ? "aboveBar" : "belowBar",
          shape: side === "long" ? "arrowDown" : "arrowUp",
          color: pnl >= 0 ? "#26a69a" : "#f59e0b",
          text: "Pine 平",
        });
      }
    }

    // 根据已关闭交易构建权益曲线
    const initCap = st.initial_capital || 100000;
    const closedByExit = [...(st.closedtrades ?? [])].sort((a, b) => (a.exit_time ?? 0) - (b.exit_time ?? 0));
    let runningRealized = initCap;
    let tradeCursor = 0;
    for (const b of bars) {
      while (tradeCursor < closedByExit.length && toSec(closedByExit[tradeCursor].exit_time ?? 0) <= b.ts) {
        runningRealized += closedByExit[tradeCursor].profit ?? 0;
        tradeCursor++;
      }
      equityCurve.push({ time: b.ts, equity: Number(runningRealized.toFixed(2)) });
    }

    const totalTrades = (st.closedtrades ?? []).length;
    const winRate = totalTrades > 0 ? ((st.wintrades ?? 0) / totalTrades) * 100 : 0;
    const grossLoss = Math.abs(st.grossloss ?? 0);
    const grossProfit = st.grossprofit ?? 0;
    const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? 99 : 0;
    const totalRetPct = initCap > 0 ? (((st.equity ?? initCap) - initCap) / initCap) * 100 : 0;

    metrics = {
      total_return_pct: Number(totalRetPct.toFixed(2)),
      annual_return_pct: Number((st.cagr ?? 0).toFixed(2)),
      win_rate_pct: Number(winRate.toFixed(2)),
      profit_factor: Number(profitFactor.toFixed(2)),
      max_drawdown_pct: Number(Math.abs(st.max_drawdown_percent_value ?? 0).toFixed(2)),
      sharpe_ratio: Number((st.sharpe_ratio ?? 0).toFixed(2)),
      total_trades: totalTrades,
      final_equity: Number((st.equity ?? initCap).toFixed(2)),
    };
  }

  markers.sort((a, b) => a.time - b.time);

  return {
    title,
    plots,
    markers,
    trades,
    equityCurve,
    metrics,
    warnings: (ctx.warnings ?? []).map((w) => w.message),
  };
}
