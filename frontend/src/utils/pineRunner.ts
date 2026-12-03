import { Indicator, PineTS } from "pinets";
import type {
  BacktestEquityPoint,
  BacktestMetrics,
  BacktestTrade,
  Bar,
  PineBarColorPoint,
  PineBgColorPoint,
  PineBoxDrawing,
  PineFillPoint,
  PineFillSpec,
  PineInputMeta,
  PineLabelDrawing,
  PineLineDrawing,
  PinePlotStyle,
  PineShapePoint,
  PineTableCell,
  PineTableDrawing,
  ScriptPlotSeries,
  ScriptTradeMarker,
} from "../types/market";

export interface PineExecutionResult {
  title: string;
  shortTitle: string;
  overlay: boolean;
  inputMetas: PineInputMeta[];
  plots: ScriptPlotSeries[];
  fills: PineFillSpec[];
  bgcolors: PineBgColorPoint[];
  barcolors: PineBarColorPoint[];
  shapes: PineShapePoint[];
  lines: PineLineDrawing[];
  labels: PineLabelDrawing[];
  boxes: PineBoxDrawing[];
  tables: PineTableDrawing[];
  markers: ScriptTradeMarker[];
  trades: BacktestTrade[];
  equityCurve: BacktestEquityPoint[];
  metrics: BacktestMetrics | null;
  warnings: string[];
}

export interface RunPineOptions {
  inputs?: Record<string, unknown>;
  fetchBars?: (symbol: string, interval: string) => Promise<Bar[]>;
}

export interface PineErrorDetail {
  message: string;
  line: number | null;
  snippet?: string;
}

const DEFAULT_PLOT_COLORS = ["#f59e0b", "#38bdf8", "#a855f7", "#26a69a", "#ec4899", "#ef5350"];

function toSec(msOrSec: number): number {
  return msOrSec > 1e12 ? Math.floor(msOrSec / 1000) : Math.floor(msOrSec);
}

/**
 * 清理 UTF-8 BOM 并规范换行为 LF，保持行号与原始 .pine 1:1 对齐。
 */
export function preprocessPineCode(code: string): string {
  return code.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

export function mapOpenViewIntervalToPine(interval: string): string {
  const map: Record<string, string> = {
    "1m": "1",
    "2m": "2",
    "3m": "3",
    "5m": "5",
    "10m": "10",
    "15m": "15",
    "30m": "30",
    "1h": "60",
    "2h": "120",
    "4h": "240",
    "6h": "360",
    "12h": "720",
    "1d": "D",
    "1wk": "W",
    "1mo": "M",
  };
  return map[interval] ?? "D";
}

/**
 * 将 Pine request.security 时间周期字符串映射为 OpenView 后端可拉取周期及分钟数。
 */
export function mapPineTimeframeToOpenView(tf: string): {
  interval: string;
  minutes: number;
} {
  const clean = String(tf || "").trim().toUpperCase();
  if (!clean) return { interval: "1d", minutes: 1440 };
  if (clean === "D" || clean === "1D") return { interval: "1d", minutes: 1440 };
  if (clean === "W" || clean === "1W" || clean === "1WK") return { interval: "1wk", minutes: 10080 };
  if (clean === "M" || clean === "1M" || clean === "1MO") return { interval: "1mo", minutes: 43200 };

  const minMatch = /^(\d+)$/.exec(clean);
  if (minMatch) {
    const mins = parseInt(minMatch[1], 10);
    if (mins <= 1) return { interval: "1m", minutes: 1 };
    if (mins <= 5) return { interval: "5m", minutes: mins };
    if (mins <= 15) return { interval: "15m", minutes: mins };
    if (mins <= 30) return { interval: "30m", minutes: mins };
    if (mins <= 60) return { interval: "1h", minutes: mins };
    if (mins <= 240) return { interval: "4h", minutes: mins };
    return { interval: "1d", minutes: mins };
  }

  const hMatch = /^(\d+)H$/.exec(clean);
  if (hMatch) {
    const mins = parseInt(hMatch[1], 10) * 60;
    if (mins <= 60) return { interval: "1h", minutes: mins };
    if (mins <= 240) return { interval: "4h", minutes: mins };
    return { interval: "1d", minutes: mins };
  }

  return { interval: "1d", minutes: 1440 };
}

/**
 * 在离线或后端周期受限时，将低周期 K 线按时间窗口聚合为高周期（无未来函数）。
 */
export function aggregateBarsByMinutes(bars: Bar[], targetMinutes: number): Bar[] {
  if (bars.length === 0 || targetMinutes <= 1) return bars;
  const bucketSec = Math.max(60, Math.round(targetMinutes * 60));
  const out: Bar[] = [];
  let curBucket = -1;
  let curBar: Bar | null = null;

  for (const b of bars) {
    const bucket = Math.floor(b.ts / bucketSec) * bucketSec;
    if (curBar && bucket === curBucket) {
      curBar.high = Math.max(curBar.high, b.high);
      curBar.low = Math.min(curBar.low, b.low);
      curBar.close = b.close;
      curBar.volume += b.volume;
      curBar.session = b.session;
      curBar.trade_date = b.trade_date;
    } else {
      if (curBar) out.push(curBar);
      curBucket = bucket;
      curBar = { ...b, ts: bucket };
    }
  }
  if (curBar) out.push(curBar);
  return out;
}

function barsToKlines(bars: Bar[], intervalMinutes = 60) {
  const stepMs = Math.max(1, intervalMinutes) * 60_000;
  return bars.map((b, idx) => {
    const openMs = b.ts * 1000;
    const nextOpenMs = idx + 1 < bars.length ? bars[idx + 1].ts * 1000 : openMs + stepMs;
    const closeMs = Math.min(nextOpenMs - 1, openMs + stepMs - 1);
    return {
      openTime: openMs,
      closeTime: Math.max(openMs + 999, closeMs),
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
}

function regexFallbackInputs(code: string): PineInputMeta[] {
  const out: PineInputMeta[] = [];
  const re =
    /(?:^|\s)(\w+)\s*=\s*input\.(int|float|bool|string|color|source|timeframe|session)\s*\(\s*([^,\n)]+)(?:\s*,\s*["']([^"']+)["'])?([^)\n]*)\)/gm;
  let match: RegExpExecArray | null;
  let idx = 0;
  while ((match = re.exec(code)) !== null) {
    const [, varId, kind, rawDef, title, rest] = match;
    let defval: unknown = rawDef.trim();
    if (kind === "int") defval = parseInt(String(defval), 10) || 0;
    else if (kind === "float") defval = parseFloat(String(defval)) || 0;
    else if (kind === "bool") defval = String(defval) === "true";
    else defval = String(defval).replace(/^["']|["']$/g, "");

    const grpMatch = /group\s*=\s*["']([^"']+)["']/.exec(rest);
    const cleanTitle = title?.trim() || varId;
    out.push({
      id: `in_${idx++}`,
      name: cleanTitle,
      title: cleanTitle,
      varId,
      type: kind,
      defval,
      group: grpMatch?.[1],
    });
  }
  return out;
}

/**
 * 解析 Pine 脚本中的所有 input.* 参数定义（含 group/options/minval/maxval/tooltip）。
 */
export function extractPineInputs(code: string): PineInputMeta[] {
  const cleanCode = preprocessPineCode(code);
  if (!cleanCode.trim()) return [];
  try {
    const ind = new Indicator(cleanCode);
    const metaList = ind.getInputsMeta();
    return metaList.map((m) => ({
      id: m.id,
      name: m.name || m.title || m.varId || m.id,
      title: m.title || m.name || m.varId || m.id,
      varId: m.varId,
      type: m.type,
      defval: m.defval,
      group: m.group,
      inline: m.inline,
      tooltip: m.tooltip,
      minval: m.minval,
      maxval: m.maxval,
      step: m.step,
      options: m.options as Array<string | number> | undefined,
    }));
  } catch {
    return regexFallbackInputs(cleanCode);
  }
}

/**
 * 将 PineTS 编译或运行时异常格式化为包含原始行号与代码上下文的诊断信息。
 */
export function formatPineError(err: unknown, code: string): PineErrorDetail {
  const rawMessage = err instanceof Error ? err.message : String(err || "Pine 脚本运行失败");
  let line: number | null = null;
  const errObj = err as { line?: unknown; loc?: { line?: unknown } } | null;
  if (errObj && typeof errObj.line === "number" && Number.isFinite(errObj.line)) {
    line = errObj.line;
  } else if (errObj?.loc && typeof errObj.loc.line === "number") {
    line = errObj.loc.line;
  } else {
    const lineMatch =
      /(?:line|行)\s*[:#]?\s*(\d+)/i.exec(rawMessage) || /\((\d+):\d+\)/.exec(rawMessage);
    if (lineMatch) {
      line = parseInt(lineMatch[1], 10);
    }
  }

  let snippet: string | undefined;
  if (line !== null && line >= 1) {
    const lines = preprocessPineCode(code).split("\n");
    if (line <= lines.length) {
      snippet = lines[line - 1].trim();
    }
  }

  const formatted =
    line !== null
      ? `第 ${line} 行错误：${rawMessage}${snippet ? `\n源码：${snippet}` : ""}`
      : rawMessage;
  return { message: formatted, line, snippet };
}

function mapPlotStyle(rawStyle?: string): PinePlotStyle {
  switch (rawStyle) {
    case "style_linebr":
      return "linebr";
    case "style_stepline":
    case "style_stepline_diamond":
      return "stepline";
    case "style_histogram":
      return "histogram";
    case "style_columns":
      return "columns";
    case "style_circles":
      return "circles";
    case "style_cross":
      return "cross";
    case "style_area":
    case "style_areabr":
      return "area";
    case "hline":
      return "hline";
    default:
      return "line";
  }
}

function mapLineStyle(raw?: string): "solid" | "dashed" | "dotted" {
  if (!raw) return "solid";
  if (raw.includes("dashed")) return "dashed";
  if (raw.includes("dotted")) return "dotted";
  return "solid";
}

function normalizeSymbolId(tickerId: string, baseSymbol: string): string {
  const clean = String(tickerId || "").trim();
  if (!clean) return baseSymbol;
  const colonIdx = clean.indexOf(":");
  return colonIdx >= 0 ? clean.slice(colonIdx + 1).trim() || baseSymbol : clean;
}

function estimateIntervalMinutes(bars: Bar[], interval: string): number {
  const mapped = mapPineTimeframeToOpenView(mapOpenViewIntervalToPine(interval));
  if (bars.length >= 2) {
    const diffMin = Math.max(1, Math.round((bars[bars.length - 1].ts - bars[bars.length - 2].ts) / 60));
    if (diffMin > 0 && diffMin <= 43200) return Math.min(mapped.minutes, diffMin);
  }
  return mapped.minutes;
}

/**
 * 构造支持 request.security 多周期预取与请求去重缓存的 PineTS 数据提供器。
 */
function createPineProvider(
  baseBars: Bar[],
  baseSymbol: string,
  baseInterval: string,
  fetchBars?: (symbol: string, interval: string) => Promise<Bar[]>
) {
  const basePineTf = mapOpenViewIntervalToPine(baseInterval).toUpperCase();
  const baseMinutes = estimateIntervalMinutes(baseBars, baseInterval);
  const marketCache = new Map<string, Promise<ReturnType<typeof barsToKlines>>>();

  return {
    configure() {
      // no-op
    },
    async getSymbolInfo(tickerId: string) {
      const cleanSym = normalizeSymbolId(tickerId, baseSymbol);
      const isCrypto = cleanSym.includes("-USD");
      return {
        current_contract: "",
        description: cleanSym,
        isin: "",
        main_tickerid: cleanSym,
        prefix: isCrypto ? "CRYPTO" : "NASDAQ",
        root: cleanSym,
        ticker: cleanSym,
        tickerid: cleanSym,
        type: isCrypto ? "crypto" : "stock",
        basecurrency: "USD",
        country: "US",
        currency: "USD",
        timezone: isCrypto ? "UTC" : "America/New_York",
        employees: 0,
        industry: "",
        sector: "",
        shareholders: 0,
        shares_outstanding_float: 0,
        shares_outstanding_total: 0,
        expiration_date: 0,
        session: isCrypto ? "24x7" : "0930-1600",
        volumetype: "base",
        mincontract: 1,
        minmove: 1,
        mintick: 0.01,
        pointvalue: 1,
        pricescale: 100,
        recommendations_buy: 0,
        recommendations_buy_strong: 0,
        recommendations_date: 0,
        recommendations_hold: 0,
        recommendations_sell: 0,
        recommendations_sell_strong: 0,
        recommendations_total: 0,
        target_price_average: 0,
        target_price_date: 0,
        target_price_estimates: 0,
        target_price_high: 0,
        target_price_low: 0,
        target_price_median: 0,
      };
    },
    async getMarketData(tickerId: string, timeframe: string) {
      const cleanSym = normalizeSymbolId(tickerId, baseSymbol);
      const tfUpper = String(timeframe || basePineTf).trim().toUpperCase();
      const cacheKey = `${cleanSym}::${tfUpper}`;
      const existing = marketCache.get(cacheKey);
      if (existing) return existing;

      const task = (async () => {
        if (cleanSym === baseSymbol && (tfUpper === basePineTf || tfUpper === baseInterval.toUpperCase())) {
          return barsToKlines(baseBars, baseMinutes);
        }

        const mapped = mapPineTimeframeToOpenView(tfUpper);
        let fetched: Bar[] = [];
        if (fetchBars) {
          try {
            fetched = await fetchBars(cleanSym, mapped.interval);
          } catch {
            fetched = [];
          }
        }

        if (fetched.length > 0) {
          if (mapped.interval === "1h" && mapped.minutes > 60) {
            fetched = aggregateBarsByMinutes(fetched, mapped.minutes);
          } else if (mapped.interval === "5m" && mapped.minutes > 5) {
            fetched = aggregateBarsByMinutes(fetched, mapped.minutes);
          }
          return barsToKlines(fetched, mapped.minutes);
        }

        if (cleanSym === baseSymbol && mapped.minutes >= baseMinutes) {
          return barsToKlines(aggregateBarsByMinutes(baseBars, mapped.minutes), mapped.minutes);
        }
        return barsToKlines(baseBars, baseMinutes);
      })();

      marketCache.set(cacheKey, task);
      return (await task).map((item) => ({ ...item }));
    },
  };
}

function getLatestDrawingArray<T>(rawPlot: unknown): T[] {
  const dataArr = (rawPlot as { data?: Array<{ value?: unknown }> } | undefined)?.data;
  if (!Array.isArray(dataArr) || dataArr.length === 0) return [];
  for (let i = dataArr.length - 1; i >= 0; i--) {
    const val = dataArr[i]?.value;
    if (Array.isArray(val)) {
      return val.filter(
        (item): item is T => Boolean(item) && !(item as { _deleted?: boolean })._deleted
      );
    }
  }
  return [];
}

/**
 * 将本地 Bar 数组转换为 PineTS 要求的 Kline 格式，支持 input 参数注入、多周期 request.security 与全图形输出解析。
 */
export async function runPineScript(
  code: string,
  bars: Bar[],
  symbol = "AAPL",
  interval = "1d",
  options?: RunPineOptions
): Promise<PineExecutionResult> {
  if (bars.length === 0) {
    throw new Error("当前图表没有可用的 K 线数据，请等待行情加载完成");
  }

  const cleanCode = preprocessPineCode(code);
  const inputMetas = extractPineInputs(cleanCode);
  const mergedInputs: Record<string, unknown> = {};
  if (options?.inputs) {
    for (const [k, v] of Object.entries(options.inputs)) {
      if (v !== undefined) mergedInputs[k] = v;
    }
  }

  let ctx;
  try {
    const pineTf = mapOpenViewIntervalToPine(interval);
    const provider = createPineProvider(bars, symbol, interval, options?.fetchBars);
    const indicator = new Indicator(cleanCode, mergedInputs);
    const engine = new PineTS(provider, symbol, pineTf);
    ctx = await engine.run(indicator);
  } catch (err) {
    const detail = formatPineError(err, cleanCode);
    throw new Error(detail.message);
  }

  const isOverlay =
    Boolean(ctx.strategy?.config?.overlay) ||
    Boolean(ctx.indicator?.overlay) ||
    /overlay\s*=\s*true/i.test(cleanCode);
  const title = String(ctx.strategy?.config?.title || ctx.indicator?.title || "Pine 自定义脚本").trim();
  const shortTitle = String(
    ctx.strategy?.config?.shorttitle || ctx.indicator?.shorttitle || title
  ).trim();

  type RawPlotEntry = {
    title?: string;
    data?: Array<{ time: number; value: unknown; options?: Record<string, unknown> }>;
    options?: Record<string, unknown>;
  };

  const rawPlots = (ctx.plots ?? {}) as Record<string, RawPlotEntry>;
  const plots: ScriptPlotSeries[] = [];
  const fills: PineFillSpec[] = [];
  const bgcolors: PineBgColorPoint[] = [];
  const barcolors: PineBarColorPoint[] = [];
  const shapes: PineShapePoint[] = [];
  const seriesByKey = new Map<string, Map<number, number>>();

  let colorIdx = 0;

  // 第一轮先收集可被 fill() 引用的数值序列并分类基础图层
  for (const [key, seriesObj] of Object.entries(rawPlots)) {
    if (key.startsWith("__") && key.endsWith("__")) continue;
    const rawData = seriesObj?.data;
    if (!Array.isArray(rawData)) continue;
    const opts = seriesObj.options ?? {};
    const rawStyle = typeof opts.style === "string" ? opts.style : "";

    if (rawStyle === "background") {
      for (const pt of rawData) {
        if (!pt.value) continue;
        const c = (pt.options?.color as string | undefined) ?? (opts.color as string | undefined);
        if (c && c !== "na") {
          bgcolors.push({ time: toSec(pt.time), color: c });
        }
      }
      continue;
    }

    if (rawStyle === "barcolor") {
      for (const pt of rawData) {
        const c = (pt.options?.color as string | undefined) ?? (pt.value as string | undefined);
        if (typeof c === "string" && c.startsWith("#")) {
          barcolors.push({ time: toSec(pt.time), color: c });
        }
      }
      continue;
    }

    if (rawStyle === "shape" || rawStyle === "char") {
      for (const pt of rawData) {
        if (!pt.value) continue;
        const ptOpts = pt.options ?? {};
        const color = String(ptOpts.color ?? opts.color ?? "#2962ff");
        const location = String(ptOpts.location ?? opts.location ?? "AboveBar");
        const shape = String(ptOpts.shape ?? opts.shape ?? (rawStyle === "char" ? "char" : "shape_triangle_up"));
        const charText = typeof ptOpts.char === "string" ? ptOpts.char : typeof opts.char === "string" ? opts.char : undefined;
        const text = String(ptOpts.text ?? opts.text ?? "");
        const textcolor = String(ptOpts.textcolor ?? opts.textcolor ?? "#ffffff");
        const size = String(ptOpts.size ?? opts.size ?? "small");
        shapes.push({
          title: key,
          time: toSec(pt.time),
          location,
          shape,
          char: charText,
          color,
          text,
          textcolor,
          size,
        });
      }
      continue;
    }

    if (rawStyle === "fill") {
      continue;
    }

    const mappedStyle = mapPlotStyle(rawStyle);
    const valMap = new Map<number, number>();
    const rawPoints: Array<{ time: number; value: number | null }> = [];
    let firstValidIdx = -1;
    let lastValidIdx = -1;

    rawData.forEach((pt, idx) => {
      const sec = toSec(pt.time);
      const isNum = typeof pt.value === "number" && Number.isFinite(pt.value);
      if (isNum) {
        valMap.set(sec, pt.value as number);
        if (firstValidIdx === -1) firstValidIdx = idx;
        lastValidIdx = idx;
      }
      rawPoints.push({ time: sec, value: isNum ? (pt.value as number) : null });
    });

    seriesByKey.set(key, valMap);
    if (seriesObj.title) {
      seriesByKey.set(seriesObj.title, valMap);
    }

    if (firstValidIdx === -1) continue;

    // 对 linebr 保留内部 null 断点以渲染 TradingView 风格的断线，非 linebr 仅保留有效数值点
    const finalPoints =
      mappedStyle === "linebr"
        ? rawPoints.slice(firstValidIdx, lastValidIdx + 1)
        : rawPoints.filter((p): p is { time: number; value: number } => p.value !== null);

    if (finalPoints.length === 0) continue;

    const plotColor =
      (typeof opts.color === "string" && opts.color) ||
      DEFAULT_PLOT_COLORS[colorIdx % DEFAULT_PLOT_COLORS.length];
    colorIdx++;

    plots.push({
      title: seriesObj.title || key,
      color: plotColor,
      pane: isOverlay || opts.overlay === true ? "main" : "sub",
      style: mappedStyle,
      lineWidth: typeof opts.linewidth === "number" ? opts.linewidth : 2,
      lineStyle: mapLineStyle(typeof opts.linestyle === "string" ? opts.linestyle : undefined),
      display: typeof opts.display === "string" ? opts.display : "all",
      data: finalPoints,
    });
  }

  // 第二轮解析 fill(plot1, plot2)
  for (const [key, seriesObj] of Object.entries(rawPlots)) {
    const opts = seriesObj?.options ?? {};
    if (opts.style !== "fill" || !Array.isArray(seriesObj.data)) continue;
    const plot1 = String(opts.plot1 ?? "");
    const plot2 = String(opts.plot2 ?? "");
    const map1 = seriesByKey.get(plot1);
    const map2 = seriesByKey.get(plot2);
    if (!map1 || !map2) continue;

    const defaultColor = typeof opts.color === "string" ? opts.color : "#2962ff26";
    const fillPoints: PineFillPoint[] = [];
    for (const pt of seriesObj.data) {
      const sec = toSec(pt.time);
      const v1 = map1.get(sec);
      const v2 = map2.get(sec);
      if (v1 === undefined || v2 === undefined) continue;
      const color = String(pt.options?.color ?? defaultColor);
      if (!color || color === "na") continue;
      fillPoints.push({
        time: sec,
        top: Math.max(v1, v2),
        bottom: Math.min(v1, v2),
        color,
      });
    }
    if (fillPoints.length > 0) {
      fills.push({
        title: seriesObj.title || key,
        plot1,
        plot2,
        color: defaultColor,
        points: fillPoints,
      });
    }
  }

  // 解析矢量图形与表格对象
  const lines = getLatestDrawingArray<PineLineDrawing>(rawPlots["__lines__"]);
  const labels = getLatestDrawingArray<PineLabelDrawing>(rawPlots["__labels__"]);
  const boxes = getLatestDrawingArray<PineBoxDrawing>(rawPlots["__boxes__"]);
  const rawTables = getLatestDrawingArray<PineTableDrawing>(rawPlots["__tables__"]);
  const tables = rawTables.filter((tbl) => {
    if (!Array.isArray(tbl.cells) || tbl.cells.length === 0) return false;
    const hasContent = tbl.cells.some((row) =>
      Array.isArray(row) && row.some((cell: PineTableCell) => Boolean(cell?.text?.trim()))
    );
    return hasContent;
  });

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
    shortTitle,
    overlay: isOverlay,
    inputMetas,
    plots,
    fills,
    bgcolors,
    barcolors,
    shapes,
    lines,
    labels,
    boxes,
    tables,
    markers,
    trades,
    equityCurve,
    metrics,
    warnings: (ctx.warnings ?? []).map((w) => w.message),
  };
}
