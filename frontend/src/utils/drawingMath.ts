import type { Bar, DrawingPoint, DrawingTool, MagnetMode } from "../types/market";

const TOOL_SPECS: Record<DrawingTool, [string, number]> = {
  crosshair: ["十字光标", 0], measure: ["测量标尺", 2], zoom_box: ["框选放大", 2],
  trend_line: ["趋势线", 2], ray: ["射线", 2], info_line: ["信息线", 2], extended_line: ["扩展线", 2],
  horizontal_line: ["水平线", 1], horizontal_ray: ["水平射线", 1], vertical_line: ["垂直线", 1],
  parallel_channel: ["平行通道", 3], pitchfork: ["干草叉", 3],
  fib_retracement: ["斐波那契回撤", 2], fib_extension: ["斐波那契趋势扩展", 3], fib_channel: ["斐波那契通道", 3],
  fib_time_zone: ["斐波那契时区", 2], fib_speed_fan: ["斐波那契速度阻力扇", 2], fib_trend_time: ["斐波那契趋势时间", 3],
  fib_circles: ["斐波那契圈", 2], fib_spiral: ["斐波那契螺旋", 2], fib_speed_arcs: ["斐波那契速度阻力弧", 2],
  fib_wedge: ["斐波那契楔形", 3], pitchfan: ["倾斜扇形", 3],
  gann_box: ["江恩箱", 2], gann_square_fixed: ["固定江恩正方", 2], gann_square: ["江恩正方", 2], gann_fan: ["江恩扇", 2],
  brush: ["画笔", -2], highlighter: ["荧光笔", -2], rectangle: ["矩形", 2], ellipse: ["圆与椭圆", 2], triangle: ["三角形", 3],
  path: ["折线路径", -1], arrow_line: ["箭头线", 2], arrow_up: ["向上箭头", 1], arrow_down: ["向下箭头", 1],
  text_note: ["文字标注", 1], price_label: ["价格标签", 1], callout: ["气泡标注", 2],
  long_position: ["多头头寸", 1], short_position: ["空头头寸", 1],
  price_range: ["价格范围", 2], date_range: ["日期范围", 2], date_price_range: ["日期和价格范围", 2],
  frvp: ["固定范围成交量分布图", 2], anchored_vwap: ["锚定VWAP", 1], anchored_vp: ["锚定成交量分布图", 1],
  forecast: ["仓位预测", 2], bars_pattern: ["K线形态", 2], ghost_feed: ["模拟K线", 2], projection: ["扇形", 3],
  elliott_wave: ["艾略特脉冲波 (1·2·3·4·5)", 6], elliott_correction: ["艾略特修正浪 (A·B·C)", 4],
  elliott_triangle: ["艾略特三角波 (A·B·C·D·E)", 6], elliott_double_combo: ["艾略特双重组合浪 (W·X·Y)", 4],
  elliott_triple_combo: ["艾略特三重组合浪 (W·X·Y·X·Z)", 6],
  harmonic_xabcd: ["XABCD形态", 5], cypher_pattern: ["赛福形态", 5], head_shoulders: ["头肩形态", 7],
  abcd_pattern: ["ABCD形态", 4], triangle_pattern: ["三角形态", 4], three_drives: ["三驱形态", 7],
  cyclic_lines: ["循环线", 2], time_cycles: ["时间循环", 2], sine_line: ["正弦线", 2],
};

export const DRAWING_TOOL_LABELS = Object.fromEntries(
  Object.entries(TOOL_SPECS).map(([k, [label]]) => [k, label])
) as Record<DrawingTool, string>;

export const getRequiredPoints = (tool: DrawingTool): number => TOOL_SPECS[tool]?.[1] ?? 0;

export function findNearestBar(bars: Bar[], targetTime: number): Bar | null {
  if (!bars.length) return null;
  let lo = 0, hi = bars.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (bars[mid].ts < targetTime) lo = mid + 1;
    else hi = mid;
  }
  return lo > 0 && Math.abs(bars[lo - 1].ts - targetTime) < Math.abs(bars[lo].ts - targetTime) ? bars[lo - 1] : bars[lo];
}

export function snapToBar(
  bars: Bar[], rawTime: number, rawPrice: number, magnetMode: MagnetMode,
  priceToCoord?: (p: number) => number | null, mouseY?: number, thresholdPx = 16
): DrawingPoint {
  if (magnetMode === "off" || !bars.length) return { time: rawTime, price: rawPrice };
  const bar = findNearestBar(bars, rawTime);
  if (!bar) return { time: rawTime, price: rawPrice };
  let best = bar.high, minD = Math.abs(rawPrice - best);
  for (const p of [bar.low, bar.open, bar.close]) {
    const d = Math.abs(rawPrice - p);
    if (d < minD) { minD = d; best = p; }
  }
  if (magnetMode === "strong") return { time: bar.ts, price: best };
  if (priceToCoord && mouseY !== undefined) {
    const y = priceToCoord(best);
    return y !== null && Math.abs(y - mouseY) <= thresholdPx ? { time: bar.ts, price: best } : { time: rawTime, price: rawPrice };
  }
  return rawPrice !== 0 && Math.abs(best - rawPrice) / Math.abs(rawPrice) <= 0.015 ? { time: bar.ts, price: best } : { time: rawTime, price: rawPrice };
}

export interface FrvpBin { priceLow: number; priceHigh: number; priceMid: number; upVolume: number; downVolume: number; totalVolume: number; }
export interface FrvpResult { bins: FrvpBin[]; pocPrice: number; pocVolume: number; vahPrice: number; valPrice: number; totalVolume: number; minPrice: number; maxPrice: number; }

export function computeFRVP(bars: Bar[], t1: number, t2: number, numBins = 24): FrvpResult | null {
  const s = Math.min(t1, t2), e = Math.max(t1, t2);
  const slice = bars.filter((b) => b.ts >= s && b.ts <= e);
  if (!slice.length) return null;
  let minP = Infinity, maxP = -Infinity;
  for (const b of slice) { if (b.low < minP) minP = b.low; if (b.high > maxP) maxP = b.high; }
  if (!Number.isFinite(minP) || !Number.isFinite(maxP)) return null;
  if (maxP <= minP) maxP = minP + Math.max(0.01, minP * 0.001);

  const step = (maxP - minP) / numBins;
  const bins: FrvpBin[] = Array.from({ length: numBins }, (_, i) => ({
    priceLow: minP + i * step, priceHigh: minP + (i + 1) * step, priceMid: minP + (i + 0.5) * step,
    upVolume: 0, downVolume: 0, totalVolume: 0,
  }));
  let totalVolume = 0;
  for (const b of slice) {
    const v = b.volume > 0 ? b.volume : 1;
    totalVolume += v;
    const lo = Math.max(0, Math.min(numBins - 1, Math.floor((b.low - minP) / step)));
    const hi = Math.max(0, Math.min(numBins - 1, Math.floor((b.high - minP) / step)));
    const share = v / (hi - lo + 1), isUp = b.close >= b.open;
    for (let i = lo; i <= hi; i++) {
      if (isUp) bins[i].upVolume += share; else bins[i].downVolume += share;
      bins[i].totalVolume += share;
    }
  }
  let pocIdx = 0;
  for (let i = 1; i < bins.length; i++) if (bins[i].totalVolume > bins[pocIdx].totalVolume) pocIdx = i;
  const targetVol = totalVolume * 0.7;
  let accVol = bins[pocIdx].totalVolume, lo = pocIdx, hi = pocIdx;
  while (accVol < targetVol && (lo > 0 || hi < numBins - 1)) {
    const dv = lo > 0 ? bins[lo - 1].totalVolume : -1, uv = hi < numBins - 1 ? bins[hi + 1].totalVolume : -1;
    if (uv >= dv && hi < numBins - 1) accVol += bins[++hi].totalVolume;
    else if (lo > 0) accVol += bins[--lo].totalVolume;
    else break;
  }
  return { bins, pocPrice: bins[pocIdx].priceMid, pocVolume: bins[pocIdx].totalVolume, vahPrice: bins[hi].priceHigh, valPrice: bins[lo].priceLow, totalVolume, minPrice: minP, maxPrice: maxP };
}

export interface AnchoredVwapPoint { time: number; vwap: number; upper: number; lower: number; }
export function computeAnchoredVWAP(bars: Bar[], anchorTime: number): AnchoredVwapPoint[] {
  const res: AnchoredVwapPoint[] = [];
  let pv = 0, vol = 0, p2v = 0;
  for (const b of bars) {
    if (b.ts < anchorTime) continue;
    const tp = (b.high + b.low + b.close) / 3, v = b.volume > 0 ? b.volume : 1;
    pv += tp * v; p2v += tp * tp * v; vol += v;
    const vwap = pv / vol, std = Math.sqrt(Math.max(0, p2v / vol - vwap * vwap));
    res.push({ time: b.ts, vwap, upper: vwap + std, lower: vwap - std });
  }
  return res;
}

export interface PositionMetrics { rewardDiff: number; rewardPct: number; riskDiff: number; riskPct: number; riskRewardRatio: number; }
export function computePositionMetrics(toolType: "long_position" | "short_position", entry: number, target: number, stop: number): PositionMetrics {
  const isLong = toolType === "long_position";
  const rewardDiff = isLong ? target - entry : entry - target;
  const riskDiff = isLong ? entry - stop : stop - entry;
  const safe = entry === 0 ? 1 : Math.abs(entry);
  return { rewardDiff, rewardPct: (rewardDiff / safe) * 100, riskDiff, riskPct: (riskDiff / safe) * 100, riskRewardRatio: riskDiff > 0 ? rewardDiff / riskDiff : 0 };
}

export interface HarmonicRatios { abXa: number; bcAb: number; cdBc: number; adXa: number; patternName: string; }
export function computeHarmonicRatios(points: DrawingPoint[]): HarmonicRatios | null {
  if (points.length < 5) return null;
  const [x, a, b, c, d] = points;
  const xa = Math.abs(a.price - x.price), ab = Math.abs(b.price - a.price), bc = Math.abs(c.price - b.price), cd = Math.abs(d.price - c.price), ad = Math.abs(d.price - a.price);
  const abXa = xa > 0 ? ab / xa : 0, bcAb = ab > 0 ? bc / ab : 0, cdBc = bc > 0 ? cd / bc : 0, adXa = xa > 0 ? ad / xa : 0;
  let patternName = "XABCD";
  if (Math.abs(abXa - 0.618) <= 0.08 && Math.abs(adXa - 0.786) <= 0.08) patternName = "Gartley 加特利";
  else if (abXa >= 0.35 && abXa <= 0.55 && Math.abs(adXa - 0.886) <= 0.07) patternName = "Bat 蝙蝠";
  else if (Math.abs(abXa - 0.786) <= 0.08 && adXa >= 1.2 && adXa <= 1.68) patternName = "Butterfly 蝴蝶";
  else if (abXa >= 0.38 && abXa <= 0.65 && Math.abs(adXa - 1.618) <= 0.15) patternName = "Crab 螃蟹";
  return { abXa, bcAb, cdBc, adXa, patternName };
}

export interface MeasureMetrics { priceDiff: number; pctChange: number; barCount: number; durationLabel: string; }
export function computeMeasureMetrics(bars: Bar[], p1: DrawingPoint, p2: DrawingPoint): MeasureMetrics {
  const priceDiff = p2.price - p1.price, pctChange = p1.price !== 0 ? (priceDiff / Math.abs(p1.price)) * 100 : 0;
  const s = Math.min(p1.time, p2.time), e = Math.max(p1.time, p2.time);
  const barCount = bars.filter((b) => b.ts >= s && b.ts <= e).length;
  const sec = Math.abs(p2.time - p1.time);
  const durationLabel = sec >= 86400
    ? `${Math.floor(sec / 86400)}天${Math.floor((sec % 86400) / 3600) ? `${Math.floor((sec % 86400) / 3600)}时` : ""}`
    : sec >= 3600 ? (Math.floor((sec % 3600) / 60) ? `${Math.floor(sec / 3600)}时${Math.floor((sec % 3600) / 60)}分` : `${Math.floor(sec / 3600)}小时`)
    : sec >= 60 ? `${Math.floor(sec / 60)}分钟` : `${sec}秒`;
  return { priceDiff, pctChange, barCount, durationLabel };
}

export const computeFibTimeZoneOffsets = (t1: number, t2: number) => [0, 1, 2, 3, 5, 8, 13, 21, 34].map((ratio) => ({ ratio, time: t1 + (t2 - t1) * ratio }));

export function computeFibSpiralPoints(cx: number, cy: number, r0: number, startAngle = 0, steps = 120): Array<{ x: number; y: number }> {
  const b = (2 * Math.log(1.61803398875)) / Math.PI, base = Math.max(4, r0 * 0.16), out: Array<{ x: number; y: number }> = [];
  for (let i = 0; i <= steps; i++) {
    const th = (i / steps) * Math.PI * 3.5, r = base * Math.exp(b * th);
    if (r > 2400) break;
    out.push({ x: cx + r * Math.cos(startAngle + th), y: cy + r * Math.sin(startAngle + th) });
  }
  return out;
}

export interface AbcdRatios { bcAb: number; cdBc: number; }
export function computeAbcdRatios(a: DrawingPoint, b: DrawingPoint, c: DrawingPoint, d: DrawingPoint): AbcdRatios {
  const ab = Math.abs(b.price - a.price), bc = Math.abs(c.price - b.price), cd = Math.abs(d.price - c.price);
  return { bcAb: ab > 0 ? bc / ab : 0, cdBc: bc > 0 ? cd / bc : 0 };
}

export interface InfoLineMetrics extends MeasureMetrics { angleDeg: number; }
export function computeInfoLineMetrics(bars: Bar[], p1: DrawingPoint, p2: DrawingPoint, dxPx = 100, dyPx = 0): InfoLineMetrics {
  return { ...computeMeasureMetrics(bars, p1, p2), angleDeg: dxPx === 0 && dyPx === 0 ? 0 : (-Math.atan2(dyPx, Math.abs(dxPx) < 1 ? 1 : dxPx) * 180) / Math.PI };
}

export interface CypherRatios { abXa: number; xcXa: number; cdXc: number; }
export function computeCypherRatios(points: DrawingPoint[]): CypherRatios | null {
  if (points.length < 5) return null;
  const [x, a, b, c, d] = points;
  const xa = Math.abs(a.price - x.price), ab = Math.abs(b.price - a.price), xc = Math.abs(c.price - x.price), cd = Math.abs(d.price - c.price);
  return { abXa: xa > 0 ? ab / xa : 0, xcXa: xa > 0 ? xc / xa : 0, cdXc: xc > 0 ? cd / xc : 0 };
}

export interface GhostBarItem { ts: number; open: number; high: number; low: number; close: number; }
export function generateGhostBars(bars: Bar[], p1: DrawingPoint, p2: DrawingPoint): GhostBarItem[] {
  const tStart = Math.min(p1.time, p2.time), tEnd = Math.max(p1.time, p2.time);
  const startPrice = p1.time <= p2.time ? p1.price : p2.price, endPrice = p1.time <= p2.time ? p2.price : p1.price;
  const stepSec = bars.length >= 2 ? Math.max(60, bars[bars.length - 1].ts - bars[bars.length - 2].ts) : 300;
  const count = Math.max(8, Math.min(28, Math.round(Math.max(stepSec, tEnd - tStart) / stepSec)));
  const recent = bars.slice(-20);
  const avgRange = recent.length > 0
    ? recent.reduce((acc, b) => acc + Math.max(0, b.high - b.low), 0) / recent.length
    : Math.max(0.01, Math.abs(endPrice - startPrice) * 0.12);
  const amp = Math.max(avgRange * 0.65, Math.abs(endPrice - startPrice) * 0.08);
  const out: GhostBarItem[] = [];
  let prevClose = startPrice;
  for (let i = 0; i < count; i++) {
    const ratio = (i + 1) / count, ts = Math.round(tStart + Math.max(stepSec, tEnd - tStart) * ratio);
    const wave = Math.sin((i + 1) * 1.15) * amp * 0.45 + Math.cos((i + 1) * 0.55) * amp * 0.25;
    const close = i === count - 1 ? endPrice : startPrice + (endPrice - startPrice) * ratio + wave * (1 - ratio * 0.35);
    const bodyMax = Math.max(prevClose, close), bodyMin = Math.min(prevClose, close);
    const wick = Math.max(avgRange * 0.28, Math.abs(close - prevClose) * 0.45);
    out.push({ ts, open: prevClose, high: bodyMax + wick * 0.7, low: bodyMin - wick * 0.7, close });
    prevClose = close;
  }
  return out;
}
