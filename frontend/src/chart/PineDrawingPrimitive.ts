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
import type {
  Bar,
  MountedScriptOverlay,
  PineBoxDrawing,
  PineLabelDrawing,
  PineLineDrawing,
  PineShapePoint,
} from "../types/market";

interface ResolvedBgStrip {
  x1: number;
  x2: number;
  color: string;
}

interface ResolvedFillStrip {
  pts: Array<{ x: number; topY: number; bottomY: number }>;
  color: string;
}

interface ResolvedBox {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  bgcolor: string;
  borderColor: string;
  borderWidth: number;
  borderStyle: string;
  text: string;
  textColor: string;
  fontSize: number;
  halign: string;
  valign: string;
}

interface ResolvedLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  width: number;
  style: string;
}

interface ResolvedShape {
  x: number;
  y: number;
  location: string;
  shape: string;
  char?: string;
  color: string;
  text: string;
  textcolor: string;
  sizePx: number;
}

interface ResolvedLabel {
  x: number;
  y: number;
  text: string;
  color: string;
  textcolor: string;
  style: string;
  fontSize: number;
}

interface RenderBundle {
  bgStrips: ResolvedBgStrip[];
  fills: ResolvedFillStrip[];
  boxes: ResolvedBox[];
  lines: ResolvedLine[];
  shapes: ResolvedShape[];
  labels: ResolvedLabel[];
}

function resolveSizePx(sz?: string): number {
  switch (sz) {
    case "tiny":
      return 10;
    case "small":
      return 11;
    case "normal":
      return 12;
    case "large":
      return 14;
    case "huge":
      return 16;
    default:
      return 11;
  }
}

export function computeLabelDrawRect(
  lb: Pick<ResolvedLabel, "x" | "y" | "style">,
  bw: number,
  bh: number,
  width: number,
  height: number
): { bx: number; by: number } | null {
  let bx = lb.x - bw / 2;
  let by = lb.y - bh / 2;
  if (lb.style.includes("label_up")) {
    by = lb.y + 6;
  } else if (lb.style.includes("label_down")) {
    by = lb.y - bh - 6;
  } else if (lb.style.includes("label_left")) {
    bx = lb.x + 8;
  } else if (lb.style.includes("label_right")) {
    bx = lb.x - bw - 8;
  }

  const isAnchoredHud =
    lb.style.includes("label_left") &&
    lb.x >= 0 &&
    lb.x <= width + 60 &&
    lb.y >= -bh &&
    lb.y <= height + bh;

  if (isAnchoredHud) {
    bx = Math.max(6, Math.min(width - bw - 6, bx));
    by = Math.max(6, Math.min(height - bh - 6, by));
    return { bx, by };
  }

  if (bx + bw <= 0 || bx >= width || by + bh <= 0 || by >= height) {
    return null;
  }
  return { bx, by };
}

function setCanvasDash(ctx: CanvasRenderingContext2D, style?: string) {
  if (!style) {
    ctx.setLineDash([]);
    return;
  }
  if (style.includes("dashed")) ctx.setLineDash([6, 4]);
  else if (style.includes("dotted")) ctx.setLineDash([2, 3]);
  else ctx.setLineDash([]);
}

class PineBottomRenderer implements IPrimitivePaneRenderer {
  private bundle: RenderBundle;

  constructor(bundle: RenderBundle) {
    this.bundle = bundle;
  }

  draw(): void {
    // 背景层、区间填充和结构矩形均在 drawBackground 绘制，避免遮挡 K 线
  }

  drawBackground(target: Parameters<NonNullable<IPrimitivePaneRenderer["drawBackground"]>>[0]): void {
    const { bgStrips, fills, boxes } = this.bundle;
    if (bgStrips.length === 0 && fills.length === 0 && boxes.length === 0) return;

    target.useMediaCoordinateSpace((scope) => {
      const ctx = scope.context;
      const width = scope.mediaSize.width;
      const height = scope.mediaSize.height;

      // 1. bgcolor 背景色带
      for (const s of bgStrips) {
        if (s.x2 < 0 || s.x1 > width) continue;
        ctx.fillStyle = s.color;
        ctx.fillRect(s.x1, 0, Math.max(1, s.x2 - s.x1), height);
      }

      // 2. fill() 双线区间渐变/色块填充
      for (const f of fills) {
        if (f.pts.length < 2) continue;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(f.pts[0].x, f.pts[0].topY);
        for (let i = 1; i < f.pts.length; i++) {
          ctx.lineTo(f.pts[i].x, f.pts[i].topY);
        }
        for (let i = f.pts.length - 1; i >= 0; i--) {
          ctx.lineTo(f.pts[i].x, f.pts[i].bottomY);
        }
        ctx.closePath();
        ctx.fillStyle = f.color;
        ctx.fill();
        ctx.restore();
      }

      // 3. box.new() 矩形区域与内嵌文案
      for (const b of boxes) {
        const left = Math.min(b.x1, b.x2);
        const right = Math.max(b.x1, b.x2);
        const top = Math.min(b.y1, b.y2);
        const bottom = Math.max(b.y1, b.y2);
        const w = Math.max(2, right - left);
        const h = Math.max(2, bottom - top);

        ctx.save();
        if (b.bgcolor && b.bgcolor !== "na") {
          ctx.fillStyle = b.bgcolor;
          ctx.fillRect(left, top, w, h);
        }
        if (b.borderWidth > 0 && b.borderColor && b.borderColor !== "na") {
          ctx.strokeStyle = b.borderColor;
          ctx.lineWidth = b.borderWidth;
          setCanvasDash(ctx, b.borderStyle);
          ctx.strokeRect(left, top, w, h);
        }
        if (b.text) {
          ctx.fillStyle = b.textColor || "#ffffff";
          ctx.font = `${b.fontSize}px -apple-system, BlinkMacSystemFont, sans-serif`;
          ctx.textAlign = b.halign === "left" ? "left" : b.halign === "right" ? "right" : "center";
          ctx.textBaseline = b.valign === "top" ? "top" : b.valign === "bottom" ? "bottom" : "middle";
          const tx = b.halign === "left" ? left + 4 : b.halign === "right" ? right - 4 : (left + right) / 2;
          const ty = b.valign === "top" ? top + 4 : b.valign === "bottom" ? bottom - 4 : (top + bottom) / 2;
          ctx.fillText(b.text, tx, ty);
        }
        ctx.restore();
      }
    });
  }
}

class PineTopRenderer implements IPrimitivePaneRenderer {
  private bundle: RenderBundle;

  constructor(bundle: RenderBundle) {
    this.bundle = bundle;
  }

  draw(target: Parameters<IPrimitivePaneRenderer["draw"]>[0]): void {
    const { lines, shapes, labels } = this.bundle;
    if (lines.length === 0 && shapes.length === 0 && labels.length === 0) return;

    target.useMediaCoordinateSpace((scope) => {
      const ctx = scope.context;
      const width = scope.mediaSize.width;
      const height = scope.mediaSize.height;

      // 1. line.new() 矢量线段
      for (const ln of lines) {
        ctx.save();
        ctx.strokeStyle = ln.color || "#2962ff";
        ctx.lineWidth = Math.max(1, ln.width || 1);
        setCanvasDash(ctx, ln.style);
        ctx.beginPath();
        ctx.moveTo(ln.x1, ln.y1);
        ctx.lineTo(ln.x2, ln.y2);
        ctx.stroke();
        ctx.restore();
      }

      // 2. plotshape() / plotchar() 离散信号图形
      for (const sh of shapes) {
        const cy = sh.y;
        const cx = sh.x;
        if (cx < -48 || cx > width + 48 || cy < -48 || cy > height + 48) continue;
        ctx.save();
        const r = Math.max(4, sh.sizePx * 0.45);
        ctx.fillStyle = sh.color;
        ctx.strokeStyle = sh.color;

        if (sh.char) {
          ctx.font = `bold ${Math.max(11, sh.sizePx + 2)}px -apple-system, BlinkMacSystemFont, sans-serif`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(sh.char, cx, cy);
        } else if (sh.shape.includes("triangle_up") || sh.shape.includes("arrow_up")) {
          ctx.beginPath();
          ctx.moveTo(cx, cy - r);
          ctx.lineTo(cx - r, cy + r);
          ctx.lineTo(cx + r, cy + r);
          ctx.closePath();
          ctx.fill();
        } else if (sh.shape.includes("triangle_down") || sh.shape.includes("arrow_down")) {
          ctx.beginPath();
          ctx.moveTo(cx, cy + r);
          ctx.lineTo(cx - r, cy - r);
          ctx.lineTo(cx + r, cy - r);
          ctx.closePath();
          ctx.fill();
        } else if (sh.shape.includes("diamond")) {
          ctx.beginPath();
          ctx.moveTo(cx, cy - r);
          ctx.lineTo(cx + r, cy);
          ctx.lineTo(cx, cy + r);
          ctx.lineTo(cx - r, cy);
          ctx.closePath();
          ctx.fill();
        } else if (sh.shape.includes("xcross") || sh.shape.includes("cross")) {
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          if (sh.shape.includes("xcross")) {
            ctx.moveTo(cx - r * 0.75, cy - r * 0.75);
            ctx.lineTo(cx + r * 0.75, cy + r * 0.75);
            ctx.moveTo(cx + r * 0.75, cy - r * 0.75);
            ctx.lineTo(cx - r * 0.75, cy + r * 0.75);
          } else {
            ctx.moveTo(cx - r, cy);
            ctx.lineTo(cx + r, cy);
            ctx.moveTo(cx, cy - r);
            ctx.lineTo(cx, cy + r);
          }
          ctx.stroke();
        } else if (sh.shape.includes("label_up") || sh.shape.includes("label_down")) {
          const isUp = sh.shape.includes("label_up");
          const labelTxt = sh.text || (isUp ? "▲" : "▼");
          ctx.font = `600 ${Math.max(9, sh.sizePx - 1)}px -apple-system, BlinkMacSystemFont, sans-serif`;
          const tw = ctx.measureText(labelTxt).width;
          const bw = tw + 8;
          const bh = 15;
          const bx = cx - bw / 2;
          const by = isUp ? cy - 2 : cy - bh + 2;
          ctx.beginPath();
          ctx.roundRect(bx, by, bw, bh, 3);
          ctx.fill();
          ctx.fillStyle = sh.textcolor || "#ffffff";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(labelTxt, cx, by + bh / 2);
          ctx.restore();
          continue;
        } else {
          ctx.beginPath();
          ctx.arc(cx, cy, r * 0.85, 0, Math.PI * 2);
          ctx.fill();
        }

        if (sh.text) {
          ctx.font = `600 ${Math.max(9, sh.sizePx - 1)}px -apple-system, BlinkMacSystemFont, sans-serif`;
          ctx.fillStyle = sh.textcolor || sh.color || "#e2e8f0";
          ctx.textAlign = "center";
          const isAbove = sh.location === "AboveBar" || sh.location === "Top";
          ctx.textBaseline = isAbove ? "bottom" : "top";
          ctx.fillText(sh.text, cx, isAbove ? cy - r - 2 : cy + r + 2);
        }
        ctx.restore();
      }

      // 3. label.new() 多行气泡标签与 Chart-Anchored HUD
      for (const lb of labels) {
        if (!lb.text) continue;
        ctx.save();
        const fontSize = lb.fontSize;
        ctx.font = `500 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
        const linesArr = lb.text.split("\n");
        const lineHeight = fontSize + 4;
        let maxW = 0;
        for (const l of linesArr) {
          maxW = Math.max(maxW, ctx.measureText(l).width);
        }
        const padX = 8;
        const padY = 5;
        const bw = maxW + padX * 2;
        const bh = linesArr.length * lineHeight + padY * 2;

        const rect = computeLabelDrawRect(lb, bw, bh, width, height);
        if (!rect) {
          ctx.restore();
          continue;
        }
        const { bx, by } = rect;

        if (!lb.style.includes("none")) {
          ctx.fillStyle = lb.color || "#0f172ae6";
          ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect(bx, by, bw, bh, 5);
          ctx.fill();
          ctx.stroke();
        }

        ctx.fillStyle = lb.textcolor || "#e2e8f0";
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        linesArr.forEach((lineTxt, idx) => {
          ctx.fillText(lineTxt, bx + padX, by + padY + idx * lineHeight);
        });
        ctx.restore();
      }
    });
  }
}

class PineBottomView implements IPrimitivePaneView {
  private bundle: RenderBundle = { bgStrips: [], fills: [], boxes: [], lines: [], shapes: [], labels: [] };

  setBundle(bundle: RenderBundle) {
    this.bundle = bundle;
  }

  zOrder(): PrimitivePaneViewZOrder {
    return "bottom";
  }

  renderer(): IPrimitivePaneRenderer | null {
    if (this.bundle.bgStrips.length === 0 && this.bundle.fills.length === 0 && this.bundle.boxes.length === 0) {
      return null;
    }
    return new PineBottomRenderer(this.bundle);
  }
}

class PineTopView implements IPrimitivePaneView {
  private bundle: RenderBundle = { bgStrips: [], fills: [], boxes: [], lines: [], shapes: [], labels: [] };

  setBundle(bundle: RenderBundle) {
    this.bundle = bundle;
  }

  zOrder(): PrimitivePaneViewZOrder {
    return "top";
  }

  renderer(): IPrimitivePaneRenderer | null {
    if (this.bundle.lines.length === 0 && this.bundle.shapes.length === 0 && this.bundle.labels.length === 0) {
      return null;
    }
    return new PineTopRenderer(this.bundle);
  }
}

/**
 * 在主图挂载渲染来自所有可见 Pine 脚本的 bgcolor / fill / plotshape / plotchar / line / label / box 图形。
 */
export class PineDrawingPrimitive implements ISeriesPrimitive<Time> {
  private chart: IChartApi | null = null;
  private series: ISeriesApi<SeriesType, Time> | null = null;
  private requestUpdate: (() => void) | null = null;
  private bottomView = new PineBottomView();
  private topView = new PineTopView();
  private bars: Bar[] = [];
  private scripts: MountedScriptOverlay[] = [];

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

  setState(bars: Bar[], scripts: MountedScriptOverlay[]): void {
    this.bars = bars;
    this.scripts = scripts;
    this.updateAllViews();
    this.requestUpdate?.();
  }

  updateAllViews(): void {
    const empty: RenderBundle = { bgStrips: [], fills: [], boxes: [], lines: [], shapes: [], labels: [] };
    if (!this.chart || !this.series || this.bars.length === 0) {
      this.bottomView.setBundle(empty);
      this.topView.setBundle(empty);
      return;
    }

    const visibleScripts = this.scripts.filter((s) => s.visible);
    if (visibleScripts.length === 0) {
      this.bottomView.setBundle(empty);
      this.topView.setBundle(empty);
      return;
    }

    const tsApi = this.chart.timeScale();
    const chartWidth = this.chart.chartElement().clientWidth || 1200;
    const chartHeight = this.chart.chartElement().clientHeight || 500;

    // 计算相邻两根柱子的平均像素间距，用于 bar_index 右侧外推与 bgcolor 条宽
    let barSpacing = 6;
    if (this.bars.length >= 2) {
      const xA = tsApi.timeToCoordinate(this.bars[this.bars.length - 2].ts as Time);
      const xB = tsApi.timeToCoordinate(this.bars[this.bars.length - 1].ts as Time);
      if (xA !== null && xB !== null && xB > xA) {
        barSpacing = Math.max(2, xB - xA);
      }
    }
    const halfSpacing = Math.max(1, barSpacing / 2);

    const barByTs = new Map<number, Bar>();
    this.bars.forEach((b) => barByTs.set(b.ts, b));

    const resolveX = (xVal: number, xloc?: string): number | null => {
      if (xloc === "bt" || xloc === "bar_time" || Math.abs(xVal) > 1e8) {
        const sec = xVal > 1e12 ? Math.floor(xVal / 1000) : Math.floor(xVal);
        return tsApi.timeToCoordinate(sec as Time);
      }
      const idx = Math.round(xVal);
      if (idx >= 0 && idx < this.bars.length) {
        return tsApi.timeToCoordinate(this.bars[idx].ts as Time);
      }
      if (idx >= this.bars.length) {
        const lastX = tsApi.timeToCoordinate(this.bars[this.bars.length - 1].ts as Time);
        return lastX !== null ? lastX + (idx - (this.bars.length - 1)) * barSpacing : null;
      }
      const firstX = tsApi.timeToCoordinate(this.bars[0].ts as Time);
      return firstX !== null ? firstX + idx * barSpacing : null;
    };

    const bundle: RenderBundle = { bgStrips: [], fills: [], boxes: [], lines: [], shapes: [], labels: [] };

    for (const sc of visibleScripts) {
      if (!sc.overlay && sc.plots.every((p) => p.pane === "sub")) {
        // 副图指标的矢量要素如标记为非叠加主图时仍允许绘制显式 overlay 元素，这里只跳过无需求
      }

      // 1. bgcolor
      for (const bg of sc.bgcolors) {
        const x = tsApi.timeToCoordinate(bg.time as Time);
        if (x !== null) {
          bundle.bgStrips.push({ x1: x - halfSpacing, x2: x + halfSpacing, color: bg.color });
        }
      }

      // 2. fill(p1, p2) 按颜色分段切片填充（兼容动态颜色切换如 EMA Ribbon Fill）
      for (const fl of sc.fills) {
        let curColor = "";
        let curPts: Array<{ x: number; topY: number; bottomY: number }> = [];
        for (const pt of fl.points) {
          const x = tsApi.timeToCoordinate(pt.time as Time);
          const topY = this.series.priceToCoordinate(pt.top);
          const bottomY = this.series.priceToCoordinate(pt.bottom);
          if (x === null || topY === null || bottomY === null) {
            if (curPts.length >= 2) {
              bundle.fills.push({ pts: curPts, color: curColor });
            }
            curPts = [];
            curColor = "";
            continue;
          }
          if (pt.color !== curColor && curPts.length >= 2) {
            // 衔接最后一个点保证多空色块之间无裂缝
            curPts.push({ x, topY, bottomY });
            bundle.fills.push({ pts: curPts, color: curColor });
            curPts = [{ x, topY, bottomY }];
          } else {
            curPts.push({ x, topY, bottomY });
          }
          curColor = pt.color;
        }
        if (curPts.length >= 2) {
          bundle.fills.push({ pts: curPts, color: curColor });
        }
      }

      // 3. box.new
      for (const bx of sc.boxes as PineBoxDrawing[]) {
        const x1 = resolveX(bx.left, bx.xloc);
        let x2 = resolveX(bx.right, bx.xloc);
        const y1 = this.series.priceToCoordinate(bx.top);
        const y2 = this.series.priceToCoordinate(bx.bottom);
        if (x1 === null || x2 === null || y1 === null || y2 === null) continue;
        if (bx.extend === "right" || bx.extend === "r" || bx.extend === "both") {
          x2 = Math.max(x2, chartWidth - 65);
        }
        bundle.boxes.push({
          x1,
          y1,
          x2,
          y2,
          bgcolor: bx.bgcolor,
          borderColor: bx.border_color,
          borderWidth: bx.border_width ?? 1,
          borderStyle: bx.border_style ?? "solid",
          text: bx.text ?? "",
          textColor: bx.text_color ?? "#ffffff",
          fontSize: resolveSizePx(bx.text_size),
          halign: bx.text_halign ?? "center",
          valign: bx.text_valign ?? "center",
        });
      }

      // 4. line.new
      for (const ln of sc.lines as PineLineDrawing[]) {
        let x1 = resolveX(ln.x1, ln.xloc);
        let x2 = resolveX(ln.x2, ln.xloc);
        const rawY1 = this.series.priceToCoordinate(ln.y1);
        const rawY2 = this.series.priceToCoordinate(ln.y2);
        if (x1 === null || x2 === null || rawY1 === null || rawY2 === null) continue;
        let y1: number = rawY1;
        let y2: number = rawY2;
        const dx = x2 - x1;
        const dy = y2 - y1;
        if (ln.extend === "r" || ln.extend === "right" || ln.extend === "b" || ln.extend === "both") {
          if (Math.abs(dx) > 0.5) {
            const slope = dy / dx;
            const targetX = chartWidth - 65;
            if (targetX > x2) {
              y2 = y1 + slope * (targetX - x1);
              x2 = targetX;
            }
          }
        }
        if (ln.extend === "l" || ln.extend === "left" || ln.extend === "b" || ln.extend === "both") {
          if (Math.abs(dx) > 0.5) {
            const slope = dy / dx;
            y1 = y2 + slope * (0 - x2);
            x1 = 0;
          }
        }
        bundle.lines.push({
          x1,
          y1,
          x2,
          y2,
          color: ln.color,
          width: ln.width ?? 1,
          style: ln.style ?? "solid",
        });
      }

      // 5. plotshape / plotchar（同一 bar 上多个标记自动纵向错开避免文字重叠）
      const slotOffsetAbove = new Map<number, number>();
      const slotOffsetBelow = new Map<number, number>();
      for (const sh of sc.shapes as PineShapePoint[]) {
        const bar = barByTs.get(sh.time);
        const x = tsApi.timeToCoordinate(sh.time as Time);
        if (!bar || x === null) continue;

        let y: number | null = null;
        if (sh.location === "AboveBar") {
          const baseY = this.series.priceToCoordinate(bar.high);
          if (baseY !== null) {
            const count = slotOffsetAbove.get(sh.time) ?? 0;
            slotOffsetAbove.set(sh.time, count + 1);
            y = baseY - 12 - count * 20;
          }
        } else if (sh.location === "BelowBar") {
          const baseY = this.series.priceToCoordinate(bar.low);
          if (baseY !== null) {
            const count = slotOffsetBelow.get(sh.time) ?? 0;
            slotOffsetBelow.set(sh.time, count + 1);
            y = baseY + 12 + count * 20;
          }
        } else if (sh.location === "Top") {
          y = 26;
        } else if (sh.location === "Bottom") {
          y = chartHeight - 28;
        } else {
          y = this.series.priceToCoordinate(bar.close);
        }
        if (y === null) continue;

        bundle.shapes.push({
          x,
          y,
          location: sh.location,
          shape: sh.shape,
          char: sh.char,
          color: sh.color,
          text: sh.text,
          textcolor: sh.textcolor,
          sizePx: resolveSizePx(sh.size),
        });
      }

      // 6. label.new
      for (const lb of sc.labels as PineLabelDrawing[]) {
        const x = resolveX(lb.x, lb.xloc);
        let y: number | null = null;
        if (lb.yloc === "ab" || lb.yloc === "abovebar") {
          const idx = Math.min(this.bars.length - 1, Math.max(0, Math.round(lb.x)));
          const bar = lb.xloc === "bt" ? barByTs.get(toSecSafe(lb.x)) : this.bars[idx];
          const py = bar ? this.series.priceToCoordinate(bar.high) : null;
          y = py !== null ? py - 14 : null;
        } else if (lb.yloc === "bl" || lb.yloc === "belowbar") {
          const idx = Math.min(this.bars.length - 1, Math.max(0, Math.round(lb.x)));
          const bar = lb.xloc === "bt" ? barByTs.get(toSecSafe(lb.x)) : this.bars[idx];
          const py = bar ? this.series.priceToCoordinate(bar.low) : null;
          y = py !== null ? py + 14 : null;
        } else {
          y = this.series.priceToCoordinate(lb.y);
        }
        if (x === null || y === null) continue;
        bundle.labels.push({
          x,
          y,
          text: lb.text,
          color: lb.color,
          textcolor: lb.textcolor,
          style: lb.style ?? "style_label_up",
          fontSize: resolveSizePx(lb.size),
        });
      }
    }

    this.bottomView.setBundle(bundle);
    this.topView.setBundle(bundle);
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [this.bottomView, this.topView];
  }
}

function toSecSafe(val: number): number {
  return val > 1e12 ? Math.floor(val / 1000) : Math.floor(val);
}
