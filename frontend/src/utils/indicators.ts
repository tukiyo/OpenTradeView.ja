import type { Bar } from "../types/market";

export interface PointValue {
  time: number;
  value: number;
}

export function calcSMA(bars: Bar[], period: number): PointValue[] {
  const result: PointValue[] = [];
  if (period <= 0) return result;
  let sum = 0;
  for (let i = 0; i < bars.length; i++) {
    sum += bars[i].close;
    if (i >= period) {
      sum -= bars[i - period].close;
    }
    if (i >= period - 1) {
      result.push({ time: bars[i].ts, value: sum / period });
    }
  }
  return result;
}

export function calcEMA(bars: Bar[], period: number): PointValue[] {
  const result: PointValue[] = [];
  if (bars.length === 0 || period <= 0) return result;
  const k = 2 / (period + 1);
  let ema = bars[0].close;
  for (let i = 0; i < bars.length; i++) {
    if (i === 0) {
      ema = bars[0].close;
    } else {
      ema = bars[i].close * k + ema * (1 - k);
    }
    if (i >= period - 1) {
      result.push({ time: bars[i].ts, value: ema });
    }
  }
  return result;
}

export function calcBollinger(bars: Bar[], period = 20, mult = 2) {
  const upper: PointValue[] = [];
  const middle: PointValue[] = [];
  const lower: PointValue[] = [];
  for (let i = period - 1; i < bars.length; i++) {
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) sum += bars[j].close;
    const mean = sum / period;
    let sqSum = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const diff = bars[j].close - mean;
      sqSum += diff * diff;
    }
    const std = Math.sqrt(sqSum / period);
    const t = bars[i].ts;
    middle.push({ time: t, value: mean });
    upper.push({ time: t, value: mean + mult * std });
    lower.push({ time: t, value: mean - mult * std });
  }
  return { upper, middle, lower };
}

export function calcVWAP(bars: Bar[]): PointValue[] {
  const result: PointValue[] = [];
  let currentDate = "";
  let cumPV = 0;
  let cumVol = 0;
  for (const bar of bars) {
    const dayKey = bar.trade_date || new Date(bar.ts * 1000).toISOString().slice(0, 10);
    if (dayKey !== currentDate) {
      currentDate = dayKey;
      cumPV = 0;
      cumVol = 0;
    }
    const typicalPrice = (bar.high + bar.low + bar.close) / 3;
    const vol = bar.volume > 0 ? bar.volume : 1;
    cumPV += typicalPrice * vol;
    cumVol += vol;
    result.push({ time: bar.ts, value: cumVol > 0 ? cumPV / cumVol : typicalPrice });
  }
  return result;
}

export function calcMACD(bars: Bar[], fast = 12, slow = 26, signal = 9) {
  const dif: PointValue[] = [];
  const dea: PointValue[] = [];
  const hist: PointValue[] = [];
  if (bars.length === 0) return { dif, dea, hist };

  const kFast = 2 / (fast + 1);
  const kSlow = 2 / (slow + 1);
  const kSig = 2 / (signal + 1);

  let emaFast = bars[0].close;
  let emaSlow = bars[0].close;
  let sigVal = 0;

  for (let i = 0; i < bars.length; i++) {
    const c = bars[i].close;
    emaFast = i === 0 ? c : c * kFast + emaFast * (1 - kFast);
    emaSlow = i === 0 ? c : c * kSlow + emaSlow * (1 - kSlow);
    const macdVal = emaFast - emaSlow;
    sigVal = i === 0 ? macdVal : macdVal * kSig + sigVal * (1 - kSig);
    const histVal = macdVal - sigVal;
    const t = bars[i].ts;
    dif.push({ time: t, value: macdVal });
    dea.push({ time: t, value: sigVal });
    hist.push({ time: t, value: histVal });
  }
  return { dif, dea, hist };
}

export function calcRSI(bars: Bar[], period = 14): PointValue[] {
  const result: PointValue[] = [];
  if (bars.length <= period) return result;
  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i <= period; i++) {
    const diff = bars[i].close - bars[i - 1].close;
    if (diff >= 0) avgGain += diff;
    else avgLoss -= diff;
  }
  avgGain /= period;
  avgLoss /= period;
  const rs0 = avgLoss === 0 ? 100 : avgGain / avgLoss;
  result.push({ time: bars[period].ts, value: avgLoss === 0 ? 100 : 100 - 100 / (1 + rs0) });

  for (let i = period + 1; i < bars.length; i++) {
    const diff = bars[i].close - bars[i - 1].close;
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    const rsi = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
    result.push({ time: bars[i].ts, value: rsi });
  }
  return result;
}

export function calcKDJ(bars: Bar[], n = 9, m1 = 3, m2 = 3) {
  const kArr: PointValue[] = [];
  const dArr: PointValue[] = [];
  const jArr: PointValue[] = [];
  let k = 50;
  let d = 50;
  for (let i = 0; i < bars.length; i++) {
    const start = Math.max(0, i - n + 1);
    let lowest = Infinity;
    let highest = -Infinity;
    for (let idx = start; idx <= i; idx++) {
      if (bars[idx].low < lowest) lowest = bars[idx].low;
      if (bars[idx].high > highest) highest = bars[idx].high;
    }
    const rsv = highest === lowest ? 50 : ((bars[i].close - lowest) / (highest - lowest)) * 100;
    k = ((m1 - 1) * k + rsv) / m1;
    d = ((m2 - 1) * d + k) / m2;
    const j = 3 * k - 2 * d;
    kArr.push({ time: bars[i].ts, value: k });
    dArr.push({ time: bars[i].ts, value: d });
    jArr.push({ time: bars[i].ts, value: j });
  }
  return { k: kArr, d: dArr, j: jArr };
}

export function calcATR(bars: Bar[], period = 14): PointValue[] {
  const result: PointValue[] = [];
  if (bars.length <= period) return result;
  const trs: number[] = [];
  for (let i = 0; i < bars.length; i++) {
    if (i === 0) {
      trs.push(bars[0].high - bars[0].low);
    } else {
      const prevClose = bars[i - 1].close;
      const tr = Math.max(
        bars[i].high - bars[i].low,
        Math.abs(bars[i].high - prevClose),
        Math.abs(bars[i].low - prevClose)
      );
      trs.push(tr);
    }
  }
  let atr = trs.slice(1, period + 1).reduce((a, b) => a + b, 0) / period;
  result.push({ time: bars[period].ts, value: atr });
  for (let i = period + 1; i < bars.length; i++) {
    atr = (atr * (period - 1) + trs[i]) / period;
    result.push({ time: bars[i].ts, value: atr });
  }
  return result;
}

export function toHeikinAshi(bars: Bar[]): Bar[] {
  if (bars.length === 0) return [];
  const res: Bar[] = [];
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    const haClose = (b.open + b.high + b.low + b.close) / 4;
    const haOpen = i === 0 ? (b.open + b.close) / 2 : (res[i - 1].open + res[i - 1].close) / 2;
    const haHigh = Math.max(b.high, haOpen, haClose);
    const haLow = Math.min(b.low, haOpen, haClose);
    res.push({
      ...b,
      open: haOpen,
      high: haHigh,
      low: haLow,
      close: haClose,
    });
  }
  return res;
}
