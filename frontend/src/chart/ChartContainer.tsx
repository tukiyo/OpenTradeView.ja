import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type MouseEventParams,
  type SeriesType,
  type Time,
} from "lightweight-charts";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAppStore } from "../store/useAppStore";
import type { Bar, DrawingPoint } from "../types/market";
import {
  calcATR,
  calcBollinger,
  calcEMA,
  calcKDJ,
  calcMACD,
  calcRSI,
  calcSMA,
  calcVWAP,
  toHeikinAshi,
} from "../utils/indicators";
import { formatPrice, formatUnixTime, formatVolume } from "../utils/time";
import { DrawingPrimitive } from "./DrawingPrimitive";
import { SessionHighlightPrimitive } from "./SessionHighlightPrimitive";

const SESSION_BADGE_MAP: Record<string, string> = {
  overnight: "夜盘",
  pre: "盘前",
  regular: "盘中",
  post: "盘后",
  maintenance: "维护",
  closed: "休市",
  "24x7": "7×24",
  futures: "期货连续",
};

export function ChartContainer() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const mainSeriesRef = useRef<ISeriesApi<SeriesType, Time> | null>(null);
  const extraSeriesRef = useRef<Array<ISeriesApi<SeriesType, Time>>>([]);
  const sessionPrimRef = useRef<SessionHighlightPrimitive>(new SessionHighlightPrimitive());
  const drawingPrimRef = useRef<DrawingPrimitive>(new DrawingPrimitive());

  const pendingTrendPointRef = useRef<DrawingPoint | null>(null);
  const draggingRef = useRef<{ id: string; anchorIndex: number } | null>(null);

  const {
    symbol,
    interval,
    bars,
    barsLoading,
    barsError,
    chartStyle,
    timezone,
    theme,
    colorScheme,
    showSessionHighlight,
    indicators,
    drawings,
    activeTool,
    selectedDrawingId,
    setSelectedDrawingId,
    addDrawing,
    updateDrawingPoints,
  } = useAppStore();

  const [hoverBar, setHoverBar] = useState<Bar | null>(null);

  const upColor = colorScheme === "intl" ? "#26a69a" : "#ef5350";
  const downColor = colorScheme === "intl" ? "#ef5350" : "#26a69a";

  const barMap = useMemo(() => {
    const map = new Map<number, Bar>();
    for (const b of bars) map.set(b.ts, b);
    return map;
  }, [bars]);

  const displayBars = useMemo(() => {
    return chartStyle === "heikin_ashi" ? toHeikinAshi(bars) : bars;
  }, [bars, chartStyle]);

  // 初始化 Chart 实例（仅销毁重建一次或随主题变化更新选项）
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: theme === "dark" ? "#131722" : "#ffffff" },
        textColor: theme === "dark" ? "#d1d4dc" : "#131722",
      },
      grid: {
        vertLines: { color: theme === "dark" ? "rgba(42, 46, 57, 0.55)" : "rgba(224, 227, 235, 0.8)" },
        horzLines: { color: theme === "dark" ? "rgba(42, 46, 57, 0.55)" : "rgba(224, 227, 235, 0.8)" },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
      },
      rightPriceScale: {
        borderColor: theme === "dark" ? "#2a2e39" : "#e0e3eb",
      },
      timeScale: {
        borderColor: theme === "dark" ? "#2a2e39" : "#e0e3eb",
        timeVisible: true,
        secondsVisible: false,
      },
    });

    chartRef.current = chart;

    const handleCrosshairMove = (param: MouseEventParams<Time>) => {
      if (param.time && typeof param.time === "number") {
        const found = barMap.get(param.time);
        if (found) setHoverBar(found);
      } else if (bars.length > 0) {
        setHoverBar(bars[bars.length - 1]);
      }

      // 若正在绘制趋势线第二锚点，动态预览虚线
      if (pendingTrendPointRef.current && param.point && mainSeriesRef.current) {
        const t = chart.timeScale().coordinateToTime(param.point.x);
        const p = mainSeriesRef.current.coordinateToPrice(param.point.y);
        if (typeof t === "number" && p !== null) {
          drawingPrimRef.current.setState(drawings, selectedDrawingId, [
            pendingTrendPointRef.current,
            { time: t, price: p },
          ]);
        }
      }
    };

    chart.subscribeCrosshairMove(handleCrosshairMove);

    return () => {
      chart.unsubscribeCrosshairMove(handleCrosshairMove);
      chart.remove();
      chartRef.current = null;
      mainSeriesRef.current = null;
      extraSeriesRef.current = [];
    };
    // 主题/barMap 订阅分离在下方更新
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 动态同步主题、十字光标格式化、时区
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    chart.applyOptions({
      layout: {
        background: { type: ColorType.Solid, color: theme === "dark" ? "#131722" : "#ffffff" },
        textColor: theme === "dark" ? "#d1d4dc" : "#131722",
      },
      grid: {
        vertLines: { color: theme === "dark" ? "rgba(42, 46, 57, 0.55)" : "rgba(224, 227, 235, 0.8)" },
        horzLines: { color: theme === "dark" ? "rgba(42, 46, 57, 0.55)" : "rgba(224, 227, 235, 0.8)" },
      },
      rightPriceScale: {
        borderColor: theme === "dark" ? "#2a2e39" : "#e0e3eb",
      },
      timeScale: {
        borderColor: theme === "dark" ? "#2a2e39" : "#e0e3eb",
        timeVisible: !["1d", "1wk", "1mo"].includes(interval),
      },
      localization: {
        timeFormatter: (time: Time) => {
          if (typeof time === "number") return formatUnixTime(time, timezone, true);
          return String(time);
        },
      },
    });
  }, [theme, timezone, interval]);

  // 挂载/重建主图 Series + 叠加指标 + 多 Pane 副图
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    // 清理旧 series
    for (const s of extraSeriesRef.current) {
      try {
        chart.removeSeries(s);
      } catch {
        // ignore already removed
      }
    }
    extraSeriesRef.current = [];

    if (mainSeriesRef.current) {
      try {
        mainSeriesRef.current.detachPrimitive(sessionPrimRef.current);
        mainSeriesRef.current.detachPrimitive(drawingPrimRef.current);
        chart.removeSeries(mainSeriesRef.current);
      } catch {
        // ignore
      }
      mainSeriesRef.current = null;
    }

    // 1. 添加主图 Series (paneIndex = 0)
    let mainSeries: ISeriesApi<SeriesType, Time>;
    if (chartStyle === "line") {
      mainSeries = chart.addSeries(LineSeries, { color: "#2962ff", lineWidth: 2 }, 0);
      mainSeries.setData(displayBars.map((b) => ({ time: b.ts as Time, value: b.close })));
    } else if (chartStyle === "area") {
      mainSeries = chart.addSeries(
        AreaSeries,
        {
          lineColor: "#2962ff",
          topColor: "rgba(41, 98, 255, 0.35)",
          bottomColor: "rgba(41, 98, 255, 0.02)",
          lineWidth: 2,
        },
        0
      );
      mainSeries.setData(displayBars.map((b) => ({ time: b.ts as Time, value: b.close })));
    } else {
      const isHollow = chartStyle === "hollow";
      mainSeries = chart.addSeries(
        CandlestickSeries,
        {
          upColor: isHollow ? "transparent" : upColor,
          downColor,
          borderUpColor: upColor,
          borderDownColor: downColor,
          wickUpColor: upColor,
          wickDownColor: downColor,
        },
        0
      );
      mainSeries.setData(
        displayBars.map((b) => ({
          time: b.ts as Time,
          open: b.open,
          high: b.high,
          low: b.low,
          close: b.close,
        }))
      );
    }

    mainSeries.attachPrimitive(sessionPrimRef.current);
    mainSeries.attachPrimitive(drawingPrimRef.current);
    mainSeriesRef.current = mainSeries;

    sessionPrimRef.current.setData(bars, showSessionHighlight);
    drawingPrimRef.current.setState(drawings, selectedDrawingId, []);

    const added: Array<ISeriesApi<SeriesType, Time>> = [];
    const visibleIndicators = indicators.filter((i) => i.visible);

    // 2. 主图叠加指标 (paneIndex = 0)
    for (const ind of visibleIndicators.filter((i) => i.pane === "main")) {
      if (ind.kind === "MA") {
        const colors = ["#f59e0b", "#38bdf8", "#a855f7", "#ec4899"];
        const periods = Object.values(ind.params);
        periods.forEach((p, idx) => {
          const s = chart.addSeries(LineSeries, { color: colors[idx % colors.length], lineWidth: 1, priceLineVisible: false }, 0);
          s.setData(calcSMA(bars, p).map((pt) => ({ time: pt.time as Time, value: pt.value })));
          added.push(s);
        });
      } else if (ind.kind === "EMA") {
        const colors = ["#22c55e", "#eab308", "#f97316"];
        Object.values(ind.params).forEach((p, idx) => {
          const s = chart.addSeries(LineSeries, { color: colors[idx % colors.length], lineWidth: 1, priceLineVisible: false }, 0);
          s.setData(calcEMA(bars, p).map((pt) => ({ time: pt.time as Time, value: pt.value })));
          added.push(s);
        });
      } else if (ind.kind === "BOLL") {
        const boll = calcBollinger(bars, ind.params.period ?? 20, ind.params.mult ?? 2);
        const sU = chart.addSeries(LineSeries, { color: "#06b6d4", lineWidth: 1, priceLineVisible: false }, 0);
        const sM = chart.addSeries(LineSeries, { color: "#f59e0b", lineWidth: 1, priceLineVisible: false }, 0);
        const sL = chart.addSeries(LineSeries, { color: "#06b6d4", lineWidth: 1, priceLineVisible: false }, 0);
        sU.setData(boll.upper.map((pt) => ({ time: pt.time as Time, value: pt.value })));
        sM.setData(boll.middle.map((pt) => ({ time: pt.time as Time, value: pt.value })));
        sL.setData(boll.lower.map((pt) => ({ time: pt.time as Time, value: pt.value })));
        added.push(sU, sM, sL);
      } else if (ind.kind === "VWAP") {
        const s = chart.addSeries(LineSeries, { color: "#eab308", lineWidth: 2, priceLineVisible: false }, 0);
        s.setData(calcVWAP(bars).map((pt) => ({ time: pt.time as Time, value: pt.value })));
        added.push(s);
      }
    }

    // 3. 副图独立 Pane (paneIndex = 1, 2, ...)
    let nextPane = 1;
    for (const ind of visibleIndicators.filter((i) => i.pane === "sub")) {
      const paneIndex = nextPane++;
      if (ind.kind === "VOL") {
        const s = chart.addSeries(
          HistogramSeries,
          { priceFormat: { type: "volume" }, priceLineVisible: false },
          paneIndex
        );
        s.setData(
          bars.map((b) => ({
            time: b.ts as Time,
            value: b.volume,
            color: b.close >= b.open ? `${upColor}99` : `${downColor}99`,
          }))
        );
        added.push(s);
      } else if (ind.kind === "MACD") {
        const macd = calcMACD(bars, ind.params.fast ?? 12, ind.params.slow ?? 26, ind.params.signal ?? 9);
        const hist = chart.addSeries(HistogramSeries, { priceLineVisible: false }, paneIndex);
        hist.setData(
          macd.hist.map((pt) => ({
            time: pt.time as Time,
            value: pt.value,
            color: pt.value >= 0 ? `${upColor}aa` : `${downColor}aa`,
          }))
        );
        const dif = chart.addSeries(LineSeries, { color: "#38bdf8", lineWidth: 1, priceLineVisible: false }, paneIndex);
        dif.setData(macd.dif.map((pt) => ({ time: pt.time as Time, value: pt.value })));
        const dea = chart.addSeries(LineSeries, { color: "#f59e0b", lineWidth: 1, priceLineVisible: false }, paneIndex);
        dea.setData(macd.dea.map((pt) => ({ time: pt.time as Time, value: pt.value })));
        added.push(hist, dif, dea);
      } else if (ind.kind === "RSI") {
        const rsi = calcRSI(bars, ind.params.period ?? 14);
        const s = chart.addSeries(LineSeries, { color: "#a855f7", lineWidth: 2, priceLineVisible: false }, paneIndex);
        s.setData(rsi.map((pt) => ({ time: pt.time as Time, value: pt.value })));
        added.push(s);
      } else if (ind.kind === "KDJ") {
        const kdj = calcKDJ(bars, ind.params.n ?? 9, ind.params.m1 ?? 3, ind.params.m2 ?? 3);
        const sk = chart.addSeries(LineSeries, { color: "#facc15", lineWidth: 1, priceLineVisible: false }, paneIndex);
        const sd = chart.addSeries(LineSeries, { color: "#38bdf8", lineWidth: 1, priceLineVisible: false }, paneIndex);
        const sj = chart.addSeries(LineSeries, { color: "#ec4899", lineWidth: 1, priceLineVisible: false }, paneIndex);
        sk.setData(kdj.k.map((pt) => ({ time: pt.time as Time, value: pt.value })));
        sd.setData(kdj.d.map((pt) => ({ time: pt.time as Time, value: pt.value })));
        sj.setData(kdj.j.map((pt) => ({ time: pt.time as Time, value: pt.value })));
        added.push(sk, sd, sj);
      } else if (ind.kind === "ATR") {
        const atr = calcATR(bars, ind.params.period ?? 14);
        const s = chart.addSeries(LineSeries, { color: "#f97316", lineWidth: 2, priceLineVisible: false }, paneIndex);
        s.setData(atr.map((pt) => ({ time: pt.time as Time, value: pt.value })));
        added.push(s);
      }

      // 控制副图高度紧凑比例
      const panes = chart.panes();
      if (panes[paneIndex]) {
        panes[paneIndex].setHeight(110);
      }
    }

    extraSeriesRef.current = added;
    if (bars.length > 0) {
      setHoverBar(bars[bars.length - 1]);
    } else {
      setHoverBar(null);
    }
  }, [displayBars, bars, chartStyle, indicators, upColor, downColor, showSessionHighlight, drawings, selectedDrawingId]);

  // 同步时段着色与画线状态
  useEffect(() => {
    sessionPrimRef.current.setData(bars, showSessionHighlight);
  }, [bars, showSessionHighlight]);

  useEffect(() => {
    drawingPrimRef.current.setState(drawings, selectedDrawingId, []);
  }, [drawings, selectedDrawingId]);

  // 监听十字光标事件关联新 barMap
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const handler = (param: MouseEventParams<Time>) => {
      if (param.time && typeof param.time === "number") {
        const found = barMap.get(param.time);
        if (found) setHoverBar(found);
      } else if (bars.length > 0) {
        setHoverBar(bars[bars.length - 1]);
      }
      if (pendingTrendPointRef.current && param.point && mainSeriesRef.current) {
        const t = chart.timeScale().coordinateToTime(param.point.x);
        const p = mainSeriesRef.current.coordinateToPrice(param.point.y);
        if (typeof t === "number" && p !== null) {
          drawingPrimRef.current.setState(drawings, selectedDrawingId, [
            pendingTrendPointRef.current,
            { time: t, price: p },
          ]);
        }
      }
    };
    chart.subscribeCrosshairMove(handler);
    return () => chart.unsubscribeCrosshairMove(handler);
  }, [barMap, bars, drawings, selectedDrawingId]);

  // 处理鼠标点击画线、选中、拖拽锚点
  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const chart = chartRef.current;
    const series = mainSeriesRef.current;
    const el = containerRef.current;
    if (!chart || !series || !el) return;

    const rect = el.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const timeVal = chart.timeScale().coordinateToTime(x);
    const priceVal = series.coordinateToPrice(y);

    if (activeTool === "horizontal_line") {
      if (priceVal === null) return;
      const fallbackTime = bars.length > 0 ? bars[bars.length - 1].ts : Math.floor(Date.now() / 1000);
      const t = typeof timeVal === "number" ? timeVal : fallbackTime;
      void addDrawing("horizontal_line", [{ time: t, price: priceVal }]);
      return;
    }

    if (activeTool === "trend_line") {
      if (typeof timeVal !== "number" || priceVal === null) return;
      if (!pendingTrendPointRef.current) {
        pendingTrendPointRef.current = { time: timeVal, price: priceVal };
      } else {
        const p1 = pendingTrendPointRef.current;
        pendingTrendPointRef.current = null;
        void addDrawing("trend_line", [p1, { time: timeVal, price: priceVal }]);
      }
      return;
    }

    // 十字光标模式下检查是否命中既有画线
    const hit = drawingPrimRef.current.hitTestDrawing(x, y);
    if (hit) {
      setSelectedDrawingId(hit.id);
      if (hit.anchorIndex !== null) {
        draggingRef.current = { id: hit.id, anchorIndex: hit.anchorIndex };
        chart.applyOptions({ handleScroll: false, handleScale: false });
      }
    } else {
      setSelectedDrawingId(null);
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const drag = draggingRef.current;
    const chart = chartRef.current;
    const series = mainSeriesRef.current;
    const el = containerRef.current;
    if (!drag || !chart || !series || !el) return;

    const rect = el.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const t = chart.timeScale().coordinateToTime(x);
    const p = series.coordinateToPrice(y);
    if (p === null) return;

    const target = drawings.find((d) => d.id === drag.id);
    if (!target) return;
    const nextPoints = target.points.map((pt, idx) =>
      idx === drag.anchorIndex ? { time: typeof t === "number" ? t : pt.time, price: p } : pt
    );
    drawingPrimRef.current.setState(
      drawings.map((d) => (d.id === drag.id ? { ...d, points: nextPoints } : d)),
      selectedDrawingId,
      []
    );
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLDivElement>) => {
    const drag = draggingRef.current;
    const chart = chartRef.current;
    const series = mainSeriesRef.current;
    const el = containerRef.current;
    if (!drag || !chart || !series || !el) return;

    draggingRef.current = null;
    chart.applyOptions({ handleScroll: true, handleScale: true });

    const rect = el.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const t = chart.timeScale().coordinateToTime(x);
    const p = series.coordinateToPrice(y);
    if (p === null) return;

    const target = drawings.find((d) => d.id === drag.id);
    if (!target) return;
    const nextPoints = target.points.map((pt, idx) =>
      idx === drag.anchorIndex ? { time: typeof t === "number" ? t : pt.time, price: p } : pt
    );
    void updateDrawingPoints(drag.id, nextPoints);
  };

  const changePct = hoverBar && hoverBar.open > 0 ? ((hoverBar.close - hoverBar.open) / hoverBar.open) * 100 : 0;
  const isHoverUp = hoverBar ? hoverBar.close >= hoverBar.open : true;

  return (
    <div
      className="relative flex-1 min-w-0 h-full overflow-hidden bg-[var(--tv-bg)]"
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
    >
      {/* TradingView 左上角悬浮 OHLCV & 时段读数条 */}
      <div className="pointer-events-none absolute top-2 left-3 z-20 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs bg-[var(--tv-bg)]/70 backdrop-blur-[2px] px-2 py-1 rounded">
        <span className="font-bold text-[var(--tv-text)]">{symbol}</span>
        <span className="text-[var(--tv-text-muted)]">{interval}</span>
        {hoverBar && (
          <>
            <span className="px-1.5 py-0.2 rounded bg-[var(--tv-panel)] border border-[var(--tv-border)] text-[10px] text-[var(--tv-text-muted)]">
              {SESSION_BADGE_MAP[hoverBar.session] ?? hoverBar.session}
            </span>
            <span className="font-mono text-[11px]">
              开 <span className={isHoverUp ? "text-[#26a69a]" : "text-[#ef5350]"}>{formatPrice(hoverBar.open)}</span>
            </span>
            <span className="font-mono text-[11px]">
              高 <span className={isHoverUp ? "text-[#26a69a]" : "text-[#ef5350]"}>{formatPrice(hoverBar.high)}</span>
            </span>
            <span className="font-mono text-[11px]">
              低 <span className={isHoverUp ? "text-[#26a69a]" : "text-[#ef5350]"}>{formatPrice(hoverBar.low)}</span>
            </span>
            <span className="font-mono text-[11px]">
              收 <span className={isHoverUp ? "text-[#26a69a]" : "text-[#ef5350]"}>{formatPrice(hoverBar.close)}</span>
            </span>
            <span className={`font-mono text-[11px] ${isHoverUp ? "text-[#26a69a]" : "text-[#ef5350]"}`}>
              ({changePct >= 0 ? "+" : ""}
              {changePct.toFixed(2)}%)
            </span>
            <span className="font-mono text-[11px] text-[var(--tv-text-muted)]">量 {formatVolume(hoverBar.volume)}</span>
          </>
        )}
      </div>

      {/* 画线模式提示条 */}
      {activeTool !== "crosshair" && (
        <div className="pointer-events-none absolute top-11 left-3 z-20 px-2.5 py-1 rounded bg-[#2962ff]/90 text-white text-[11px] shadow">
          {activeTool === "horizontal_line"
            ? "点击图表任意价格位置绘制水平线（按 Esc 取消）"
            : "依次点击两个锚点绘制趋势线（按 Esc 取消）"}
        </div>
      )}

      {/* 加载或错误浮层 */}
      {barsLoading && bars.length === 0 && (
        <div className="absolute inset-0 z-10 flex items-center justify-center text-xs text-[var(--tv-text-muted)]">
          正在从本地缓存与 Yahoo Finance 拉取 {symbol} ({interval}) 行情...
        </div>
      )}
      {barsError && bars.length === 0 && (
        <div className="absolute inset-0 z-10 flex items-center justify-center text-xs text-[#ef5350]">
          {barsError}
        </div>
      )}

      <div ref={containerRef} className="w-full h-full" />
    </div>
  );
}
