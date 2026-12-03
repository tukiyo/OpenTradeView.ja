import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  LineType,
  PriceScaleMode,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type MouseEventParams,
  type SeriesMarker,
  type SeriesType,
  type Time,
} from "lightweight-charts";
import { Eye, EyeOff, RotateCcw, Settings, Upload, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { PineTableOverlay } from "../components/PineTableOverlay";
import { useAppStore } from "../store/useAppStore";
import type { Bar, DrawingPoint, PersistableDrawingTool } from "../types/market";
import { DRAWING_TOOL_LABELS, getRequiredPoints, snapToBar } from "../utils/drawingMath";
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
import { sliceReplayBars } from "../utils/replayEngine";
import { computeBarCountdown, formatBarVolume, formatPrice, formatUnixTime, isVolumeUnavailable } from "../utils/time";
import { chartSyncBus } from "./chartSyncBus";
import { DrawingPrimitive } from "./DrawingPrimitive";
import { PineDrawingPrimitive } from "./PineDrawingPrimitive";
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

interface ChartContainerProps {
  paneId: string;
}

export function ChartContainer({ paneId }: ChartContainerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const mainSeriesRef = useRef<ISeriesApi<SeriesType, Time> | null>(null);
  const markersPluginRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const extraSeriesRef = useRef<Array<ISeriesApi<SeriesType, Time>>>([]);
  const sessionPrimRef = useRef<SessionHighlightPrimitive>(new SessionHighlightPrimitive());
  const drawingPrimRef = useRef<DrawingPrimitive>(new DrawingPrimitive());
  const pinePrimRef = useRef<PineDrawingPrimitive>(new PineDrawingPrimitive());

  const draftPointsRef = useRef<DrawingPoint[]>([]);
  const measurePointsRef = useRef<DrawingPoint[]>([]);
  const activePointersRef = useRef<Set<number>>(new Set());
  const draggingRef = useRef<{
    id: string;
    pointerId: number;
    anchorIndex: number | null;
    startPoint: DrawingPoint;
    origPoints: DrawingPoint[];
  } | null>(null);
  const freehandRef = useRef<{
    pointerId: number;
    tool: "brush" | "highlighter";
    points: DrawingPoint[];
    lastX: number;
    lastY: number;
  } | null>(null);
  const zoomBoxRef = useRef<{
    pointerId: number;
    startPt: DrawingPoint;
    curPt: DrawingPoint;
    startX: number;
    startY: number;
  } | null>(null);

  const pane = useAppStore((s) => s.panes.find((p) => p.id === paneId) ?? s.panes[0]);
  const activePaneId = useAppStore((s) => s.activePaneId);
  const splitMode = useAppStore((s) => s.splitMode);
  const syncOptions = useAppStore((s) => s.syncOptions);
  const timezone = useAppStore((s) => s.timezone);
  const theme = useAppStore((s) => s.theme);
  const colorScheme = useAppStore((s) => s.colorScheme);
  const showSessionHighlight = useAppStore((s) => s.showSessionHighlight);
  const activeTool = useAppStore((s) => s.activeTool);
  const magnetMode = useAppStore((s) => s.magnetMode);
  const stayInDrawingMode = useAppStore((s) => s.stayInDrawingMode);
  const allDrawingsLocked = useAppStore((s) => s.allDrawingsLocked);
  const allDrawingsVisible = useAppStore((s) => s.allDrawingsVisible);
  const visibilityLayers = useAppStore((s) => s.visibilityLayers);
  const selectedDrawingId = useAppStore((s) => s.selectedDrawingId);
  const showEventMarkers = useAppStore((s) => s.showEventMarkers);
  const eventsBySymbol = useAppStore((s) => s.eventsBySymbol);
  const replay = useAppStore((s) => s.replay);
  const mountedScripts = useAppStore((s) => s.mountedScripts);
  const chartSettings = useAppStore((s) => s.chartSettings);
  const compareSymbols = useAppStore((s) => s.compareSymbols);
  const removeCompareSymbol = useAppStore((s) => s.removeCompareSymbol);
  const paperSnapshot = useAppStore((s) => s.paperSnapshot);
  const quotes = useAppStore((s) => s.quotes);
  const placePaperOrder = useAppStore((s) => s.placePaperOrder);
  const closePaperPosition = useAppStore((s) => s.closePaperPosition);
  const screenshotRequest = useAppStore((s) => s.screenshotRequest);
  const showToast = useAppStore((s) => s.showToast);
  const toggleMountedScriptVisible = useAppStore((s) => s.toggleMountedScriptVisible);
  const unmountScript = useAppStore((s) => s.unmountScript);
  const setEditingInputsScriptId = useAppStore((s) => s.setEditingInputsScriptId);
  const importPineFromFile = useAppStore((s) => s.importPineFromFile);

  const setActivePane = useAppStore((s) => s.setActivePane);
  const setActiveTool = useAppStore((s) => s.setActiveTool);
  const setSelectedDrawingId = useAppStore((s) => s.setSelectedDrawingId);
  const addDrawing = useAppStore((s) => s.addDrawing);
  const updateDrawing = useAppStore((s) => s.updateDrawing);
  const enterReplayAtIndex = useAppStore((s) => s.enterReplayAtIndex);
  const exitReplay = useAppStore((s) => s.exitReplay);
  const loadOlderPaneBars = useAppStore((s) => s.loadOlderPaneBars);

  const paperPriceLinesRef = useRef<IPriceLine[]>([]);
  const lastScreenshotIdRef = useRef<number>(0);
  const seriesStructKeyRef = useRef<string>("");
  const lastBarCountRef = useRef<number>(0);
  const lastBarTsRef = useRef<number | null>(null);
  const prevHistoryKeyRef = useRef<string>("");
  const prevFirstTsRef = useRef<number | null>(null);
  const prevTotalCountRef = useRef<number>(0);
  const olderLoadAtRef = useRef<number>(0);
  const builtinUpdatersRef = useRef<Array<(nextBars: Bar[], lastBar: Bar) => void>>([]);

  const [hoverBar, setHoverBar] = useState<Bar | null>(null);
  const [draftCount, setDraftCount] = useState(0);
  const [fileDropActive, setFileDropActive] = useState(false);
  const [isBoxZoomed, setIsBoxZoomed] = useState(false);
  const [quickQty, setQuickQty] = useState("10");
  const [countdownText, setCountdownText] = useState<string | null>(null);

  const isPaneActive = activePaneId === paneId;
  const { symbol, interval, bars: rawBars, barsLoading, loadingOlderBars, hasMoreHistory, barsError, chartStyle, indicators, drawings } = pane;
  const isReplayPane = replay.active && replay.paneId === paneId && replay.cutoffIndex !== null;
  const bars = useMemo(
    () => (isReplayPane && replay.cutoffIndex !== null ? sliceReplayBars(rawBars, replay.cutoffIndex) : rawBars),
    [rawBars, isReplayPane, replay.cutoffIndex]
  );
  const upColor = chartSettings.customUpColor || (colorScheme === "intl" ? "#26a69a" : "#ef5350");
  const downColor = chartSettings.customDownColor || (colorScheme === "intl" ? "#ef5350" : "#26a69a");

  const barMap = useMemo(() => {
    const map = new Map<number, Bar>();
    for (const b of bars) map.set(b.ts, b);
    return map;
  }, [bars]);

  const displayBars = useMemo(() => {
    return chartStyle === "heikin_ashi" ? toHeikinAshi(bars) : bars;
  }, [bars, chartStyle]);

  // 用 Ref 存储最新事件依赖状态，防止十字光标/时间范围监听频繁解绑
  const liveStateRef = useRef({
    barMap,
    bars,
    drawings,
    selectedDrawingId,
    allDrawingsVisible,
    activeTool,
    magnetMode,
    syncOptions,
    isPaneActive,
    isReplayPane,
    loadingOlderBars: Boolean(loadingOlderBars),
    hasMoreHistory: hasMoreHistory ?? true,
  });
  liveStateRef.current = {
    barMap,
    bars,
    drawings,
    selectedDrawingId,
    allDrawingsVisible,
    activeTool,
    magnetMode,
    syncOptions,
    isPaneActive,
    isReplayPane,
    loadingOlderBars: Boolean(loadingOlderBars),
    hasMoreHistory: hasMoreHistory ?? true,
  };

  // 工具切换时清空未完成的草稿点
  useEffect(() => {
    draftPointsRef.current = [];
    measurePointsRef.current = [];
    setDraftCount(0);
    drawingPrimRef.current.setState({
      drawings: liveStateRef.current.drawings,
      bars: liveStateRef.current.bars,
      selectedId: liveStateRef.current.selectedDrawingId,
      allVisible: liveStateRef.current.allDrawingsVisible,
      draftTool: activeTool,
      draftPoints: [],
      measurePoints: [],
    });
  }, [activeTool, paneId]);

  // 全局 Enter 键完成折线路径 (path) 绘制
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Enter" && liveStateRef.current.isPaneActive && liveStateRef.current.activeTool === "path") {
        if (draftPointsRef.current.length >= 2) {
          const pts = [...draftPointsRef.current];
          draftPointsRef.current = [];
          setDraftCount(0);
          void addDrawing(paneId, "path", pts);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [addDrawing, paneId]);

  // 1. 初始化 Chart 实例 & 注册同步总线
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
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: theme === "dark" ? "#2a2e39" : "#e0e3eb" },
      timeScale: {
        borderColor: theme === "dark" ? "#2a2e39" : "#e0e3eb",
        timeVisible: true,
        secondsVisible: false,
      },
    });

    chartRef.current = chart;
    chartSyncBus.register(paneId, chart, null);

    const handleCrosshairMove = (param: MouseEventParams<Time>) => {
      const st = liveStateRef.current;
      if (param.time && typeof param.time === "number") {
        const found = st.barMap.get(param.time);
        if (found) {
          setHoverBar(found);
          if (st.isPaneActive) {
            useAppStore.getState().setActiveHoverTs(found.ts);
          }
        }
      } else if (st.bars.length > 0) {
        const latest = st.bars[st.bars.length - 1];
        setHoverBar(latest);
        if (st.isPaneActive) {
          useAppStore.getState().setActiveHoverTs(latest.ts);
        }
      }

      // 仅由直接操作鼠标的分屏对外广播十字光标
      if (st.syncOptions.crosshair && param.point && mainSeriesRef.current) {
        const hoverPrice = mainSeriesRef.current.coordinateToPrice(param.point.y);
        if (param.time !== undefined && hoverPrice !== null) {
          chartSyncBus.broadcastCrosshair(paneId, param.time, hoverPrice);
        }
      } else if (st.syncOptions.crosshair && !param.point) {
        chartSyncBus.broadcastCrosshair(paneId, undefined, undefined);
      }

      // 绘制草稿预览或标尺预览
      if (st.isPaneActive && param.point && mainSeriesRef.current) {
        const rawT = chart.timeScale().coordinateToTime(param.point.x);
        const rawP = mainSeriesRef.current.coordinateToPrice(param.point.y);
        if (typeof rawT === "number" && rawP !== null) {
          const snapped = snapToBar(
            st.bars,
            rawT,
            rawP,
            st.magnetMode,
            (p) => mainSeriesRef.current?.priceToCoordinate(p) ?? null,
            param.point.y
          );
          if (st.activeTool === "measure" && measurePointsRef.current.length === 1) {
            drawingPrimRef.current.setState({
              drawings: st.drawings,
              bars: st.bars,
              selectedId: st.selectedDrawingId,
              allVisible: st.allDrawingsVisible,
              draftTool: st.activeTool,
              measurePoints: [measurePointsRef.current[0], snapped],
            });
          } else if (draftPointsRef.current.length > 0) {
            drawingPrimRef.current.setState({
              drawings: st.drawings,
              bars: st.bars,
              selectedId: st.selectedDrawingId,
              allVisible: st.allDrawingsVisible,
              draftTool: st.activeTool,
              draftPoints: [...draftPointsRef.current, snapped],
            });
          }
        }
      }
    };

    const handleVisibleTimeRange = (range: { from: Time; to: Time } | null) => {
      if (liveStateRef.current.syncOptions.timeRange) {
        chartSyncBus.broadcastVisibleRange(paneId, range);
      }
    };

    const handleVisibleLogicalRange = (range: { from: number; to: number } | null) => {
      const st = liveStateRef.current;
      if (!range || range.from >= 60) return;
      if (st.isReplayPane || !st.hasMoreHistory || st.loadingOlderBars || st.bars.length === 0) return;
      const nowMs = Date.now();
      if (nowMs - olderLoadAtRef.current < 600) return;
      olderLoadAtRef.current = nowMs;
      void loadOlderPaneBars(paneId);
    };

    chart.subscribeCrosshairMove(handleCrosshairMove);
    chart.timeScale().subscribeVisibleTimeRangeChange(handleVisibleTimeRange);
    chart.timeScale().subscribeVisibleLogicalRangeChange(handleVisibleLogicalRange);

    return () => {
      chart.unsubscribeCrosshairMove(handleCrosshairMove);
      chart.timeScale().unsubscribeVisibleTimeRangeChange(handleVisibleTimeRange);
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(handleVisibleLogicalRange);
      chartSyncBus.unregister(paneId);
      chart.remove();
      chartRef.current = null;
      mainSeriesRef.current = null;
      extraSeriesRef.current = [];
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paneId]);

  // 2. 动态同步主题、价格轴模式、网格、十字光标与时间轴格式
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const gridColor = theme === "dark" ? "rgba(42, 46, 57, 0.55)" : "rgba(224, 227, 235, 0.8)";
    const scaleMode =
      chartSettings.priceScaleMode === "logarithmic"
        ? PriceScaleMode.Logarithmic
        : chartSettings.priceScaleMode === "percentage"
          ? PriceScaleMode.Percentage
          : PriceScaleMode.Normal;
    const crossLineStyle =
      chartSettings.crosshairStyle === "solid" ? LineStyle.Solid : LineStyle.Dashed;

    chart.applyOptions({
      layout: {
        background: { type: ColorType.Solid, color: theme === "dark" ? "#131722" : "#ffffff" },
        textColor: theme === "dark" ? "#d1d4dc" : "#131722",
      },
      grid: {
        vertLines: {
          color: gridColor,
          visible: chartSettings.gridMode === "both",
        },
        horzLines: {
          color: gridColor,
          visible: chartSettings.gridMode !== "none",
        },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { style: crossLineStyle },
        horzLine: { style: crossLineStyle },
      },
      rightPriceScale: {
        borderColor: theme === "dark" ? "#2a2e39" : "#e0e3eb",
        mode: scaleMode,
        invertScale: chartSettings.invertScale,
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
  }, [theme, timezone, interval, chartSettings]);

  // 2b. K 线收盘倒计时刷新
  useEffect(() => {
    if (!isPaneActive || !chartSettings.showBarCountdown) {
      setCountdownText(null);
      return;
    }
    const tick = () => setCountdownText(computeBarCountdown(interval, Date.now()));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [isPaneActive, interval, chartSettings.showBarCountdown]);

  // 2c. 响应高清 PNG 快照截图导出/复制请求
  useEffect(() => {
    if (!isPaneActive || !screenshotRequest || screenshotRequest.id === lastScreenshotIdRef.current) {
      return;
    }
    lastScreenshotIdRef.current = screenshotRequest.id;
    const chart = chartRef.current;
    if (!chart) return;
    try {
      const rawCanvas = chart.takeScreenshot();
      const out = document.createElement("canvas");
      const headerH = 38;
      out.width = rawCanvas.width;
      out.height = rawCanvas.height + headerH;
      const c2d = out.getContext("2d");
      if (!c2d) return;
      c2d.fillStyle = theme === "dark" ? "#131722" : "#ffffff";
      c2d.fillRect(0, 0, out.width, out.height);
      c2d.fillStyle = theme === "dark" ? "#1e222d" : "#f1f5f9";
      c2d.fillRect(0, 0, out.width, headerH);
      c2d.fillStyle = theme === "dark" ? "#e2e8f0" : "#0f172a";
      c2d.font = "bold 14px -apple-system, BlinkMacSystemFont, sans-serif";
      const lastClose = bars.length > 0 ? formatPrice(bars[bars.length - 1].close) : "--";
      c2d.fillText(`OpenView · ${symbol} (${interval})  最新 ${lastClose}`, 14, 24);
      c2d.fillStyle = "#64748b";
      c2d.font = "12px ui-monospace, SFMono-Regular, monospace";
      const tsStr = new Date().toLocaleString("zh-CN");
      c2d.fillText(tsStr, Math.max(16, out.width - 185), 23);
      c2d.drawImage(rawCanvas, 0, headerH);

      if (screenshotRequest.mode === "copy" && navigator.clipboard && typeof ClipboardItem !== "undefined") {
        out.toBlob(async (blob) => {
          if (!blob) return;
          try {
            await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
            showToast("图表高清快照已复制到剪贴板");
          } catch {
            const link = document.createElement("a");
            link.download = `openview_${symbol}_${interval}_${Date.now()}.png`;
            link.href = out.toDataURL("image/png");
            link.click();
            showToast("剪贴板受限，已自动下载 PNG 截图");
          }
        }, "image/png");
      } else {
        const link = document.createElement("a");
        link.download = `openview_${symbol}_${interval}_${Date.now()}.png`;
        link.href = out.toDataURL("image/png");
        link.click();
        showToast("已导出高清 PNG 截图");
      }
    } catch {
      showToast("图表截图导出失败");
    }
  }, [isPaneActive, screenshotRequest, symbol, interval, bars, theme, showToast]);

  // 3. 数据/图表类型/指标变更时渲染 Series：尾部实时跳动走增量 update()，结构变化时全量重建
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    const prevLogicalRange = chart.timeScale().getVisibleLogicalRange();
    const historyKey = `${symbol}:${interval}`;
    const isPrependedHistory =
      prevHistoryKeyRef.current === historyKey &&
      prevFirstTsRef.current !== null &&
      bars.length > prevTotalCountRef.current &&
      bars.length > 0 &&
      bars[0].ts < prevFirstTsRef.current;
    const prependedCount = isPrependedHistory ? bars.length - prevTotalCountRef.current : 0;

    const barColorMap = new Map<number, string>();
    if (isPaneActive && visibilityLayers.scriptsAndPositions) {
      for (const sc of mountedScripts) {
        if (!sc.visible) continue;
        for (const bc of sc.barcolors) {
          barColorMap.set(bc.time, bc.color);
        }
      }
    }

    const structKey = JSON.stringify({
      symbol,
      interval,
      chartStyle,
      upColor,
      downColor,
      splitMode,
      isPaneActive,
      isReplayPane,
      replayCutoff: isReplayPane ? replay.cutoffIndex : null,
      firstTs: bars[0]?.ts ?? null,
      indicators: indicators.map((i) => ({
        id: i.id,
        kind: i.kind,
        pane: i.pane,
        visible: i.visible,
        params: i.params,
      })),
      mountedScripts: mountedScripts.map((sc) => ({
        id: sc.id,
        visible: sc.visible,
        plots: sc.plots.length,
        bc: sc.barcolors.length,
      })),
      visibilityLayers,
      compareSymbols: compareSymbols.map((c) => `${c.symbol}:${c.color}:${c.bars.length}`),
    });

    const prevCount = lastBarCountRef.current;
    const prevLastTs = lastBarTsRef.current;
    const lastBar = bars.length > 0 ? bars[bars.length - 1] : null;
    const lastDisplayBar = displayBars.length > 0 ? displayBars[displayBars.length - 1] : null;
    const canIncremental =
      mainSeriesRef.current !== null &&
      seriesStructKeyRef.current === structKey &&
      chartStyle !== "heikin_ashi" &&
      lastBar !== null &&
      lastDisplayBar !== null &&
      prevCount > 0 &&
      prevLastTs !== null &&
      (bars.length === prevCount || bars.length === prevCount + 1) &&
      lastBar.ts >= prevLastTs &&
      !barColorMap.has(lastBar.ts);

    if (canIncremental) {
      try {
        const series = mainSeriesRef.current!;
        if (chartStyle === "line" || chartStyle === "area") {
          (series as ISeriesApi<"Line" | "Area", Time>).update({
            time: lastDisplayBar.ts as Time,
            value: lastDisplayBar.close,
          });
        } else {
          (series as ISeriesApi<"Candlestick", Time>).update({
            time: lastDisplayBar.ts as Time,
            open: lastDisplayBar.open,
            high: lastDisplayBar.high,
            low: lastDisplayBar.low,
            close: lastDisplayBar.close,
          });
        }
        for (const updater of builtinUpdatersRef.current) {
          updater(bars, lastBar);
        }
        lastBarCountRef.current = bars.length;
        lastBarTsRef.current = lastBar.ts;
        prevHistoryKeyRef.current = historyKey;
        prevFirstTsRef.current = bars[0]?.ts ?? null;
        prevTotalCountRef.current = bars.length;
        setHoverBar((prev) =>
          prev === null || prev.ts === prevLastTs || prev.ts === lastBar.ts ? lastBar : prev
        );
        return;
      } catch {
        // 增量更新若遇边界冲突则自动回退到全量重建
      }
    }

    for (const s of extraSeriesRef.current) {
      try {
        chart.removeSeries(s);
      } catch {
        // ignore
      }
    }
    extraSeriesRef.current = [];
    builtinUpdatersRef.current = [];

    if (mainSeriesRef.current) {
      paperPriceLinesRef.current = [];
      try {
        markersPluginRef.current?.detach();
      } catch {
        // ignore
      }
      markersPluginRef.current = null;
      try {
        mainSeriesRef.current.detachPrimitive(sessionPrimRef.current);
        mainSeriesRef.current.detachPrimitive(drawingPrimRef.current);
        mainSeriesRef.current.detachPrimitive(pinePrimRef.current);
        chart.removeSeries(mainSeriesRef.current);
      } catch {
        // ignore
      }
      mainSeriesRef.current = null;
    }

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
        displayBars.map((b) => {
          const override = barColorMap.get(b.ts);
          return {
            time: b.ts as Time,
            open: b.open,
            high: b.high,
            low: b.low,
            close: b.close,
            ...(override
              ? {
                  color: isHollow ? "transparent" : override,
                  borderColor: override,
                  wickColor: override,
                }
              : {}),
          };
        })
      );
    }

    mainSeries.attachPrimitive(sessionPrimRef.current);
    mainSeries.attachPrimitive(drawingPrimRef.current);
    mainSeries.attachPrimitive(pinePrimRef.current);
    markersPluginRef.current = createSeriesMarkers(mainSeries, []);
    mainSeriesRef.current = mainSeries;
    chartSyncBus.updateSeries(paneId, mainSeries);

    sessionPrimRef.current.setData(bars, liveStateRef.current ? showSessionHighlight : true);
    drawingPrimRef.current.setState({
      drawings: liveStateRef.current.drawings,
      bars,
      selectedId: liveStateRef.current.selectedDrawingId,
      allVisible: liveStateRef.current.allDrawingsVisible,
      draftTool: liveStateRef.current.activeTool,
      draftPoints: draftPointsRef.current,
    });

    const added: Array<ISeriesApi<SeriesType, Time>> = [];
    const updaters: Array<(nextBars: Bar[], lastBar: Bar) => void> = [];
    const visibleIndicators = visibilityLayers.indicators ? indicators.filter((i) => i.visible) : [];

    for (const ind of visibleIndicators.filter((i) => i.pane === "main")) {
      if (ind.kind === "MA") {
        const colors = ["#f59e0b", "#38bdf8", "#a855f7", "#ec4899"];
        Object.values(ind.params).forEach((p, idx) => {
          const s = chart.addSeries(LineSeries, { color: colors[idx % colors.length], lineWidth: 1, priceLineVisible: false }, 0);
          s.setData(calcSMA(bars, p).map((pt) => ({ time: pt.time as Time, value: pt.value })));
          added.push(s);
          updaters.push((nextBars) => {
            s.setData(calcSMA(nextBars, p).map((pt) => ({ time: pt.time as Time, value: pt.value })));
          });
        });
      } else if (ind.kind === "EMA") {
        const colors = ["#22c55e", "#eab308", "#f97316"];
        Object.values(ind.params).forEach((p, idx) => {
          const s = chart.addSeries(LineSeries, { color: colors[idx % colors.length], lineWidth: 1, priceLineVisible: false }, 0);
          s.setData(calcEMA(bars, p).map((pt) => ({ time: pt.time as Time, value: pt.value })));
          added.push(s);
          updaters.push((nextBars) => {
            s.setData(calcEMA(nextBars, p).map((pt) => ({ time: pt.time as Time, value: pt.value })));
          });
        });
      } else if (ind.kind === "BOLL") {
        const period = ind.params.period ?? 20;
        const mult = ind.params.mult ?? 2;
        const boll = calcBollinger(bars, period, mult);
        const sU = chart.addSeries(LineSeries, { color: "#06b6d4", lineWidth: 1, priceLineVisible: false }, 0);
        const sM = chart.addSeries(LineSeries, { color: "#f59e0b", lineWidth: 1, priceLineVisible: false }, 0);
        const sL = chart.addSeries(LineSeries, { color: "#06b6d4", lineWidth: 1, priceLineVisible: false }, 0);
        sU.setData(boll.upper.map((pt) => ({ time: pt.time as Time, value: pt.value })));
        sM.setData(boll.middle.map((pt) => ({ time: pt.time as Time, value: pt.value })));
        sL.setData(boll.lower.map((pt) => ({ time: pt.time as Time, value: pt.value })));
        added.push(sU, sM, sL);
        updaters.push((nextBars) => {
          const nextBoll = calcBollinger(nextBars, period, mult);
          sU.setData(nextBoll.upper.map((pt) => ({ time: pt.time as Time, value: pt.value })));
          sM.setData(nextBoll.middle.map((pt) => ({ time: pt.time as Time, value: pt.value })));
          sL.setData(nextBoll.lower.map((pt) => ({ time: pt.time as Time, value: pt.value })));
        });
      } else if (ind.kind === "VWAP") {
        const s = chart.addSeries(LineSeries, { color: "#eab308", lineWidth: 2, priceLineVisible: false }, 0);
        s.setData(calcVWAP(bars).map((pt) => ({ time: pt.time as Time, value: pt.value })));
        added.push(s);
        updaters.push((nextBars) => {
          s.setData(calcVWAP(nextBars).map((pt) => ({ time: pt.time as Time, value: pt.value })));
        });
      }
    }

    let nextPane = 1;
    const subHeight = splitMode === "1" ? 110 : 72;
    for (const ind of visibleIndicators.filter((i) => i.pane === "sub")) {
      const paneIndex = nextPane++;
      if (ind.kind === "VOL") {
        const s = chart.addSeries(HistogramSeries, { priceFormat: { type: "volume" }, priceLineVisible: false }, paneIndex);
        s.setData(
          bars.map((b) =>
            isVolumeUnavailable(b)
              ? { time: b.ts as Time }
              : {
                  time: b.ts as Time,
                  value: b.volume,
                  color: b.close >= b.open ? `${upColor}99` : `${downColor}99`,
                }
          )
        );
        added.push(s);
        updaters.push((_, lb) => {
          s.update(
            isVolumeUnavailable(lb)
              ? { time: lb.ts as Time }
              : {
                  time: lb.ts as Time,
                  value: lb.volume,
                  color: lb.close >= lb.open ? `${upColor}99` : `${downColor}99`,
                }
          );
        });
      } else if (ind.kind === "MACD") {
        const fast = ind.params.fast ?? 12;
        const slow = ind.params.slow ?? 26;
        const sig = ind.params.signal ?? 9;
        const macd = calcMACD(bars, fast, slow, sig);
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
        updaters.push((nextBars) => {
          const nextMacd = calcMACD(nextBars, fast, slow, sig);
          hist.setData(
            nextMacd.hist.map((pt) => ({
              time: pt.time as Time,
              value: pt.value,
              color: pt.value >= 0 ? `${upColor}aa` : `${downColor}aa`,
            }))
          );
          dif.setData(nextMacd.dif.map((pt) => ({ time: pt.time as Time, value: pt.value })));
          dea.setData(nextMacd.dea.map((pt) => ({ time: pt.time as Time, value: pt.value })));
        });
      } else if (ind.kind === "RSI") {
        const period = ind.params.period ?? 14;
        const rsi = calcRSI(bars, period);
        const s = chart.addSeries(LineSeries, { color: "#a855f7", lineWidth: 2, priceLineVisible: false }, paneIndex);
        s.setData(rsi.map((pt) => ({ time: pt.time as Time, value: pt.value })));
        added.push(s);
        updaters.push((nextBars) => {
          s.setData(calcRSI(nextBars, period).map((pt) => ({ time: pt.time as Time, value: pt.value })));
        });
      } else if (ind.kind === "KDJ") {
        const n = ind.params.n ?? 9;
        const m1 = ind.params.m1 ?? 3;
        const m2 = ind.params.m2 ?? 3;
        const kdj = calcKDJ(bars, n, m1, m2);
        const sk = chart.addSeries(LineSeries, { color: "#facc15", lineWidth: 1, priceLineVisible: false }, paneIndex);
        const sd = chart.addSeries(LineSeries, { color: "#38bdf8", lineWidth: 1, priceLineVisible: false }, paneIndex);
        const sj = chart.addSeries(LineSeries, { color: "#ec4899", lineWidth: 1, priceLineVisible: false }, paneIndex);
        sk.setData(kdj.k.map((pt) => ({ time: pt.time as Time, value: pt.value })));
        sd.setData(kdj.d.map((pt) => ({ time: pt.time as Time, value: pt.value })));
        sj.setData(kdj.j.map((pt) => ({ time: pt.time as Time, value: pt.value })));
        added.push(sk, sd, sj);
        updaters.push((nextBars) => {
          const nextKdj = calcKDJ(nextBars, n, m1, m2);
          sk.setData(nextKdj.k.map((pt) => ({ time: pt.time as Time, value: pt.value })));
          sd.setData(nextKdj.d.map((pt) => ({ time: pt.time as Time, value: pt.value })));
          sj.setData(nextKdj.j.map((pt) => ({ time: pt.time as Time, value: pt.value })));
        });
      } else if (ind.kind === "ATR") {
        const period = ind.params.period ?? 14;
        const atr = calcATR(bars, period);
        const s = chart.addSeries(LineSeries, { color: "#f97316", lineWidth: 2, priceLineVisible: false }, paneIndex);
        s.setData(atr.map((pt) => ({ time: pt.time as Time, value: pt.value })));
        added.push(s);
        updaters.push((nextBars) => {
          s.setData(calcATR(nextBars, period).map((pt) => ({ time: pt.time as Time, value: pt.value })));
        });
      }

      const panes = chart.panes();
      if (panes[paneIndex]) {
        panes[paneIndex].setHeight(subHeight);
      }
    }

    // 叠加多脚本 Pine / 回测指标曲线（过滤 display=data_window/none，支持 linebr 断线、stepline、histogram、hline）
    if (isPaneActive && visibilityLayers.scriptsAndPositions && bars.length > 0) {
      const firstTs = bars[0].ts;
      const lastTs = bars[bars.length - 1].ts;
      for (const sc of mountedScripts) {
        if (!sc.visible) continue;
        let scriptSubPaneIdx: number | null = null;
        for (const plt of sc.plots) {
          if (plt.display === "data_window" || plt.display === "none") continue;
          const filtered = plt.data.filter((pt) => pt.time >= firstTs && pt.time <= lastTs);
          if (filtered.length === 0) continue;

          let targetPaneIdx = 0;
          if (plt.pane === "sub") {
            if (scriptSubPaneIdx === null) {
              scriptSubPaneIdx = nextPane++;
            }
            targetPaneIdx = scriptSubPaneIdx;
          }

          const lastPt = filtered[filtered.length - 1];
          const isActiveAtLatest = Boolean(lastPt && lastPt.time === lastTs && lastPt.value !== null);

          if (plt.style === "histogram" || plt.style === "columns") {
            const s = chart.addSeries(
              HistogramSeries,
              {
                color: plt.color || "#38bdf8",
                priceLineVisible: false,
                lastValueVisible: isActiveAtLatest,
              },
              targetPaneIdx
            );
            s.setData(
              filtered
                .filter((pt): pt is { time: number; value: number } => pt.value !== null)
                .map((pt) => ({ time: pt.time as Time, value: pt.value }))
            );
            added.push(s);
          } else if (plt.style === "area") {
            const s = chart.addSeries(
              AreaSeries,
              {
                lineColor: plt.color || "#38bdf8",
                topColor: `${plt.color || "#38bdf8"}44`,
                bottomColor: `${plt.color || "#38bdf8"}05`,
                lineWidth: (plt.lineWidth ?? 2) as 1 | 2 | 3 | 4,
                priceLineVisible: false,
                lastValueVisible: isActiveAtLatest,
              },
              targetPaneIdx
            );
            s.setData(
              filtered
                .filter((pt): pt is { time: number; value: number } => pt.value !== null)
                .map((pt) => ({ time: pt.time as Time, value: pt.value }))
            );
            added.push(s);
          } else {
            const ls =
              plt.lineStyle === "dashed"
                ? LineStyle.Dashed
                : plt.lineStyle === "dotted"
                  ? LineStyle.Dotted
                  : LineStyle.Solid;
            const lw = Math.min(4, Math.max(1, plt.lineWidth ?? 2)) as 1 | 2 | 3 | 4;
            const s = chart.addSeries(
              LineSeries,
              {
                color: plt.color || "#38bdf8",
                lineWidth: lw,
                lineStyle: ls,
                lineType: plt.style === "stepline" ? LineType.WithSteps : LineType.Simple,
                priceLineVisible: false,
                lastValueVisible: isActiveAtLatest,
              },
              targetPaneIdx
            );
            s.setData(
              filtered.map((pt) =>
                pt.value === null ? { time: pt.time as Time } : { time: pt.time as Time, value: pt.value }
              )
            );
            added.push(s);
          }

          if (targetPaneIdx > 0) {
            const ps = chart.panes();
            if (ps[targetPaneIdx]) ps[targetPaneIdx].setHeight(subHeight);
          }
        }
      }
    }

    // 叠加标的对比曲线（M8 Compare）
    if (isPaneActive && compareSymbols.length > 0 && bars.length > 0) {
      const firstTs = bars[0].ts;
      const lastTs = bars[bars.length - 1].ts;
      for (const cmp of compareSymbols) {
        const filtered = cmp.bars.filter((b) => b.ts >= firstTs && b.ts <= lastTs);
        if (filtered.length === 0) continue;
        const s = chart.addSeries(
          LineSeries,
          { color: cmp.color, lineWidth: 2, priceLineVisible: false },
          0
        );
        s.setData(filtered.map((b) => ({ time: b.ts as Time, value: b.close })));
        added.push(s);
      }
    }

    extraSeriesRef.current = added;
    builtinUpdatersRef.current = updaters;
    seriesStructKeyRef.current = structKey;
    lastBarCountRef.current = bars.length;
    lastBarTsRef.current = bars.length > 0 ? bars[bars.length - 1].ts : null;
    prevHistoryKeyRef.current = historyKey;
    prevFirstTsRef.current = bars[0]?.ts ?? null;
    prevTotalCountRef.current = bars.length;

    if (isPrependedHistory && prependedCount > 0 && prevLogicalRange !== null) {
      chart.timeScale().setVisibleLogicalRange({
        from: prevLogicalRange.from + prependedCount,
        to: prevLogicalRange.to + prependedCount,
      });
    } else {
      setHoverBar(bars.length > 0 ? bars[bars.length - 1] : null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayBars, bars, chartStyle, indicators, upColor, downColor, splitMode, isPaneActive, mountedScripts, visibilityLayers, compareSymbols]);

  // 3b. 主图实时模拟盘持仓线、SL/TP 止损止盈线与挂单线可视化
  useEffect(() => {
    const series = mainSeriesRef.current;
    if (!series) return;
    for (const pl of paperPriceLinesRef.current) {
      try {
        series.removePriceLine(pl);
      } catch {
        // ignore
      }
    }
    paperPriceLinesRef.current = [];

    if (!isPaneActive || !visibilityLayers.scriptsAndPositions || !paperSnapshot) return;
    const activePos = paperSnapshot.positions.find((p) => p.symbol === symbol);
    const liveMark = quotes[symbol]?.price ?? (bars.length > 0 ? bars[bars.length - 1].close : null);

    if (activePos) {
      const signedQty = activePos.side === "long" ? activePos.qty : -activePos.qty;
      const pnl = liveMark !== null ? (liveMark - activePos.avg_price) * signedQty : 0;
      const pnlPct = activePos.avg_price > 0 && liveMark !== null ? (pnl / (activePos.avg_price * activePos.qty)) * 100 : 0;
      const posColor = activePos.side === "long" ? "#2962ff" : "#ef5350";
      paperPriceLinesRef.current.push(
        series.createPriceLine({
          price: activePos.avg_price,
          color: posColor,
          lineWidth: 2,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: true,
          title: `${activePos.side === "long" ? "持多" : "持空"} ${activePos.qty} (${pnl >= 0 ? "+" : ""}${pnl.toFixed(1)} / ${pnlPct >= 0 ? "+" : ""}${pnlPct.toFixed(2)}%)`,
        })
      );
      if (activePos.stop_loss) {
        paperPriceLinesRef.current.push(
          series.createPriceLine({
            price: activePos.stop_loss,
            color: "#ef5350",
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: "止损 SL",
          })
        );
      }
      if (activePos.take_profit) {
        paperPriceLinesRef.current.push(
          series.createPriceLine({
            price: activePos.take_profit,
            color: "#26a69a",
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: "止盈 TP",
          })
        );
      }
    }

    for (const ord of paperSnapshot.orders) {
      if (ord.symbol === symbol && ord.status === "pending" && ord.limit_price) {
        paperPriceLinesRef.current.push(
          series.createPriceLine({
            price: ord.limit_price,
            color: "#f59e0b",
            lineWidth: 1,
            lineStyle: LineStyle.Dotted,
            axisLabelVisible: true,
            title: `限价${ord.side === "buy" ? "买" : "卖"} ${ord.qty}`,
          })
        );
      }
    }
  }, [isPaneActive, symbol, paperSnapshot, quotes, bars, visibilityLayers.scriptsAndPositions, chartStyle, displayBars]);

  // 4. 轻量级同步时段背景、手动画线与 Pine 矢量图形重绘（绝不重建 Series）
  useEffect(() => {
    sessionPrimRef.current.setData(bars, showSessionHighlight);
  }, [bars, showSessionHighlight]);

  useEffect(() => {
    pinePrimRef.current.setState(
      bars,
      isPaneActive && visibilityLayers.scriptsAndPositions ? mountedScripts : []
    );
  }, [bars, isPaneActive, mountedScripts, visibilityLayers.scriptsAndPositions]);

  useEffect(() => {
    drawingPrimRef.current.setState({
      drawings,
      bars,
      selectedId: selectedDrawingId,
      allVisible: allDrawingsVisible,
      draftTool: activeTool,
      draftPoints: draftPointsRef.current,
      measurePoints: measurePointsRef.current,
    });
  }, [drawings, bars, selectedDrawingId, allDrawingsVisible, activeTool]);

  // 5. 统一合并 E/D/S 事件徽章与回放交易信号标记（必须严格按 time 升序）
  useEffect(() => {
    const plugin = markersPluginRef.current;
    if (!plugin) return;
    if (bars.length === 0) {
      plugin.setMarkers([]);
      return;
    }

    const markers: SeriesMarker<Time>[] = [];
    const firstTs = bars[0].ts;
    const lastTs = bars[bars.length - 1].ts;

    const findNearestBarTs = (targetTs: number, maxDistSec: number): number | null => {
      let lo = 0;
      let hi = bars.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (bars[mid].ts < targetTs) lo = mid + 1;
        else hi = mid;
      }
      let bestIdx = lo;
      if (lo > 0 && Math.abs(bars[lo - 1].ts - targetTs) < Math.abs(bars[lo].ts - targetTs)) {
        bestIdx = lo - 1;
      }
      const dist = Math.abs(bars[bestIdx].ts - targetTs);
      return dist <= maxDistSec ? bars[bestIdx].ts : null;
    };

    if (showEventMarkers) {
      const symbolEvents = eventsBySymbol[symbol] ?? [];
      const maxDist = ["1d", "1wk", "1mo"].includes(interval) ? 86400 * 10 : 86400 * 2;
      const seen = new Set<string>();
      for (const ev of symbolEvents) {
        if (ev.ts < firstTs - maxDist || ev.ts > lastTs + maxDist) continue;
        const matchedTs = findNearestBarTs(ev.ts, maxDist);
        if (matchedTs === null) continue;
        const dedupeKey = `${matchedTs}-${ev.event_type}`;
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);
        if (ev.event_type === "E") {
          markers.push({
            time: matchedTs as Time,
            position: "belowBar",
            shape: "circle",
            color: "#3b82f6",
            text: ev.value !== null ? `E(${ev.value.toFixed(2)})` : "E",
          });
        } else if (ev.event_type === "D") {
          markers.push({
            time: matchedTs as Time,
            position: "belowBar",
            shape: "square",
            color: "#26a69a",
            text: ev.value !== null ? `D(${ev.value.toFixed(2)})` : "D",
          });
        } else {
          markers.push({
            time: matchedTs as Time,
            position: "belowBar",
            shape: "arrowUp",
            color: "#f59e0b",
            text: "S",
          });
        }
      }
    }

    if (isReplayPane) {
      for (const tr of replay.account.trades) {
        if (tr.entryTime >= firstTs && tr.entryTime <= lastTs) {
          markers.push({
            time: tr.entryTime as Time,
            position: tr.side === "long" ? "belowBar" : "aboveBar",
            shape: tr.side === "long" ? "arrowUp" : "arrowDown",
            color: tr.side === "long" ? "#26a69a" : "#ef5350",
            text: tr.side === "long" ? "买" : "空",
          });
        }
        if (tr.exitTime >= firstTs && tr.exitTime <= lastTs) {
          markers.push({
            time: tr.exitTime as Time,
            position: tr.side === "long" ? "aboveBar" : "belowBar",
            shape: tr.side === "long" ? "arrowDown" : "arrowUp",
            color: tr.pnl >= 0 ? "#26a69a" : "#f59e0b",
            text: tr.reason === "tp" ? "止盈" : tr.reason === "sl" ? "止损" : "平",
          });
        }
      }
      if (replay.account.position) {
        const p = replay.account.position;
        if (p.entryTime >= firstTs && p.entryTime <= lastTs) {
          markers.push({
            time: p.entryTime as Time,
            position: p.side === "long" ? "belowBar" : "aboveBar",
            shape: p.side === "long" ? "arrowUp" : "arrowDown",
            color: p.side === "long" ? "#26a69a" : "#ef5350",
            text: p.side === "long" ? "持多" : "持空",
          });
        }
      }
    }

    if (isPaneActive && visibilityLayers.scriptsAndPositions) {
      for (const sc of mountedScripts) {
        if (!sc.visible) continue;
        for (const m of sc.markers) {
          if (m.time >= firstTs && m.time <= lastTs) {
            markers.push({
              time: m.time as Time,
              position: m.position,
              shape: m.shape,
              color: m.color,
              text: m.text,
            });
          }
        }
      }
    }

    markers.sort((a, b) => Number(a.time) - Number(b.time));
    plugin.setMarkers(markers);
  }, [bars, symbol, interval, showEventMarkers, eventsBySymbol, isReplayPane, replay.account, isPaneActive, mountedScripts, visibilityLayers.scriptsAndPositions]);

  const getChartPoint = (clientX: number, clientY: number): DrawingPoint | null => {
    const chart = chartRef.current;
    const series = mainSeriesRef.current;
    const el = containerRef.current;
    if (!chart || !series || !el) return null;

    const rect = el.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const rawTime = chart.timeScale().coordinateToTime(x);
    const rawPrice = series.coordinateToPrice(y);
    if (rawPrice === null) return null;

    const fallbackTime = bars.length > 0 ? bars[bars.length - 1].ts : Math.floor(Date.now() / 1000);
    const t = typeof rawTime === "number" ? rawTime : fallbackTime;
    return snapToBar(bars, t, rawPrice, magnetMode, (p) => series.priceToCoordinate(p), y);
  };

  const finishPathDrawing = () => {
    if (activeTool === "path" && draftPointsRef.current.length >= 2) {
      const pts = [...draftPointsRef.current];
      draftPointsRef.current = [];
      setDraftCount(0);
      void addDrawing(paneId, "path", pts);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;

    activePointersRef.current.add(e.pointerId);
    // 多指触控（如双指捏合缩放）立即放行图表原生手势并取消单指画线/手绘/框选
    if (activePointersRef.current.size > 1) {
      if (draggingRef.current || freehandRef.current || zoomBoxRef.current) {
        draggingRef.current = null;
        freehandRef.current = null;
        zoomBoxRef.current = null;
        chartRef.current?.applyOptions({ handleScroll: true, handleScale: true });
      }
      return;
    }

    setActivePane(paneId);
    const chart = chartRef.current;
    const series = mainSeriesRef.current;
    const el = containerRef.current;
    if (!chart || !series || !el) return;

    const rect = el.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    // K 线回放选点切入
    if (replay.selectingCutPoint && rawBars.length > 0) {
      const clickedTime = chart.timeScale().coordinateToTime(x);
      let idx = Math.floor(rawBars.length / 2);
      if (typeof clickedTime === "number") {
        let bestDiff = Infinity;
        rawBars.forEach((b, i) => {
          const d = Math.abs(b.ts - clickedTime);
          if (d < bestDiff) {
            bestDiff = d;
            idx = i;
          }
        });
      }
      enterReplayAtIndex(paneId, Math.max(Math.min(5, rawBars.length - 1), idx));
      return;
    }

    // 测量标尺（不持久化，二次点击或切换取消）
    if (activeTool === "measure") {
      const pt = getChartPoint(e.clientX, e.clientY);
      if (!pt) return;
      if (measurePointsRef.current.length !== 1) {
        measurePointsRef.current = [pt];
      } else {
        measurePointsRef.current = [measurePointsRef.current[0], pt];
        setActiveTool("crosshair");
      }
      drawingPrimRef.current.setState({
        drawings,
        bars,
        selectedId: selectedDrawingId,
        allVisible: allDrawingsVisible,
        draftTool: "measure",
        measurePoints: measurePointsRef.current,
      });
      return;
    }

    if (activeTool === "zoom_box") {
      const pt = getChartPoint(e.clientX, e.clientY);
      if (!pt) return;
      zoomBoxRef.current = {
        pointerId: e.pointerId,
        startPt: pt,
        curPt: pt,
        startX: x,
        startY: y,
      };
      chart.applyOptions({ handleScroll: false, handleScale: false });
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      drawingPrimRef.current.setState({
        drawings,
        bars,
        selectedId: selectedDrawingId,
        allVisible: allDrawingsVisible,
        draftTool: "zoom_box",
        draftPoints: [pt, pt],
      });
      return;
    }

    if (activeTool === "brush" || activeTool === "highlighter") {
      const pt = getChartPoint(e.clientX, e.clientY);
      if (!pt) return;
      freehandRef.current = {
        pointerId: e.pointerId,
        tool: activeTool,
        points: [pt],
        lastX: x,
        lastY: y,
      };
      chart.applyOptions({ handleScroll: false, handleScale: false });
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      drawingPrimRef.current.setState({
        drawings,
        bars,
        selectedId: selectedDrawingId,
        allVisible: allDrawingsVisible,
        draftTool: activeTool,
        draftPoints: [pt],
      });
      return;
    }

    if (activeTool !== "crosshair") {
      const pt = getChartPoint(e.clientX, e.clientY);
      if (!pt) return;

      // 多头 / 空头头寸测算：点击 1 次即按合理默认止盈止损比例生成 3 锚点，可随时拖三锚点调整
      if (activeTool === "long_position" || activeTool === "short_position") {
        const isLong = activeTool === "long_position";
        const spanTime = bars.length >= 2 ? Math.max(300, (bars[bars.length - 1].ts - bars[0].ts) * 0.08) : 3600;
        const step = Math.max(0.01, pt.price * 0.015);
        const targetPrice = isLong ? pt.price + step * 2 : pt.price - step * 2;
        const stopPrice = isLong ? pt.price - step : pt.price + step;
        const points: DrawingPoint[] = [
          pt,
          { time: Math.round(pt.time + spanTime), price: targetPrice },
          { time: Math.round(pt.time + spanTime), price: stopPrice },
        ];
        void addDrawing(paneId, activeTool, points);
        return;
      }

      if (activeTool === "text_note") {
        void addDrawing(paneId, "text_note", [pt], { color: "#2962ff", lineWidth: 2, text: "重点标注" });
        return;
      }

      if (activeTool === "arrow_up" || activeTool === "arrow_down") {
        void addDrawing(paneId, activeTool, [pt], {
          color: activeTool === "arrow_up" ? "#26a69a" : "#ef5350",
          lineWidth: 2,
        });
        return;
      }

      const required = getRequiredPoints(activeTool);
      if (required === 1) {
        void addDrawing(paneId, activeTool as PersistableDrawingTool, [pt]);
        return;
      }

      const nextDraft = [...draftPointsRef.current, pt];
      if (required > 1 && nextDraft.length >= required) {
        draftPointsRef.current = [];
        setDraftCount(0);
        const defaultStyle =
          activeTool === "callout" ? { color: "#2962ff", lineWidth: 2, text: "重点标注" } : undefined;
        void addDrawing(paneId, activeTool as PersistableDrawingTool, nextDraft, defaultStyle);
      } else {
        draftPointsRef.current = nextDraft;
        setDraftCount(nextDraft.length);
        drawingPrimRef.current.setState({
          drawings,
          bars,
          selectedId: selectedDrawingId,
          allVisible: allDrawingsVisible,
          draftTool: activeTool,
          draftPoints: nextDraft,
        });
      }
      return;
    }

    // 十字光标模式：点击选中或拖拽既有画线（全锁或单线锁定时只选中不拖）
    measurePointsRef.current = [];
    const hitTolerance = e.pointerType === "touch" ? 18 : 8;
    const hit = drawingPrimRef.current.hitTestDrawing(x, y, hitTolerance);
    if (hit) {
      setSelectedDrawingId(hit.id);
      const target = drawings.find((d) => d.id === hit.id);
      const startPt = getChartPoint(e.clientX, e.clientY);
      if (target && !target.locked && !allDrawingsLocked && startPt) {
        draggingRef.current = {
          id: hit.id,
          pointerId: e.pointerId,
          anchorIndex: hit.anchorIndex,
          startPoint: startPt,
          origPoints: target.points.map((p) => ({ ...p })),
        };
        chart.applyOptions({ handleScroll: false, handleScale: false });
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // 忽略部分环境下的指针捕获异常
        }
      }
    } else {
      setSelectedDrawingId(null);
    }
  };

  const handleDoubleClick = () => {
    finishPathDrawing();
  };

  const computeDraggedPoints = (clientX: number, clientY: number): DrawingPoint[] | null => {
    const drag = draggingRef.current;
    const chart = chartRef.current;
    const series = mainSeriesRef.current;
    const el = containerRef.current;
    if (!drag || !chart || !series || !el) return null;

    const rect = el.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const rawT = chart.timeScale().coordinateToTime(x);
    const rawP = series.coordinateToPrice(y);
    if (rawP === null) return null;

    if (drag.anchorIndex !== null) {
      const t = typeof rawT === "number" ? rawT : drag.origPoints[drag.anchorIndex].time;
      const snapped = snapToBar(bars, t, rawP, magnetMode, (p) => series.priceToCoordinate(p), y);
      return drag.origPoints.map((pt, idx) => (idx === drag.anchorIndex ? snapped : pt));
    }

    // 整图平移
    const dt = (typeof rawT === "number" ? rawT : drag.startPoint.time) - drag.startPoint.time;
    const dp = rawP - drag.startPoint.price;
    return drag.origPoints.map((pt) => ({ time: Math.round(pt.time + dt), price: pt.price + dp }));
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = containerRef.current;
    if (el && zoomBoxRef.current && zoomBoxRef.current.pointerId === e.pointerId && activePointersRef.current.size <= 1) {
      const pt = getChartPoint(e.clientX, e.clientY);
      if (pt) {
        zoomBoxRef.current.curPt = pt;
        drawingPrimRef.current.setState({
          drawings,
          bars,
          selectedId: selectedDrawingId,
          allVisible: allDrawingsVisible,
          draftTool: "zoom_box",
          draftPoints: [zoomBoxRef.current.startPt, pt],
        });
      }
      return;
    }

    if (el && freehandRef.current && freehandRef.current.pointerId === e.pointerId && activePointersRef.current.size <= 1) {
      const rect = el.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      if (Math.hypot(x - freehandRef.current.lastX, y - freehandRef.current.lastY) >= 5) {
        const pt = getChartPoint(e.clientX, e.clientY);
        if (pt) {
          freehandRef.current.lastX = x;
          freehandRef.current.lastY = y;
          freehandRef.current.points.push(pt);
          drawingPrimRef.current.setState({
            drawings,
            bars,
            selectedId: selectedDrawingId,
            allVisible: allDrawingsVisible,
            draftTool: freehandRef.current.tool,
            draftPoints: freehandRef.current.points,
          });
        }
      }
      return;
    }

    const drag = draggingRef.current;
    if (!drag || drag.pointerId !== e.pointerId || activePointersRef.current.size > 1) return;
    const nextPoints = computeDraggedPoints(e.clientX, e.clientY);
    if (!nextPoints) return;
    drawingPrimRef.current.setState({
      drawings: drawings.map((d) => (d.id === drag.id ? { ...d, points: nextPoints } : d)),
      bars,
      selectedId: selectedDrawingId,
      allVisible: allDrawingsVisible,
    });
  };

  const releasePointerAndFinishDrag = (e: React.PointerEvent<HTMLDivElement>, commitDrag: boolean) => {
    activePointersRef.current.delete(e.pointerId);
    const chart = chartRef.current;

    if (zoomBoxRef.current && zoomBoxRef.current.pointerId === e.pointerId) {
      const zb = zoomBoxRef.current;
      zoomBoxRef.current = null;
      chart?.applyOptions({ handleScroll: true, handleScale: true });
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      drawingPrimRef.current.setState({
        drawings,
        bars,
        selectedId: selectedDrawingId,
        allVisible: allDrawingsVisible,
        draftTool: "crosshair",
        draftPoints: [],
      });
      if (commitDrag && chart && bars.length >= 2) {
        const minT = Math.min(zb.startPt.time, zb.curPt.time);
        const maxT = Math.max(zb.startPt.time, zb.curPt.time);
        if (maxT > minT) {
          let fromIdx = bars.findIndex((b) => b.ts >= minT);
          let toIdx = -1;
          for (let i = bars.length - 1; i >= 0; i--) {
            if (bars[i].ts <= maxT) {
              toIdx = i;
              break;
            }
          }
          if (fromIdx < 0) fromIdx = 0;
          if (toIdx <= fromIdx) toIdx = Math.min(bars.length - 1, fromIdx + 4);
          chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, fromIdx - 1), to: toIdx + 1 });
          setIsBoxZoomed(true);
        }
        if (!stayInDrawingMode) setActiveTool("crosshair");
      }
      return;
    }

    if (freehandRef.current && freehandRef.current.pointerId === e.pointerId) {
      const fh = freehandRef.current;
      freehandRef.current = null;
      chart?.applyOptions({ handleScroll: true, handleScale: true });
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      drawingPrimRef.current.setState({
        drawings,
        bars,
        selectedId: selectedDrawingId,
        allVisible: allDrawingsVisible,
        draftTool: activeTool,
        draftPoints: [],
      });
      if (commitDrag && fh.points.length >= 2) {
        const style =
          fh.tool === "highlighter"
            ? { color: "#facc15", lineWidth: 14, lineStyle: "solid" as const }
            : { color: "#2962ff", lineWidth: 2, lineStyle: "solid" as const };
        void addDrawing(paneId, fh.tool, fh.points, style);
      }
      return;
    }

    const drag = draggingRef.current;
    if (!drag || drag.pointerId !== e.pointerId || !chart) return;

    draggingRef.current = null;
    chart.applyOptions({ handleScroll: true, handleScale: true });
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // 忽略已释放的指针异常
    }

    if (commitDrag) {
      const nextPoints = computeDraggedPoints(e.clientX, e.clientY);
      if (nextPoints) {
        void updateDrawing(drag.id, { points: nextPoints });
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    releasePointerAndFinishDrag(e, true);
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    releasePointerAndFinishDrag(e, false);
  };

  const changePct = hoverBar && hoverBar.open > 0 ? ((hoverBar.close - hoverBar.open) / hoverBar.open) * 100 : 0;
  const isHoverUp = hoverBar ? hoverBar.close >= hoverBar.open : true;
  const requiredPts = getRequiredPoints(activeTool);

  const isFreehandOrZoom = activeTool === "brush" || activeTool === "highlighter" || activeTool === "zoom_box";

  return (
    <div
      className={`relative w-full h-full overflow-hidden bg-[var(--tv-bg)] ${
        isFreehandOrZoom ? "touch-none" : ""
      } ${splitMode !== "1" && isPaneActive ? "ring-1 ring-inset ring-[var(--tv-accent)]" : ""}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onDoubleClick={handleDoubleClick}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setFileDropActive(true);
        }
      }}
      onDragLeave={() => setFileDropActive(false)}
      onDrop={(e) => {
        setFileDropActive(false);
        const file = e.dataTransfer.files?.[0];
        if (file && /\.(pine|txt|pinescript)$/i.test(file.name)) {
          e.preventDefault();
          void importPineFromFile(file);
        }
      }}
    >
      {/* TradingView 左上角悬浮 OHLCV 读数条 */}
      <div className="pointer-events-none absolute top-1.5 left-2 max-w-[calc(100%-5.2rem)] z-20 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs bg-[var(--tv-bg)]/80 backdrop-blur-[2px] px-2 py-0.5 rounded">
        <span className="font-bold text-[var(--tv-text)]">{symbol}</span>
        <span className="text-[var(--tv-text-muted)]">{interval}</span>
        {hoverBar && (
          <>
            <span className="px-1 rounded bg-[var(--tv-panel)] border border-[var(--tv-border)] text-[10px] text-[var(--tv-text-muted)]">
              {SESSION_BADGE_MAP[hoverBar.session] ?? hoverBar.session}
            </span>
            <span className="hidden sm:inline font-mono text-[11px]">
              开 <span className={isHoverUp ? "text-[#26a69a]" : "text-[#ef5350]"}>{formatPrice(hoverBar.open)}</span>
            </span>
            <span className="hidden sm:inline font-mono text-[11px]">
              高 <span className={isHoverUp ? "text-[#26a69a]" : "text-[#ef5350]"}>{formatPrice(hoverBar.high)}</span>
            </span>
            <span className="hidden sm:inline font-mono text-[11px]">
              低 <span className={isHoverUp ? "text-[#26a69a]" : "text-[#ef5350]"}>{formatPrice(hoverBar.low)}</span>
            </span>
            <span className="font-mono text-[11px]">
              <span className="hidden sm:inline">收 </span>
              <span className={isHoverUp ? "text-[#26a69a]" : "text-[#ef5350]"}>{formatPrice(hoverBar.close)}</span>
            </span>
            <span className={`font-mono text-[11px] ${isHoverUp ? "text-[#26a69a]" : "text-[#ef5350]"}`}>
              ({changePct >= 0 ? "+" : ""}
              {changePct.toFixed(2)}%)
            </span>
            {splitMode === "1" && (
              <span className="hidden sm:inline font-mono text-[11px] text-[var(--tv-text-muted)]">
                量 {formatBarVolume(hoverBar)}
              </span>
            )}
          </>
        )}
        {loadingOlderBars && (
          <span className="px-1.5 py-0.2 rounded bg-[#2962ff24] text-[#60a5fa] text-[10px]">
            加载更早历史...
          </span>
        )}
      </div>

      {/* TradingView 风格左上角悬浮区块：快捷买卖条 + 对比标的 + 脚本图例（纵列有序排布） */}
      {isPaneActive && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="pointer-events-none absolute top-7 left-2 max-w-[calc(100%-5.5rem)] z-20 flex flex-col items-start gap-1"
        >
          {/* 左上角快捷买卖直投条 */}
          {chartSettings.showQuickOrderBar && (
            <div className="pointer-events-auto flex items-center gap-1 text-[11px] bg-[var(--tv-bg)]/88 backdrop-blur-[2px] border border-[var(--tv-border)]/80 rounded px-1 py-0.5 shadow-sm">
              <button
                type="button"
                onClick={() => {
                  const qty = Math.max(0.01, Number(quickQty) || 10);
                  const refP = quotes[symbol]?.price ?? (bars.length > 0 ? bars[bars.length - 1].close : undefined);
                  void placePaperOrder({ symbol, side: "sell", order_type: "market", qty, reference_price: refP });
                }}
                className="px-2 py-0.5 rounded bg-[#ef5350] text-white font-medium hover:opacity-90 cursor-pointer flex items-center gap-1"
                title="按当前市价一键卖出/做空"
              >
                <span className="font-mono">
                  {formatPrice(quotes[symbol]?.price ?? (bars.length > 0 ? bars[bars.length - 1].close : null))}
                </span>
                <span className="text-[10px]">卖</span>
              </button>
              <input
                type="number"
                min="0.01"
                step="any"
                value={quickQty}
                onChange={(e) => setQuickQty(e.target.value)}
                aria-label="快捷下单数量"
                className="w-11 text-center font-mono bg-[var(--tv-panel)] border border-[var(--tv-border)] rounded py-0.5 text-[11px] text-[var(--tv-text)] outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  const qty = Math.max(0.01, Number(quickQty) || 10);
                  const refP = quotes[symbol]?.price ?? (bars.length > 0 ? bars[bars.length - 1].close : undefined);
                  void placePaperOrder({ symbol, side: "buy", order_type: "market", qty, reference_price: refP });
                }}
                className="px-2 py-0.5 rounded bg-[#2962ff] text-white font-medium hover:opacity-90 cursor-pointer flex items-center gap-1"
                title="按当前市价一键买入/做多"
              >
                <span className="font-mono">
                  {formatPrice(quotes[symbol]?.price ?? (bars.length > 0 ? bars[bars.length - 1].close : null))}
                </span>
                <span className="text-[10px]">买</span>
              </button>

              {paperSnapshot?.positions.some((p) => p.symbol === symbol) && (
                <button
                  type="button"
                  onClick={() => {
                    const refP = quotes[symbol]?.price ?? (bars.length > 0 ? bars[bars.length - 1].close : undefined);
                    void closePaperPosition(symbol, refP);
                  }}
                  className="ml-0.5 px-1.5 py-0.5 rounded border border-[#ef5350]/60 text-[#ef5350] hover:bg-[#ef5350] hover:text-white text-[10px] cursor-pointer"
                  title="一键平掉当前标的持仓"
                >
                  平仓
                </button>
              )}
            </div>
          )}

          {/* 对比标的叠加图例 */}
          {compareSymbols.length > 0 && (
            <div className="pointer-events-auto flex flex-wrap items-center gap-1">
              {compareSymbols.map((cmp) => (
                <div
                  key={cmp.symbol}
                  className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--tv-bg)]/88 border border-[var(--tv-border)] text-[11px]"
                >
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: cmp.color }} />
                  <span className="font-medium">{cmp.symbol}</span>
                  <button
                    type="button"
                    onClick={() => removeCompareSymbol(cmp.symbol)}
                    className="text-[var(--tv-text-muted)] hover:text-[#ef5350] cursor-pointer"
                    title={`移除对比 ${cmp.symbol}`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* 已挂载 Pine 脚本图例行 */}
          {mountedScripts.map((sc) => (
            <div
              key={sc.id}
              className="pointer-events-auto flex items-center gap-1.5 px-2 py-0.5 rounded bg-[var(--tv-bg)]/85 border border-[var(--tv-border)]/80 backdrop-blur-[2px] text-[11px] shadow-sm max-w-full"
            >
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  sc.error ? "bg-[#ef5350]" : sc.running ? "bg-[#f59e0b] animate-pulse" : sc.visible ? "bg-[#26a69a]" : "bg-slate-500"
                }`}
              />
              <span className={`truncate max-w-[160px] sm:max-w-[240px] ${sc.visible ? "text-[var(--tv-text)]" : "text-[var(--tv-text-muted)] line-through"}`}>
                {sc.shortTitle || sc.name}
              </span>
              {sc.error && <span className="text-[10px] text-[#ef5350] truncate max-w-[140px]">报错</span>}
              {sc.inputMetas.length > 0 && (
                <button
                  type="button"
                  onClick={() => setEditingInputsScriptId(sc.id)}
                  title="脚本参数设置"
                  aria-label={`设置 ${sc.name} 参数`}
                  className="p-0.5 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] cursor-pointer"
                >
                  <Settings className="w-3 h-3" />
                </button>
              )}
              <button
                type="button"
                onClick={() => toggleMountedScriptVisible(sc.id)}
                title={sc.visible ? "隐藏叠加" : "显示叠加"}
                aria-label={`${sc.visible ? "隐藏" : "显示"} ${sc.name}`}
                className="p-0.5 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] cursor-pointer"
              >
                {sc.visible ? <Eye className="w-3 h-3 text-[#26a69a]" /> : <EyeOff className="w-3 h-3" />}
              </button>
              <button
                type="button"
                onClick={() => void unmountScript(sc.id)}
                title="从图表移除"
                aria-label={`移除 ${sc.name}`}
                className="p-0.5 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] hover:text-[#ef5350] cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* K 线实时收盘倒计时徽章 */}
      {isPaneActive && countdownText && (
        <div
          aria-label="K线收盘倒计时"
          className="pointer-events-none absolute top-1.5 right-[74px] z-20 px-1.5 py-0.5 rounded bg-[var(--tv-panel)]/90 border border-[var(--tv-border)] text-[10px] font-mono text-[var(--tv-accent)] shadow-sm"
          title="距离当前周期 K 线收盘剩余时间"
        >
          ⏱ {countdownText}
        </div>
      )}

      {/* Pine 9 宫格浮动仪表盘 */}
      {isPaneActive && visibilityLayers.scriptsAndPositions && <PineTableOverlay scripts={mountedScripts} />}

      {/* 放大镜框选后的复位缩放快捷按钮 */}
      {isPaneActive && isBoxZoomed && (
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => {
            chartRef.current?.timeScale().fitContent();
            setIsBoxZoomed(false);
          }}
          className="pointer-events-auto absolute bottom-9 right-[74px] z-20 flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--tv-panel)]/95 border border-[var(--tv-border)] text-[11px] text-[var(--tv-text)] hover:border-[var(--tv-accent)] shadow cursor-pointer"
          title="恢复默认时间视野"
        >
          <RotateCcw className="w-3 h-3 text-[var(--tv-accent)]" />
          <span>复位缩放</span>
        </button>
      )}

      {/* 拖放 .pine 文件提示蒙层 */}
      {fileDropActive && (
        <div className="pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center gap-2 bg-[#2962ff]/15 border-2 border-dashed border-[#2962ff] backdrop-blur-[1px]">
          <Upload className="w-7 h-7 text-[#2962ff]" />
          <div className="text-sm font-medium text-[var(--tv-text)]">松开鼠标导入并挂载 .pine 脚本到主图</div>
        </div>
      )}

      {/* 激活分屏的画线/回放操作提示与移动端触控按钮 */}
      {isPaneActive && replay.selectingCutPoint && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="pointer-events-auto absolute top-16 left-2 right-2 sm:right-auto z-20 flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-[#2962ff]/95 text-white text-[11px] shadow"
        >
          <span className="truncate">【回放选点】点击任意历史 K 线切入回放</span>
          <button
            onClick={exitReplay}
            className="px-2 py-0.5 rounded bg-black/25 hover:bg-black/40 text-white shrink-0 cursor-pointer"
          >
            取消
          </button>
        </div>
      )}

      {isPaneActive && !replay.selectingCutPoint && activeTool !== "crosshair" && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="pointer-events-auto absolute top-16 left-2 right-2 sm:right-auto z-20 flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-[#2962ff]/92 text-white text-[11px] shadow"
        >
          <span className="truncate">
            {activeTool === "path"
              ? `【${DRAWING_TOOL_LABELS[activeTool]}】点击加点（已点 ${draftCount}）`
              : activeTool === "brush" || activeTool === "highlighter"
                ? `【${DRAWING_TOOL_LABELS[activeTool]}】按住拖动自由绘制，松开完成`
                : activeTool === "zoom_box"
                  ? "【框选放大】按住拖出需要放大的区域"
                  : `【${DRAWING_TOOL_LABELS[activeTool]}】点击图表定位（${draftCount}/${requiredPts}）`}
          </span>
          <div className="flex items-center gap-1 shrink-0">
            {activeTool === "path" && draftCount >= 2 && (
              <button
                onClick={finishPathDrawing}
                className="px-2 py-0.5 rounded bg-[#26a69a] text-white font-medium cursor-pointer"
              >
                完成
              </button>
            )}
            <button
              onClick={() => setActiveTool("crosshair")}
              className="px-2 py-0.5 rounded bg-black/25 hover:bg-black/40 text-white cursor-pointer"
            >
              退出
            </button>
          </div>
        </div>
      )}

      {barsLoading && bars.length === 0 && (
        <div className="absolute inset-0 z-10 flex items-center justify-center text-xs text-[var(--tv-text-muted)]">
          正在拉取 {symbol} ({interval}) 行情...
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
