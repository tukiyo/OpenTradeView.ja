import type { Bar, DrawingPoint, DrawingTool, MagnetMode } from "../types/market";

const TOOL_SPECS: Record<DrawingTool, [string, number]> = {
  crosshair: ["クロスヘア", 0], measure: ["ものさし（計測）", 2], zoom_box: ["範囲ズーム", 2],
  trend_line: ["トレンドライン", 2], ray: ["レイ（半直線）", 2], info_line: ["インフォライン", 2], extended_line: ["延長ライン", 2],
  horizontal_line: ["水平線", 1], horizontal_ray: ["水平レイ", 1], vertical_line: ["垂直線", 1],
  parallel_channel: ["平行チャネル", 3], pitchfork: ["ピッチフォーク", 3],
  fib_retracement: ["フィボナッチ・リトレースメント", 2], fib_extension: ["フィボナッチ・エクステンション", 3], fib_channel: ["フィボナッチ・チャネル", 3],
  fib_time_zone: ["フィボナッチ・タイムゾーン", 2], fib_speed_fan: ["フィボナッチ・スピードレジスタンスファン", 2], fib_trend_time: ["フィボナッチ・トレンド時間", 3],
  fib_circles: ["フィボナッチ・サークル", 2], fib_spiral: ["フィボナッチ・スパイラル", 2], fib_speed_arcs: ["フィボナッチ・スピードレジスタンスアーク", 2],
  fib_wedge: ["フィボナッチ・ウェッジ", 3], pitchfan: ["ピッチファン", 3],
  gann_box: ["ギャン・ボックス", 2], gann_square_fixed: ["固定ギャン・スクエア", 2], gann_square: ["ギャン・スクエア", 2], gann_fan: ["ギャン・ファン", 2],
  brush: ["ブラシ", -2], highlighter: ["蛍光ペン", -2], rectangle: ["長方形", 2], ellipse: ["円 / 楕円", 2], triangle: ["三角形", 3],
  path: ["パス（折れ線）", -1], arrow_line: ["矢印ライン", 2], arrow_up: ["上矢印", 1], arrow_down: ["下矢印", 1],
  text_note: ["テキスト注記", 1], price_label: ["価格ラベル", 1], callout: ["吹き出し注記", 2],
  long_position: ["ロングポジション", 1], short_position: ["ショートポジション", 1],
  price_range: ["価格範囲", 2], date_range: ["日付範囲", 2], date_price_range: ["日付と価格の範囲", 2],
  frvp: ["固定期間出来高プロファイル", 2], anchored_vwap: ["アンカー VWAP", 1], anchored_vp: ["アンカー出来高プロファイル", 1],
  forecast: ["価格予測", 2], bars_pattern: ["ローソク足パターン", 2], ghost_feed: ["ゴーストフィード（仮想足）", 2], projection: ["プロジェクション（扇形）", 3],
  elliott_wave: ["エリオット推進波 (1·2·3·4·5)", 6], elliott_correction: ["エリオット修正波 (A·B·C)", 4],
  elliott_triangle: ["エリオット三角波動 (A·B·C·D·E)", 6], elliott_double_combo: ["エリオット・ダブルコンボ波 (W·X·Y)", 4],
  elliott_triple_combo: ["エリオット・トリプルコンボ波 (W·X·Y·X·Z)", 6],
  harmonic_xabcd: ["XABCD パターン", 5], cypher_pattern: ["サイファー・パターン", 5], head_shoulders: ["ヘッド＆ショルダー", 7],
  abcd_pattern: ["ABCD パターン", 4], triangle_pattern: ["トライアングル・パターン", 4], three_drives: ["スリードライブ・パターン", 7],
  cyclic_lines: ["サイクリックライン", 2], time_cycles: ["タイムサイクル", 2], sine_line: ["サイン波", 2],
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
  if (Math.abs(abXa - 0.618) <= 0.08 && Math.abs(adXa - 0.786) <= 0.08) patternName = "Gartley ガートレー";
  else if (abXa >= 0.35 && abXa <= 0.55 && Math.abs(adXa - 0.886) <= 0.07) patternName = "Bat バット";
  else if (Math.abs(abXa - 0.786) <= 0.08 && adXa >= 1.2 && adXa <= 1.68) patternName = "Butterfly バタフライ";
  else if (abXa >= 0.38 && abXa <= 0.65 && Math.abs(adXa - 1.618) <= 0.15) patternName = "Crab クラブ";
  return { abXa, bcAb, cdBc, adXa, patternName };
}

export interface MeasureMetrics { priceDiff: number; pctChange: number; barCount: number; durationLabel: string; }
export function computeMeasureMetrics(bars: Bar[], p1: DrawingPoint, p2: DrawingPoint): MeasureMetrics {
  const priceDiff = p2.price - p1.price, pctChange = p1.price !== 0 ? (priceDiff / Math.abs(p1.price)) * 100 : 0;
  const s = Math.min(p1.time, p2.time), e = Math.max(p1.time, p2.time);
  const barCount = bars.filter((b) => b.ts >= s && b.ts <= e).length;
  const sec = Math.abs(p2.time - p1.time);
  const durationLabel = sec >= 86400
    ? `${Math.floor(sec / 86400)}日${Math.floor((sec % 86400) / 3600) ? `${Math.floor((sec % 86400) / 3600)}時間` : ""}`
    : sec >= 3600 ? (Math.floor((sec % 3600) / 60) ? `${Math.floor(sec / 3600)}時間${Math.floor((sec % 3600) / 60)}分` : `${Math.floor(sec / 3600)}時間`)
    : sec >= 60 ? `${Math.floor(sec / 60)}分` : `${sec}秒`;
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
