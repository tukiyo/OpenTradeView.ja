import type { Bar } from "../types/market";

export interface ReplayPosition {
  side: "long" | "short";
  qty: number;
  entryPrice: number;
  entryTime: number;
  stopLoss?: number;
  takeProfit?: number;
}

export interface ReplayTrade {
  id: string;
  side: "long" | "short";
  qty: number;
  entryPrice: number;
  entryTime: number;
  exitPrice: number;
  exitTime: number;
  pnl: number;
  pnlPct: number;
  reason: "manual" | "tp" | "sl";
}

export interface ReplayAccountState {
  initialBalance: number;
  balance: number;
  position: ReplayPosition | null;
  trades: ReplayTrade[];
  equityCurve: Array<{ time: number; equity: number }>;
}

/**
 * 严格切片到指定下标（包含），确保回放模式下绝不泄露未来 K 线。
 */
export function sliceReplayBars(allBars: Bar[], cutoffIndex: number): Bar[] {
  if (allBars.length === 0 || cutoffIndex < 0) return [];
  const safeEnd = Math.min(allBars.length - 1, Math.floor(cutoffIndex));
  return allBars.slice(0, safeEnd + 1);
}

export function createInitialReplayAccount(initialBalance = 100000): ReplayAccountState {
  return {
    initialBalance,
    balance: initialBalance,
    position: null,
    trades: [],
    equityCurve: [],
  };
}

function calcUnrealizedPnl(pos: ReplayPosition | null, price: number): number {
  if (!pos) return 0;
  return pos.side === "long" ? (price - pos.entryPrice) * pos.qty : (pos.entryPrice - price) * pos.qty;
}

export function closeReplayPosition(
  account: ReplayAccountState,
  bar: Bar,
  overrideExitPrice?: number,
  reason: "manual" | "tp" | "sl" = "manual"
): ReplayAccountState {
  const pos = account.position;
  if (!pos) return account;

  const exitPrice = overrideExitPrice ?? bar.close;
  const pnl = calcUnrealizedPnl(pos, exitPrice);
  const notional = pos.entryPrice * pos.qty;
  const pnlPct = notional > 0 ? (pnl / notional) * 100 : 0;
  const nextBalance = account.balance + pnl;

  const trade: ReplayTrade = {
    id: `rt-${bar.ts}-${account.trades.length + 1}`,
    side: pos.side,
    qty: pos.qty,
    entryPrice: pos.entryPrice,
    entryTime: pos.entryTime,
    exitPrice,
    exitTime: bar.ts,
    pnl,
    pnlPct,
    reason,
  };

  return {
    ...account,
    balance: nextBalance,
    position: null,
    trades: [...account.trades, trade],
    equityCurve: [...account.equityCurve, { time: bar.ts, equity: nextBalance }],
  };
}

export function openReplayPosition(
  account: ReplayAccountState,
  side: "long" | "short",
  qty: number,
  bar: Bar,
  slPct?: number,
  tpPct?: number
): ReplayAccountState {
  if (qty <= 0) return account;
  let working = account;
  if (working.position) {
    working = closeReplayPosition(working, bar, bar.close, "manual");
  }

  const entry = bar.close;
  const stopLoss =
    slPct && slPct > 0 ? (side === "long" ? entry * (1 - slPct / 100) : entry * (1 + slPct / 100)) : undefined;
  const takeProfit =
    tpPct && tpPct > 0 ? (side === "long" ? entry * (1 + tpPct / 100) : entry * (1 - tpPct / 100)) : undefined;

  return {
    ...working,
    position: {
      side,
      qty,
      entryPrice: entry,
      entryTime: bar.ts,
      stopLoss,
      takeProfit,
    },
    equityCurve:
      working.equityCurve.length === 0
        ? [{ time: bar.ts, equity: working.balance }]
        : working.equityCurve,
  };
}

/**
 * 在回放步进到新 K 线时检查是否触及止损或止盈（保守原则：同根 K 线同时触及则优先按止损成交）。
 */
export function evaluateBarStopTake(account: ReplayAccountState, bar: Bar): ReplayAccountState {
  const pos = account.position;
  if (!pos) {
    return {
      ...account,
      equityCurve: [...account.equityCurve, { time: bar.ts, equity: account.balance }],
    };
  }

  if (pos.side === "long") {
    if (pos.stopLoss !== undefined && bar.low <= pos.stopLoss) {
      return closeReplayPosition(account, bar, pos.stopLoss, "sl");
    }
    if (pos.takeProfit !== undefined && bar.high >= pos.takeProfit) {
      return closeReplayPosition(account, bar, pos.takeProfit, "tp");
    }
  } else {
    if (pos.stopLoss !== undefined && bar.high >= pos.stopLoss) {
      return closeReplayPosition(account, bar, pos.stopLoss, "sl");
    }
    if (pos.takeProfit !== undefined && bar.low <= pos.takeProfit) {
      return closeReplayPosition(account, bar, pos.takeProfit, "tp");
    }
  }

  const eq = account.balance + calcUnrealizedPnl(pos, bar.close);
  return {
    ...account,
    equityCurve: [...account.equityCurve, { time: bar.ts, equity: eq }],
  };
}

export interface ReplayStats {
  unrealizedPnl: number;
  realizedPnl: number;
  totalEquity: number;
  totalReturnPct: number;
  totalTrades: number;
  winRate: number;
  profitFactor: number;
  maxDrawdownPct: number;
}

export function computeReplayStats(account: ReplayAccountState, currentPrice: number): ReplayStats {
  const unrealizedPnl = calcUnrealizedPnl(account.position, currentPrice);
  const realizedPnl = account.balance - account.initialBalance;
  const totalEquity = account.balance + unrealizedPnl;
  const totalReturnPct =
    account.initialBalance > 0 ? ((totalEquity - account.initialBalance) / account.initialBalance) * 100 : 0;

  const totalTrades = account.trades.length;
  const wins = account.trades.filter((t) => t.pnl > 0);
  const losses = account.trades.filter((t) => t.pnl < 0);
  const winRate = totalTrades > 0 ? (wins.length / totalTrades) * 100 : 0;

  const grossProfit = wins.reduce((s, t) => s + t.pnl, 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + t.pnl, 0));
  const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? Infinity : 0;

  let peak = account.initialBalance;
  let maxDd = 0;
  for (const pt of account.equityCurve) {
    if (pt.equity > peak) peak = pt.equity;
    if (peak > 0) {
      const dd = ((peak - pt.equity) / peak) * 100;
      if (dd > maxDd) maxDd = dd;
    }
  }

  return {
    unrealizedPnl,
    realizedPnl,
    totalEquity,
    totalReturnPct,
    totalTrades,
    winRate,
    profitFactor,
    maxDrawdownPct: maxDd,
  };
}
