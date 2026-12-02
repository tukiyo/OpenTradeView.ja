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
import type { DrawingObject, DrawingPoint } from "../types/market";

interface RenderedLine {
  id: string;
  tool_type: "horizontal_line" | "trend_line";
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  lineWidth: number;
  selected: boolean;
}

class DrawingPaneRenderer implements IPrimitivePaneRenderer {
  private lines: RenderedLine[];
  private draftLine: RenderedLine | null;

  constructor(lines: RenderedLine[], draftLine: RenderedLine | null) {
    this.lines = lines;
    this.draftLine = draftLine;
  }

  draw(target: Parameters<IPrimitivePaneRenderer["draw"]>[0]): void {
    if (this.lines.length === 0 && !this.draftLine) return;
    target.useMediaCoordinateSpace((scope) => {
      const ctx = scope.context;
      const width = scope.mediaSize.width;
      const all = this.draftLine ? [...this.lines, this.draftLine] : this.lines;

      for (const line of all) {
        ctx.save();
        ctx.strokeStyle = line.color;
        ctx.lineWidth = line.lineWidth;
        if (line.tool_type === "horizontal_line") {
          ctx.beginPath();
          ctx.moveTo(0, line.y1);
          ctx.lineTo(width, line.y1);
          ctx.stroke();
          if (line.selected) {
            this.drawAnchor(ctx, Math.min(width - 40, Math.max(40, line.x1)), line.y1, line.color);
          }
        } else {
          ctx.beginPath();
          ctx.moveTo(line.x1, line.y1);
          ctx.lineTo(line.x2, line.y2);
          ctx.stroke();
          if (line.selected) {
            this.drawAnchor(ctx, line.x1, line.y1, line.color);
            this.drawAnchor(ctx, line.x2, line.y2, line.color);
          }
        }
        ctx.restore();
      }
    });
  }

  private drawAnchor(ctx: CanvasRenderingContext2D, x: number, y: number, color: string) {
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
}

class DrawingPaneView implements IPrimitivePaneView {
  private lines: RenderedLine[] = [];
  private draftLine: RenderedLine | null = null;

  setLines(lines: RenderedLine[], draftLine: RenderedLine | null) {
    this.lines = lines;
    this.draftLine = draftLine;
  }

  zOrder(): PrimitivePaneViewZOrder {
    return "top";
  }

  renderer(): IPrimitivePaneRenderer | null {
    if (this.lines.length === 0 && !this.draftLine) return null;
    return new DrawingPaneRenderer(this.lines, this.draftLine);
  }
}

function pointToSegmentDist(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  if (dx === 0 && dy === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

/**
 * 负责水平线与趋势线的 Canvas 绘制与坐标命中检测。
 */
export class DrawingPrimitive implements ISeriesPrimitive<Time> {
  private chart: IChartApi | null = null;
  private series: ISeriesApi<SeriesType, Time> | null = null;
  private requestUpdate: (() => void) | null = null;
  private view = new DrawingPaneView();
  private drawings: DrawingObject[] = [];
  private selectedId: string | null = null;
  private draftPoints: DrawingPoint[] = [];
  private renderedLines: RenderedLine[] = [];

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

  setState(drawings: DrawingObject[], selectedId: string | null, draftPoints: DrawingPoint[]): void {
    this.drawings = drawings;
    this.selectedId = selectedId;
    this.draftPoints = draftPoints;
    this.updateAllViews();
    this.requestUpdate?.();
  }

  updateAllViews(): void {
    if (!this.chart || !this.series) {
      this.renderedLines = [];
      this.view.setLines([], null);
      return;
    }

    const tsApi = this.chart.timeScale();
    const lines: RenderedLine[] = [];

    for (const d of this.drawings) {
      if (!d.visible || d.points.length === 0) continue;
      const p1 = d.points[0];
      const y1 = this.series.priceToCoordinate(p1.price);
      if (y1 === null) continue;
      const x1 = tsApi.timeToCoordinate(p1.time as Time) ?? 80;

      if (d.tool_type === "horizontal_line") {
        lines.push({
          id: d.id,
          tool_type: "horizontal_line",
          x1,
          y1,
          x2: x1,
          y2: y1,
          color: d.style.color || "#2962ff",
          lineWidth: d.style.lineWidth || 2,
          selected: d.id === this.selectedId,
        });
      } else if (d.points.length >= 2) {
        const p2 = d.points[1];
        const x2 = tsApi.timeToCoordinate(p2.time as Time);
        const y2 = this.series.priceToCoordinate(p2.price);
        if (x2 === null || y2 === null) continue;
        lines.push({
          id: d.id,
          tool_type: "trend_line",
          x1,
          y1,
          x2,
          y2,
          color: d.style.color || "#2962ff",
          lineWidth: d.style.lineWidth || 2,
          selected: d.id === this.selectedId,
        });
      }
    }

    let draft: RenderedLine | null = null;
    if (this.draftPoints.length === 2) {
      const x1 = tsApi.timeToCoordinate(this.draftPoints[0].time as Time);
      const y1 = this.series.priceToCoordinate(this.draftPoints[0].price);
      const x2 = tsApi.timeToCoordinate(this.draftPoints[1].time as Time);
      const y2 = this.series.priceToCoordinate(this.draftPoints[1].price);
      if (x1 !== null && y1 !== null && x2 !== null && y2 !== null) {
        draft = {
          id: "__draft__",
          tool_type: "trend_line",
          x1,
          y1,
          x2,
          y2,
          color: "#2962ff",
          lineWidth: 2,
          selected: true,
        };
      }
    }

    this.renderedLines = lines;
    this.view.setLines(lines, draft);
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [this.view];
  }

  /**
   * 命中测试：返回命中的画线 ID 及是否命中某个锚点索引（用于后续拖拽编辑）。
   */
  hitTestDrawing(x: number, y: number): { id: string; anchorIndex: number | null } | null {
    const threshold = 7;
    for (let i = this.renderedLines.length - 1; i >= 0; i--) {
      const line = this.renderedLines[i];
      if (line.tool_type === "horizontal_line") {
        if (Math.abs(y - line.y1) <= threshold) {
          return { id: line.id, anchorIndex: 0 };
        }
      } else {
        if (Math.hypot(x - line.x1, y - line.y1) <= threshold) {
          return { id: line.id, anchorIndex: 0 };
        }
        if (Math.hypot(x - line.x2, y - line.y2) <= threshold) {
          return { id: line.id, anchorIndex: 1 };
        }
        if (pointToSegmentDist(x, y, line.x1, line.y1, line.x2, line.y2) <= threshold) {
          return { id: line.id, anchorIndex: null };
        }
      }
    }
    return null;
  }
}
