import type { Bar, DrawingPoint, DrawingTool, MagnetMode } from "../types/market";

export const DRAWING_TOOL_LABELS: Record<DrawingTool, string> = {
  crosshair: "十字光标",
  measure: "测量标尺",
  zoom_box: "框选放大",
  trend_line: "趋势线",
  ray: "射线",
  info_line: "信息线",
  extended_line: "扩展线",
  horizontal_line: "水平线",
  horizontal_ray: "水平射线",
  vertical_line: "垂直线",
  parallel_channel: "平行通道",
  pitchfork: "干草叉",
  fib_retracement: "斐波那契回撤",
  fib_extension: "斐波那契趋势扩展",
  fib_channel: "斐波那契通道",
  fib_time_zone: "斐波那契时区",
  fib_speed_fan: "斐波那契速度阻力扇",
  fib_trend_time: "斐波那契趋势时间",
  fib_circles: "斐波那契圈",
  fib_spiral: "斐波那契螺旋",
  fib_speed_arcs: "斐波那契速度阻力弧",
  fib_wedge: "斐波那契楔形",
  pitchfan: "倾斜扇形",
  gann_box: "江恩箱",
  gann_square_fixed: "固定江恩正方",
  gann_square: "江恩正方",
  gann_fan: "江恩扇",
  brush: "画笔",
  highlighter: "荧光笔",
  rectangle: "矩形",
  ellipse: "圆与椭圆",
  triangle: "三角形",
  path: "折线路径",
  arrow_line: "箭头线",
  arrow_up: "向上箭头",
  arrow_down: "向下箭头",
  text_note: "文字标注",
  price_label: "价格标签",
  callout: "气泡标注",
  long_position: "多头头寸",
  short_position: "空头头寸",
  price_range: "价格范围",
  date_range: "日期范围",
  date_price_range: "日期和价格范围",
  frvp: "固定范围成交量分布",
  anchored_vwap: "锚定 VWAP",
  elliott_wave: "艾略特波浪 (0-5)",
  harmonic_xabcd: "谐波形态 (XABCD)",
  head_shoulders: "头肩形态",
  abcd_pattern: "ABCD 形态",
};

export function getRequiredPoints(tool: DrawingTool): number {
  switch (tool) {
    case "horizontal_line":
    case "horizontal_ray":
    case "vertical_line":
    case "text_note":
    case "price_label":
    case "arrow_up":
    case "arrow_down":
    case "anchored_vwap":
    case "long_position":
    case "short_position":
      return 1;
    case "trend_line":
    case "ray":
    case "info_line":
    case "extended_line":
    case "fib_retracement":
    case "fib_time_zone":
    case "fib_speed_fan":
    case "fib_circles":
    case "fib_spiral":
    case "fib_speed_arcs":
    case "gann_box":
    case "gann_square_fixed":
    case "gann_square":
    case "gann_fan":
    case "rectangle":
    case "ellipse":
    case "arrow_line":
    case "callout":
    case "price_range":
    case "date_range":
    case "date_price_range":
    case "frvp":
    case "measure":
    case "zoom_box":
      return 2;
    case "parallel_channel":
    case "pitchfork":
    case "fib_extension":
    case "fib_channel":
    case "fib_trend_time":
    case "fib_wedge":
    case "pitchfan":
    case "triangle":
      return 3;
    case "abcd_pattern":
      return 4;
    case "harmonic_xabcd":
      return 5;
    case "elliott_wave":
      return 6;
    case "head_shoulders":
      return 7;
    case "path":
      return -1; // 多点路径，双击或完成按钮结束
    case "brush":
    case "highlighter":
      return -2; // 按下拖动连续手绘，松开结束
    default:
      return 0;
  }
}

/**
 * 在 K 线列表中二分查找时间最接近目标时间戳的 K 线。
 */
export function findNearestBar(bars: Bar[], targetTime: number): Bar | null {
  if (bars.length === 0) return null;
  let lo = 0;
  let hi = bars.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (bars[mid].ts < targetTime) lo = mid + 1;
    else hi = mid;
  }
  if (lo > 0 && Math.abs(bars[lo - 1].ts - targetTime) < Math.abs(bars[lo].ts - targetTime)) {
    return bars[lo - 1];
  }
  return bars[lo];
}

/**
 * 强/弱磁吸：将鼠标落点吸附到最近 K 线的 OHLC 价位上。
 */
export function snapToBar(
  bars: Bar[],
  rawTime: number,
  rawPrice: number,
  magnetMode: MagnetMode,
  priceToCoord?: (p: number) => number | null,
  mouseY?: number,
  thresholdPx = 16
): DrawingPoint {
  if (magnetMode === "off" || bars.length === 0) {
    return { time: rawTime, price: rawPrice };
  }
  const bar = findNearestBar(bars, rawTime);
  if (!bar) return { time: rawTime, price: rawPrice };

  const candidates = [bar.high, bar.low, bar.open, bar.close];
  let bestPrice = candidates[0];
  let minDiff = Math.abs(rawPrice - bestPrice);
  for (let i = 1; i < candidates.length; i++) {
    const diff = Math.abs(rawPrice - candidates[i]);
    if (diff < minDiff) {
      minDiff = diff;
      bestPrice = candidates[i];
    }
  }

  if (magnetMode === "strong") {
    return { time: bar.ts, price: bestPrice };
  }

  // weak 模式：仅当最近 OHLC 像素距离在阈值内时才吸附
  if (priceToCoord && mouseY !== undefined) {
    const bestY = priceToCoord(bestPrice);
    if (bestY !== null && Math.abs(bestY - mouseY) <= thresholdPx) {
      return { time: bar.ts, price: bestPrice };
    }
    return { time: rawTime, price: rawPrice };
  }

  // 未提供像素转换函数时按相对价格容差兜底（1.5%）
  if (rawPrice !== 0 && Math.abs(bestPrice - rawPrice) / Math.abs(rawPrice) <= 0.015) {
    return { time: bar.ts, price: bestPrice };
  }
  return { time: rawTime, price: rawPrice };
}

export interface FrvpBin {
  priceLow: number;
  priceHigh: number;
  priceMid: number;
  upVolume: number;
  downVolume: number;
  totalVolume: number;
}

export interface FrvpResult {
  bins: FrvpBin[];
  pocPrice: number;
  pocVolume: number;
  vahPrice: number;
  valPrice: number;
  totalVolume: number;
  minPrice: number;
  maxPrice: number;
}

/**
 * 固定范围成交量分布 (Fixed Range Volume Profile)。
 */
export function computeFRVP(bars: Bar[], t1: number, t2: number, numBins = 24): FrvpResult | null {
  const start = Math.min(t1, t2);
  const end = Math.max(t1, t2);
  const slice = bars.filter((b) => b.ts >= start && b.ts <= end);
  if (slice.length === 0) return null;

  let minPrice = Infinity;
  let maxPrice = -Infinity;
  for (const b of slice) {
    if (b.low < minPrice) minPrice = b.low;
    if (b.high > maxPrice) maxPrice = b.high;
  }
  if (!Number.isFinite(minPrice) || !Number.isFinite(maxPrice)) return null;
  if (maxPrice <= minPrice) maxPrice = minPrice + Math.max(0.01, minPrice * 0.001);

  const step = (maxPrice - minPrice) / numBins;
  const bins: FrvpBin[] = Array.from({ length: numBins }, (_, i) => ({
    priceLow: minPrice + i * step,
    priceHigh: minPrice + (i + 1) * step,
    priceMid: minPrice + (i + 0.5) * step,
    upVolume: 0,
    downVolume: 0,
    totalVolume: 0,
  }));

  let totalVolume = 0;
  for (const b of slice) {
    const vol = b.volume > 0 ? b.volume : 1;
    totalVolume += vol;
    const lowIdx = Math.max(0, Math.min(numBins - 1, Math.floor((b.low - minPrice) / step)));
    const highIdx = Math.max(0, Math.min(numBins - 1, Math.floor((b.high - minPrice) / step)));
    const span = highIdx - lowIdx + 1;
    const share = vol / span;
    const isUp = b.close >= b.open;
    for (let idx = lowIdx; idx <= highIdx; idx++) {
      if (isUp) bins[idx].upVolume += share;
      else bins[idx].downVolume += share;
      bins[idx].totalVolume += share;
    }
  }

  let pocIdx = 0;
  for (let i = 1; i < bins.length; i++) {
    if (bins[i].totalVolume > bins[pocIdx].totalVolume) {
      pocIdx = i;
    }
  }

  // Value Area（70% 成交量分布区）从 POC 向两侧扩展
  const targetVol = totalVolume * 0.7;
  let accVol = bins[pocIdx].totalVolume;
  let lo = pocIdx;
  let hi = pocIdx;
  while (accVol < targetVol && (lo > 0 || hi < numBins - 1)) {
    const downVol = lo > 0 ? bins[lo - 1].totalVolume : -1;
    const upVol = hi < numBins - 1 ? bins[hi + 1].totalVolume : -1;
    if (upVol >= downVol && hi < numBins - 1) {
      hi++;
      accVol += bins[hi].totalVolume;
    } else if (lo > 0) {
      lo--;
      accVol += bins[lo].totalVolume;
    } else {
      break;
    }
  }

  return {
    bins,
    pocPrice: bins[pocIdx].priceMid,
    pocVolume: bins[pocIdx].totalVolume,
    vahPrice: bins[hi].priceHigh,
    valPrice: bins[lo].priceLow,
    totalVolume,
    minPrice,
    maxPrice,
  };
}

export interface AnchoredVwapPoint {
  time: number;
  vwap: number;
  upper: number;
  lower: number;
}

/**
 * 锚定成交量加权均价（Anchored VWAP）与 ±1σ 标准差通道。
 */
export function computeAnchoredVWAP(bars: Bar[], anchorTime: number): AnchoredVwapPoint[] {
  const result: AnchoredVwapPoint[] = [];
  let cumPV = 0;
  let cumVol = 0;
  let cumP2V = 0;

  for (const b of bars) {
    if (b.ts < anchorTime) continue;
    const tp = (b.high + b.low + b.close) / 3;
    const vol = b.volume > 0 ? b.volume : 1;
    cumPV += tp * vol;
    cumP2V += tp * tp * vol;
    cumVol += vol;

    const vwap = cumPV / cumVol;
    const variance = Math.max(0, cumP2V / cumVol - vwap * vwap);
    const std = Math.sqrt(variance);
    result.push({
      time: b.ts,
      vwap,
      upper: vwap + std,
      lower: vwap - std,
    });
  }
  return result;
}

export interface PositionMetrics {
  rewardDiff: number;
  rewardPct: number;
  riskDiff: number;
  riskPct: number;
  riskRewardRatio: number;
}

/**
 * 多头/空头头寸盈亏比测算。
 */
export function computePositionMetrics(
  toolType: "long_position" | "short_position",
  entry: number,
  target: number,
  stop: number
): PositionMetrics {
  const isLong = toolType === "long_position";
  const rewardDiff = isLong ? target - entry : entry - target;
  const riskDiff = isLong ? entry - stop : stop - entry;
  const safeEntry = entry === 0 ? 1 : Math.abs(entry);
  const rewardPct = (rewardDiff / safeEntry) * 100;
  const riskPct = (riskDiff / safeEntry) * 100;
  const riskRewardRatio = riskDiff > 0 ? rewardDiff / riskDiff : 0;

  return {
    rewardDiff,
    rewardPct,
    riskDiff,
    riskPct,
    riskRewardRatio,
  };
}

export interface HarmonicRatios {
  abXa: number;
  bcAb: number;
  cdBc: number;
  adXa: number;
  patternName: string;
}

/**
 * 谐波形态 XABCD 斐波那契比率与常见形态匹配。
 */
export function computeHarmonicRatios(points: DrawingPoint[]): HarmonicRatios | null {
  if (points.length < 5) return null;
  const [x, a, b, c, d] = points;
  const xa = Math.abs(a.price - x.price);
  const ab = Math.abs(b.price - a.price);
  const bc = Math.abs(c.price - b.price);
  const cd = Math.abs(d.price - c.price);
  const ad = Math.abs(d.price - a.price);

  const abXa = xa > 0 ? ab / xa : 0;
  const bcAb = ab > 0 ? bc / ab : 0;
  const cdBc = bc > 0 ? cd / bc : 0;
  const adXa = xa > 0 ? ad / xa : 0;

  let patternName = "XABCD";
  if (Math.abs(abXa - 0.618) <= 0.08 && Math.abs(adXa - 0.786) <= 0.08) {
    patternName = "Gartley 加特利";
  } else if (abXa >= 0.35 && abXa <= 0.55 && Math.abs(adXa - 0.886) <= 0.07) {
    patternName = "Bat 蝙蝠";
  } else if (Math.abs(abXa - 0.786) <= 0.08 && adXa >= 1.2 && adXa <= 1.68) {
    patternName = "Butterfly 蝴蝶";
  } else if (abXa >= 0.38 && abXa <= 0.65 && Math.abs(adXa - 1.618) <= 0.15) {
    patternName = "Crab 螃蟹";
  }

  return { abXa, bcAb, cdBc, adXa, patternName };
}

export interface MeasureMetrics {
  priceDiff: number;
  pctChange: number;
  barCount: number;
  durationLabel: string;
}

export function computeMeasureMetrics(bars: Bar[], p1: DrawingPoint, p2: DrawingPoint): MeasureMetrics {
  const priceDiff = p2.price - p1.price;
  const pctChange = p1.price !== 0 ? (priceDiff / Math.abs(p1.price)) * 100 : 0;
  const start = Math.min(p1.time, p2.time);
  const end = Math.max(p1.time, p2.time);
  const barCount = bars.filter((b) => b.ts >= start && b.ts <= end).length;

  const sec = Math.abs(p2.time - p1.time);
  let durationLabel = `${sec}秒`;
  if (sec >= 86400) {
    const days = Math.floor(sec / 86400);
    const hrs = Math.floor((sec % 86400) / 3600);
    durationLabel = hrs > 0 ? `${days}天${hrs}时` : `${days}天`;
  } else if (sec >= 3600) {
    const hrs = Math.floor(sec / 3600);
    const mins = Math.floor((sec % 3600) / 60);
    durationLabel = mins > 0 ? `${hrs}时${mins}分` : `${hrs}小时`;
  } else if (sec >= 60) {
    durationLabel = `${Math.floor(sec / 60)}分钟`;
  }

  return { priceDiff, pctChange, barCount, durationLabel };
}

const FIB_TIME_SEQUENCE = [0, 1, 2, 3, 5, 8, 13, 21, 34];

/**
 * 斐波那契时区序列坐标偏移计算。
 */
export function computeFibTimeZoneOffsets(t1: number, t2: number): Array<{ ratio: number; time: number }> {
  const unit = t2 - t1;
  return FIB_TIME_SEQUENCE.map((ratio) => ({
    ratio,
    time: t1 + unit * ratio,
  }));
}

/**
 * 黄金对数螺线点列生成（用于斐波那契螺旋渲染）。
 */
export function computeFibSpiralPoints(
  cx: number,
  cy: number,
  r0: number,
  startAngle = 0,
  steps = 120
): Array<{ x: number; y: number }> {
  const b = (2 * Math.log(1.61803398875)) / Math.PI;
  const baseRadius = Math.max(4, r0 * 0.16);
  const out: Array<{ x: number; y: number }> = [];
  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * Math.PI * 3.5;
    const r = baseRadius * Math.exp(b * theta);
    if (r > 2400) break;
    const ang = startAngle + theta;
    out.push({
      x: cx + r * Math.cos(ang),
      y: cy + r * Math.sin(ang),
    });
  }
  return out;
}

export interface AbcdRatios {
  bcAb: number;
  cdBc: number;
}

export function computeAbcdRatios(
  a: DrawingPoint,
  b: DrawingPoint,
  c: DrawingPoint,
  d: DrawingPoint
): AbcdRatios {
  const ab = Math.abs(b.price - a.price);
  const bc = Math.abs(c.price - b.price);
  const cd = Math.abs(d.price - c.price);
  return {
    bcAb: ab > 0 ? bc / ab : 0,
    cdBc: bc > 0 ? cd / bc : 0,
  };
}

export interface InfoLineMetrics extends MeasureMetrics {
  angleDeg: number;
}

export function computeInfoLineMetrics(
  bars: Bar[],
  p1: DrawingPoint,
  p2: DrawingPoint,
  dxPx = 100,
  dyPx = 0
): InfoLineMetrics {
  const base = computeMeasureMetrics(bars, p1, p2);
  const angleDeg = dxPx === 0 && dyPx === 0 ? 0 : (-Math.atan2(dyPx, Math.abs(dxPx) < 1 ? 1 : dxPx) * 180) / Math.PI;
  return { ...base, angleDeg };
}
