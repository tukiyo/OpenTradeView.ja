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
import type { Bar } from "../types/market";

interface SessionStrip {
  x1: number;
  x2: number;
  color: string;
}

const SESSION_COLORS: Record<string, string> = {
  overnight: "rgba(99, 102, 241, 0.11)", // 夜盘 21:00 - 04:00 ET
  pre: "rgba(245, 158, 11, 0.09)",       // 盘前 04:00 - 09:30 ET
  post: "rgba(139, 92, 246, 0.09)",      // 盘后 16:00 - 20:00 ET
};

class SessionHighlightRenderer implements IPrimitivePaneRenderer {
  private strips: SessionStrip[];

  constructor(strips: SessionStrip[]) {
    this.strips = strips;
  }

  draw(): void {
    // 全部绘制放在 drawBackground 中，确保不遮挡 K 线蜡烛
  }

  drawBackground(target: Parameters<NonNullable<IPrimitivePaneRenderer["drawBackground"]>>[0]): void {
    if (this.strips.length === 0) return;
    target.useMediaCoordinateSpace((scope) => {
      const ctx = scope.context;
      const height = scope.mediaSize.height;
      for (const strip of this.strips) {
        ctx.fillStyle = strip.color;
        ctx.fillRect(strip.x1, 0, Math.max(1, strip.x2 - strip.x1), height);
      }
    });
  }
}

class SessionHighlightView implements IPrimitivePaneView {
  private strips: SessionStrip[] = [];

  setStrips(strips: SessionStrip[]) {
    this.strips = strips;
  }

  zOrder(): PrimitivePaneViewZOrder {
    return "bottom";
  }

  renderer(): IPrimitivePaneRenderer | null {
    if (this.strips.length === 0) return null;
    return new SessionHighlightRenderer(this.strips);
  }
}

/**
 * 在 K 线底层绘制美股 23/5 夜盘、盘前、盘后交易时段背景着色条带。
 */
export class SessionHighlightPrimitive implements ISeriesPrimitive<Time> {
  private chart: IChartApi | null = null;
  private series: ISeriesApi<SeriesType, Time> | null = null;
  private requestUpdate: (() => void) | null = null;
  private view = new SessionHighlightView();
  private bars: Bar[] = [];
  private enabled = true;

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

  setData(bars: Bar[], enabled: boolean): void {
    this.bars = bars;
    this.enabled = enabled;
    this.updateAllViews();
    this.requestUpdate?.();
  }

  updateAllViews(): void {
    if (!this.chart || !this.series || !this.enabled || this.bars.length === 0) {
      this.view.setStrips([]);
      return;
    }

    const tsApi = this.chart.timeScale();
    const strips: SessionStrip[] = [];
    let currentColor: string | null = null;
    let startX = 0;
    let lastX = 0;

    // 估算相邻柱子的半宽度用于连续填充色带
    let halfBarWidth = 3;
    if (this.bars.length >= 2) {
      const c1 = tsApi.timeToCoordinate(this.bars[this.bars.length - 2].ts as Time);
      const c2 = tsApi.timeToCoordinate(this.bars[this.bars.length - 1].ts as Time);
      if (c1 !== null && c2 !== null && c2 > c1) {
        halfBarWidth = Math.max(1, (c2 - c1) / 2);
      }
    }

    for (const bar of this.bars) {
      const color = SESSION_COLORS[bar.session] ?? null;
      const x = tsApi.timeToCoordinate(bar.ts as Time);
      if (x === null) continue;

      if (color === currentColor) {
        if (currentColor !== null) {
          lastX = x + halfBarWidth;
        }
      } else {
        if (currentColor !== null) {
          strips.push({ x1: startX, x2: lastX, color: currentColor });
        }
        currentColor = color;
        if (color !== null) {
          startX = x - halfBarWidth;
          lastX = x + halfBarWidth;
        }
      }
    }
    if (currentColor !== null) {
      strips.push({ x1: startX, x2: lastX, color: currentColor });
    }

    this.view.setStrips(strips);
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [this.view];
  }
}
