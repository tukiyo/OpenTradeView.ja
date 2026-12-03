import type {
  IChartApi,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  PrimitivePaneViewZOrder,
  SeriesAttachedParameter,
  SeriesType,
  Time,
} from "lightweight-charts";
import type { Bar, DrawingObject, DrawingPoint, DrawingTool } from "../types/market";
import { projectDrawing, renderDrawingItem, type RenderedDrawing } from "./drawingRenderers";

class DrawingPaneRenderer implements IPrimitivePaneRenderer {
  constructor(
    private items: RenderedDrawing[],
    private chart: IChartApi,
    private series: ISeriesApi<SeriesType, Time>,
    private bars: Bar[]
  ) {}

  draw(target: Parameters<IPrimitivePaneRenderer["draw"]>[0]): void {
    if (this.items.length === 0) return;
    target.useMediaCoordinateSpace((scope) => {
      const ctx = scope.context;
      const { width, height } = scope.mediaSize;
      for (const item of this.items) {
        renderDrawingItem(ctx, item, width, height, this.chart, this.series, this.bars);
      }
    });
  }
}

class DrawingPaneView implements IPrimitivePaneView {
  private items: RenderedDrawing[] = [];
  private chart: IChartApi | null = null;
  private series: ISeriesApi<SeriesType, Time> | null = null;
  private bars: Bar[] = [];

  setContext(
    items: RenderedDrawing[],
    chart: IChartApi | null,
    series: ISeriesApi<SeriesType, Time> | null,
    bars: Bar[]
  ) {
    this.items = items;
    this.chart = chart;
    this.series = series;
    this.bars = bars;
  }

  zOrder(): PrimitivePaneViewZOrder {
    return "top";
  }

  renderer(): IPrimitivePaneRenderer | null {
    if (this.items.length === 0 || !this.chart || !this.series) return null;
    return new DrawingPaneRenderer(this.items, this.chart, this.series, this.bars);
  }
}

function pointToSegmentDist(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  if (dx === 0 && dy === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export class DrawingPrimitive implements ISeriesPrimitive<Time> {
  private chart: IChartApi | null = null;
  private series: ISeriesApi<SeriesType, Time> | null = null;
  private requestUpdate: (() => void) | null = null;
  private view = new DrawingPaneView();

  private drawings: DrawingObject[] = [];
  private bars: Bar[] = [];
  private selectedId: string | null = null;
  private allVisible = true;
  private draftTool: DrawingTool = "crosshair";
  private draftPoints: DrawingPoint[] = [];
  private measurePoints: DrawingPoint[] = [];
  private renderedItems: RenderedDrawing[] = [];

  attached(param: SeriesAttachedParameter<Time, SeriesType>): void {
    this.chart = param.chart;
    this.series = param.series;
    this.requestUpdate = param.requestUpdate;
    this.updateAllViews();
  }

  detached(): void {
    this.chart = null;
    this.series = null;
    this.requestUpdate = null;
  }

  setState(params: {
    drawings: DrawingObject[];
    bars: Bar[];
    selectedId: string | null;
    allVisible: boolean;
    draftTool?: DrawingTool;
    draftPoints?: DrawingPoint[];
    measurePoints?: DrawingPoint[];
  }): void {
    this.drawings = params.drawings;
    this.bars = params.bars;
    this.selectedId = params.selectedId;
    this.allVisible = params.allVisible;
    this.draftTool = params.draftTool ?? "crosshair";
    this.draftPoints = params.draftPoints ?? [];
    this.measurePoints = params.measurePoints ?? [];
    this.updateAllViews();
    this.requestUpdate?.();
  }

  updateAllViews(): void {
    if (!this.chart || !this.series) {
      this.renderedItems = [];
      this.view.setContext([], null, null, []);
      return;
    }

    const items: RenderedDrawing[] = [];
    if (this.allVisible) {
      for (const d of this.drawings) {
        if (!d.visible) continue;
        const proj = projectDrawing(d, this.chart, this.series, d.id === this.selectedId);
        if (proj) items.push(proj);
      }
    }

    if (this.draftPoints.length > 0 && this.draftTool !== "crosshair" && this.draftTool !== "measure") {
      const proj = projectDrawing(
        {
          id: "__draft__",
          tool_type: this.draftTool,
          points: this.draftPoints,
          style: { color: "#2962ff", lineWidth: 2 },
          locked: false,
          isDraft: true,
        },
        this.chart,
        this.series,
        true
      );
      if (proj) items.push(proj);
    }

    if (this.measurePoints.length === 2) {
      const proj = projectDrawing(
        {
          id: "__measure__",
          tool_type: "measure" as unknown as DrawingObject["tool_type"],
          points: this.measurePoints,
          style: { color: "#2962ff", lineWidth: 1.5 },
          locked: false,
          isDraft: true,
        },
        this.chart,
        this.series,
        false
      );
      if (proj) items.push({ ...proj, tool_type: "measure" });
    }

    this.renderedItems = items;
    this.view.setContext(items, this.chart, this.series, this.bars);
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [this.view];
  }

  /**
   * 命中测试：优先检测锚点，再检测图形主体，返回对象 ID 与锚点索引（null 表示命中整体）。
   */
  hitTestDrawing(x: number, y: number, tolerance = 8): { id: string; anchorIndex: number | null } | null {
    if (!this.allVisible) return null;
    const anchorThreshold = tolerance;
    const bodyThreshold = Math.max(7, tolerance - 1);
    const boxPad = Math.max(6, bodyThreshold);

    for (let i = this.renderedItems.length - 1; i >= 0; i--) {
      const item = this.renderedItems[i];
      if (item.isDraft) continue;
      const pts = item.screenPoints;

      // 1. 优先命中锚点（水平/垂直线与大量自由手绘轨迹除外）
      const skipPerAnchor =
        item.tool_type === "horizontal_line" ||
        item.tool_type === "vertical_line" ||
        item.tool_type === "brush" ||
        item.tool_type === "highlighter";
      if (!skipPerAnchor) {
        for (let idx = 0; idx < pts.length; idx++) {
          if (Math.hypot(x - pts[idx].x, y - pts[idx].y) <= anchorThreshold) {
            return { id: item.id, anchorIndex: idx };
          }
        }
      }

      // 2. 命中主体
      if (item.tool_type === "horizontal_line") {
        if (Math.abs(y - pts[0].y) <= bodyThreshold) return { id: item.id, anchorIndex: 0 };
      } else if (item.tool_type === "horizontal_ray") {
        if (x >= pts[0].x - boxPad && Math.abs(y - pts[0].y) <= bodyThreshold) {
          return { id: item.id, anchorIndex: 0 };
        }
      } else if (item.tool_type === "vertical_line") {
        if (Math.abs(x - pts[0].x) <= bodyThreshold) return { id: item.id, anchorIndex: 0 };
      } else if (
        item.tool_type === "arrow_up" ||
        item.tool_type === "arrow_down"
      ) {
        if (Math.hypot(x - pts[0].x, y - pts[0].y) <= Math.max(14, anchorThreshold)) {
          return { id: item.id, anchorIndex: 0 };
        }
      } else if (
        item.tool_type === "text_note" ||
        item.tool_type === "anchored_vwap" ||
        item.tool_type === "price_label"
      ) {
        if (x >= pts[0].x - 10 && x <= pts[0].x + 150 && Math.abs(y - pts[0].y) <= 16) {
          return { id: item.id, anchorIndex: 0 };
        }
      } else if (item.tool_type === "fib_circles" || item.tool_type === "fib_spiral") {
        if (pts.length >= 2) {
          const r = Math.max(16, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
          if (Math.hypot(x - pts[0].x, y - pts[0].y) <= r + boxPad) {
            return { id: item.id, anchorIndex: null };
          }
        }
      } else if (
        item.tool_type === "rectangle" ||
        item.tool_type === "ellipse" ||
        item.tool_type === "triangle" ||
        item.tool_type === "gann_box" ||
        item.tool_type === "gann_square" ||
        item.tool_type === "gann_square_fixed" ||
        item.tool_type === "gann_fan" ||
        item.tool_type === "fib_speed_fan" ||
        item.tool_type === "fib_speed_arcs" ||
        item.tool_type === "fib_time_zone" ||
        item.tool_type === "fib_channel" ||
        item.tool_type === "frvp" ||
        item.tool_type === "fib_retracement" ||
        item.tool_type === "price_range" ||
        item.tool_type === "date_range" ||
        item.tool_type === "date_price_range"
      ) {
        if (item.bounds) {
          const { x1, y1, x2, y2 } = item.bounds;
          const rightBound = item.tool_type === "fib_retracement" ? Math.max(x2, x1 + 180) : x2;
          if (x >= x1 - boxPad && x <= rightBound + boxPad && y >= y1 - boxPad && y <= y2 + boxPad) {
            return { id: item.id, anchorIndex: null };
          }
        }
      } else if (item.tool_type === "long_position" || item.tool_type === "short_position") {
        if (pts.length >= 3) {
          const boxLeft = Math.min(pts[0].x, pts[1].x);
          const boxRight = boxLeft + Math.max(90, Math.abs(pts[1].x - pts[0].x));
          const top = Math.min(pts[0].y, pts[1].y, pts[2].y);
          const bot = Math.max(pts[0].y, pts[1].y, pts[2].y);
          if (x >= boxLeft - boxPad && x <= boxRight + boxPad && y >= top - boxPad && y <= bot + boxPad) {
            return { id: item.id, anchorIndex: null };
          }
        }
      } else if (pts.length >= 2) {
        const hitDist = item.tool_type === "highlighter" ? Math.max(12, bodyThreshold) : bodyThreshold;
        for (let k = 0; k < pts.length - 1; k++) {
          if (pointToSegmentDist(x, y, pts[k].x, pts[k].y, pts[k + 1].x, pts[k + 1].y) <= hitDist) {
            return { id: item.id, anchorIndex: null };
          }
        }
        if (item.tool_type === "ray") {
          const dist = pointToSegmentDist(
            x,
            y,
            pts[0].x,
            pts[0].y,
            pts[0].x + (pts[1].x - pts[0].x) * 20,
            pts[0].y + (pts[1].y - pts[0].y) * 20
          );
          if (dist <= bodyThreshold) return { id: item.id, anchorIndex: null };
        } else if (item.tool_type === "extended_line") {
          const dx = pts[1].x - pts[0].x;
          const dy = pts[1].y - pts[0].y;
          const dist = pointToSegmentDist(
            x,
            y,
            pts[0].x - dx * 20,
            pts[0].y - dy * 20,
            pts[0].x + dx * 20,
            pts[0].y + dy * 20
          );
          if (dist <= bodyThreshold) return { id: item.id, anchorIndex: null };
        }
      }
    }

    return null;
  }
}
