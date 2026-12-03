import type {
  BacktestEquityPoint,
  BacktestMetrics,
  BacktestTrade,
  Bar,
  PineLabelDrawing,
  PineShapePoint,
  ScriptTradeMarker,
} from "../types/market";

export interface SignalBacktestParams {
  bars: Bar[];
  shapes: PineShapePoint[];
  labels: PineLabelDrawing[];
  code?: string;
  initialCash: number;
  commissionRate: number;
  slippageBps: number;
}

export interface SignalBacktestResult {
  trades: BacktestTrade[];
  equityCurve: BacktestEquityPoint[];
  metrics: BacktestMetrics;
  markers: ScriptTradeMarker[];
  signalCount: number;
}

type SignalKind = "long_entry" | "short_entry" | "exit_long" | "exit_short" | "exit_any";

interface BarSignals {
  longEntry: boolean;
  shortEntry: boolean;
  exitLong: boolean;
  exitShort: boolean;
  exitAny: boolean;
}

function classifySignalText(rawText: string, rawTitle = ""): SignalKind | null {
  const firstLine = String(rawText || "").split("\n")[0].trim();
  const candidates = [firstLine, String(rawTitle || "").trim()].filter(Boolean);

  for (const s of candidates) {
    if (/exit\s*(l|long)|close\s*long|平多/i.test(s)) return "exit_long";
    if (/exit\s*(s|short)|close\s*short|平空/i.test(s)) return "exit_short";
    if (/^(exit|close|平仓|平)$/i.test(s)) return "exit_any";
  }

  for (const s of candidates) {
    if (/(exit|close|平)/i.test(s)) continue;
    if (/^(buy\+?|long\+?)\b|long\s*entry|strong\s*long|买入|做多/i.test(s)) return "long_entry";
    if (/^(sell\+?|short\+?)\b|short\s*entry|strong\s*short|卖出|做空/i.test(s)) return "short_entry";
  }

  return null;
}

function toSec(val: number): number {
  return val > 1e12 ? Math.floor(val / 1000) : Math.floor(val);
}

function resolveLabelTimestamp(lb: PineLabelDrawing, bars: Bar[], tsSet: Set<number>): number | null {
  const xloc = String(lb.xloc || "").toLowerCase();
  if (xloc === "bt" || xloc === "bar_time" || Math.abs(lb.x) > 1e8) {
    const sec = toSec(lb.x);
    return tsSet.has(sec) ? sec : null;
  }
  const idx = Math.round(lb.x);
  if (idx >= 0 && idx < bars.length) {
    return bars[idx].ts;
  }
  return null;
}

function hasSignalDefinitionInCode(code?: string): boolean {
  if (!code) return false;
  return /plotshape\s*\(/i.test(code) || /alertcondition\s*\(/i.test(code) || /\b(BUY|SELL)\b/.test(code);
}

/**
 * 将 Pine indicator(...) 输出的买卖/离场图形与标签信号模拟撮合为完整回测绩效、净值曲线与成交明细。
 */
export function simulateIndicatorSignalBacktest(
  params: SignalBacktestParams
): SignalBacktestResult | null {
  const { bars, shapes, labels, code, initialCash, commissionRate, slippageBps } = params;
  if (bars.length === 0) return null;

  const tsSet = new Set(bars.map((b) => b.ts));
  const signalMap = new Map<number, BarSignals>();
  const ensureSlot = (ts: number): BarSignals => {
    let slot = signalMap.get(ts);
    if (!slot) {
      slot = { longEntry: false, shortEntry: false, exitLong: false, exitShort: false, exitAny: false };
      signalMap.set(ts, slot);
    }
    return slot;
  };

  let signalCount = 0;

  for (const sh of shapes) {
    const ts = toSec(sh.time);
    if (!tsSet.has(ts)) continue;
    const kind = classifySignalText(sh.text, sh.title);
    if (!kind) continue;
    const slot = ensureSlot(ts);
    if (kind === "long_entry") slot.longEntry = true;
    else if (kind === "short_entry") slot.shortEntry = true;
    else if (kind === "exit_long") slot.exitLong = true;
    else if (kind === "exit_short") slot.exitShort = true;
    else if (kind === "exit_any") slot.exitAny = true;
    signalCount++;
  }

  for (const lb of labels) {
    const ts = resolveLabelTimestamp(lb, bars, tsSet);
    if (ts === null) continue;
    const existing = signalMap.get(ts);
    if (existing && (existing.longEntry || existing.shortEntry || existing.exitLong || existing.exitShort || existing.exitAny)) {
      continue;
    }
    const kind = classifySignalText(lb.text);
    if (!kind) continue;
    const slot = ensureSlot(ts);
    if (kind === "long_entry") slot.longEntry = true;
    else if (kind === "short_entry") slot.shortEntry = true;
    else if (kind === "exit_long") slot.exitLong = true;
    else if (kind === "exit_short") slot.exitShort = true;
    else if (kind === "exit_any") slot.exitAny = true;
    signalCount++;
  }

  if (signalCount === 0 && !hasSignalDefinitionInCode(code)) {
    return null;
  }

  const cash0 = Math.max(100, initialCash || 100000);
  const comm = Math.max(0, commissionRate || 0);
  const slip = Math.max(0, (slippageBps || 0) / 10000);

  let equity = cash0;
  let posSide: "long" | "short" | null = null;
  let posQty = 0;
  let posEntryPrice = 0;
  let posEntryTime = 0;
  let posEntryFee = 0;

  const trades: BacktestTrade[] = [];
  const markers: ScriptTradeMarker[] = [];
  const equityCurve: BacktestEquityPoint[] = [];

  let peakEquity = cash0;
  let maxDrawdownPct = 0;

  const closePosition = (exitPriceRaw: number, exitTime: number) => {
    if (!posSide || posQty <= 0) return;
    const exitPrice = posSide === "long" ? exitPriceRaw * (1 - slip) : exitPriceRaw * (1 + slip);
    const grossPnl =
      posSide === "long"
        ? (exitPrice - posEntryPrice) * posQty
        : (posEntryPrice - exitPrice) * posQty;
    const exitFee = exitPrice * posQty * comm;
    const netPnl = grossPnl - posEntryFee - exitFee;
    const notional = Math.max(1e-8, posEntryPrice * posQty);
    const returnPct = (netPnl / notional) * 100;

    // posEntryFee 已在开仓或总净值口径统一扣除，这里把本笔净盈亏累加到实现净值
    equity += grossPnl - exitFee;

    trades.push({
      side: posSide,
      size: Number(posQty.toFixed(4)),
      entry_time: posEntryTime,
      exit_time: exitTime,
      entry_price: Number(posEntryPrice.toFixed(4)),
      exit_price: Number(exitPrice.toFixed(4)),
      pnl: Number(netPnl.toFixed(2)),
      return_pct: Number(returnPct.toFixed(2)),
    });

    markers.push({
      time: exitTime,
      position: posSide === "long" ? "aboveBar" : "belowBar",
      shape: posSide === "long" ? "arrowDown" : "arrowUp",
      color: netPnl >= 0 ? "#26a69a" : "#f59e0b",
      text: "平",
    });

    posSide = null;
    posQty = 0;
    posEntryPrice = 0;
    posEntryTime = 0;
    posEntryFee = 0;
  };

  const openPosition = (side: "long" | "short", entryPriceRaw: number, entryTime: number) => {
    const entryPrice = side === "long" ? entryPriceRaw * (1 + slip) : entryPriceRaw * (1 - slip);
    if (!(entryPrice > 0) || !(equity > 0)) return;
    const alloc = equity * 0.95;
    const qty = alloc / entryPrice;
    const entryFee = alloc * comm;

    equity -= entryFee;
    posSide = side;
    posQty = qty;
    posEntryPrice = entryPrice;
    posEntryTime = entryTime;
    posEntryFee = entryFee;

    markers.push({
      time: entryTime,
      position: side === "long" ? "belowBar" : "aboveBar",
      shape: side === "long" ? "arrowUp" : "arrowDown",
      color: side === "long" ? "#26a69a" : "#ef5350",
      text: side === "long" ? "买" : "空",
    });
  };

  for (const b of bars) {
    const sig = signalMap.get(b.ts);
    if (sig) {
      if (posSide === "long" && (sig.exitLong || sig.exitAny || sig.shortEntry)) {
        closePosition(b.close, b.ts);
      } else if (posSide === "short" && (sig.exitShort || sig.exitAny || sig.longEntry)) {
        closePosition(b.close, b.ts);
      }

      if (!posSide) {
        if (sig.longEntry && !sig.shortEntry) {
          openPosition("long", b.close, b.ts);
        } else if (sig.shortEntry && !sig.longEntry) {
          openPosition("short", b.close, b.ts);
        }
      }
    }

    const unrealized =
      posSide === "long"
        ? (b.close - posEntryPrice) * posQty
        : posSide === "short"
          ? (posEntryPrice - b.close) * posQty
          : 0;
    const curEquity = Math.max(0, equity + unrealized);
    if (curEquity > peakEquity) peakEquity = curEquity;
    const ddPct = peakEquity > 0 ? ((peakEquity - curEquity) / peakEquity) * 100 : 0;
    if (ddPct > maxDrawdownPct) maxDrawdownPct = ddPct;

    equityCurve.push({ time: b.ts, equity: Number(curEquity.toFixed(2)) });
  }

  // 若结束时仍有未平仓位，按最后一根 K 线收盘价结算，保持收益与成交列表口径一致
  if (posSide) {
    const lastBar = bars[bars.length - 1];
    closePosition(lastBar.close, lastBar.ts);
    if (equityCurve.length > 0) {
      equityCurve[equityCurve.length - 1] = {
        time: lastBar.ts,
        equity: Number(Math.max(0, equity).toFixed(2)),
      };
    }
  }

  const finalEquity = equityCurve.length > 0 ? equityCurve[equityCurve.length - 1].equity : cash0;
  const totalReturnPct = cash0 > 0 ? ((finalEquity - cash0) / cash0) * 100 : 0;

  const spanSec = bars[bars.length - 1].ts - bars[0].ts;
  const spanDays = spanSec / 86400;
  let annualReturnPct = totalReturnPct;
  if (spanDays >= 1 && finalEquity > 0 && cash0 > 0) {
    annualReturnPct = (Math.pow(finalEquity / cash0, 365 / spanDays) - 1) * 100;
  }

  const totalTrades = trades.length;
  const winTrades = trades.filter((t) => t.pnl > 0);
  const lossTrades = trades.filter((t) => t.pnl < 0);
  const winRatePct = totalTrades > 0 ? (winTrades.length / totalTrades) * 100 : 0;
  const grossProfit = winTrades.reduce((s, t) => s + t.pnl, 0);
  const grossLoss = Math.abs(lossTrades.reduce((s, t) => s + t.pnl, 0));
  const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? 99 : 0;

  const barReturns: number[] = [];
  for (let i = 1; i < equityCurve.length; i++) {
    const prev = equityCurve[i - 1].equity;
    if (prev > 0) {
      barReturns.push((equityCurve[i].equity - prev) / prev);
    }
  }
  let sharpeRatio = 0;
  if (barReturns.length >= 2) {
    const mean = barReturns.reduce((s, r) => s + r, 0) / barReturns.length;
    const variance =
      barReturns.reduce((s, r) => s + (r - mean) * (r - mean), 0) / (barReturns.length - 1);
    const std = Math.sqrt(variance);
    if (std > 1e-12) {
      const barsPerYear = spanDays > 0 ? (bars.length / spanDays) * 252 : 252;
      sharpeRatio = (mean / std) * Math.sqrt(Math.max(1, barsPerYear));
    }
  }

  markers.sort((a, b) => a.time - b.time);

  const metrics: BacktestMetrics = {
    total_return_pct: Number(totalReturnPct.toFixed(2)),
    annual_return_pct: Number(
      (Number.isFinite(annualReturnPct) ? Math.max(-100, Math.min(9999, annualReturnPct)) : 0).toFixed(2)
    ),
    win_rate_pct: Number(winRatePct.toFixed(2)),
    profit_factor: Number(profitFactor.toFixed(2)),
    max_drawdown_pct: Number(maxDrawdownPct.toFixed(2)),
    sharpe_ratio: Number((Number.isFinite(sharpeRatio) ? sharpeRatio : 0).toFixed(2)),
    total_trades: totalTrades,
    final_equity: Number(finalEquity.toFixed(2)),
  };

  return {
    trades,
    equityCurve,
    metrics,
    markers,
    signalCount,
  };
}
