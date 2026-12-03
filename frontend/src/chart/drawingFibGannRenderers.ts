import type { IChartApi, ISeriesApi, SeriesType, Time } from "lightweight-charts";
import { computeFibSpiralPoints, computeFibTimeZoneOffsets } from "../utils/drawingMath";
import { formatPrice } from "../utils/time";
import { drawBadge, withAlpha, type RenderedDrawing } from "./drawingRenderers";

const FIB_CHANNEL_RATIOS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1.0, 1.618];
const FIB_FAN_RATIOS = [0.236, 0.382, 0.5, 0.618, 0.786, 1.0];
const FIB_ARC_RATIOS = [0.382, 0.5, 0.618, 0.786, 1.0, 1.618];
const GANN_FAN_SLOPES: Array<{ label: string; kx: number; ky: number; color: string }> = [
  { label: "8×1", kx: 1, ky: 8, color: "#64748b" },
  { label: "4×1", kx: 1, ky: 4, color: "#0ea5e9" },
  { label: "3×1", kx: 1, ky: 3, color: "#22c55e" },
  { label: "2×1", kx: 1, ky: 2, color: "#eab308" },
  { label: "1×1", kx: 1, ky: 1, color: "#ef5350" },
  { label: "1×2", kx: 2, ky: 1, color: "#f97316" },
  { label: "1×3", kx: 3, ky: 1, color: "#a855f7" },
  { label: "1×4", kx: 4, ky: 1, color: "#3b82f6" },
  { label: "1×8", kx: 8, ky: 1, color: "#64748b" },
];

function extendRayToEdge(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  dx: number,
  dy: number,
  width: number,
  height: number
) {
  if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) return;
  const scale = Math.max(width, height) * 2.5 / Math.hypot(dx, dy);
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x0 + dx * scale, y0 + dy * scale);
  ctx.stroke();
}

/**
 * 渲染 M7 新增的 12 项专业斐波那契与江恩分析工具。返回 true 表示已匹配并渲染。
 */
export function renderFibGannTool(
  ctx: CanvasRenderingContext2D,
  item: RenderedDrawing,
  width: number,
  height: number,
  chart: IChartApi,
  series: ISeriesApi<SeriesType, Time>
): boolean {
  const color = item.style.color || "#2962ff";
  const lineWidth = item.style.lineWidth || 1.5;
  const pts = item.screenPoints;

  switch (item.tool_type) {
    case "fib_channel": {
      if (pts.length >= 2) {
        const [p1, p2] = pts;
        const p3 = pts[2] ?? { x: p2.x, y: p2.y - 45 };
        const offX = p3.x - p1.x;
        const offY = p3.y - p1.y;
        const dx = p2.x - p1.x;
        const dy = p2.y - p1.y;
        const ext = Math.abs(dx) > 1 ? width / Math.abs(dx) + 1 : 2;
        FIB_CHANNEL_RATIOS.forEach((r, idx) => {
          const sx = p1.x + offX * r;
          const sy = p1.y + offY * r;
          const ex = sx + dx * Math.max(1, ext * 0.5);
          const ey = sy + dy * Math.max(1, ext * 0.5);
          ctx.strokeStyle = r === 0.618 || r === 1 ? "#f59e0b" : color;
          ctx.lineWidth = r === 0 || r === 1 ? 1.8 : 1;
          ctx.setLineDash(r === 0 || r === 1 ? [] : [4, 3]);
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(ex, ey);
          ctx.stroke();
          if (idx % 2 === 0 || r === 0.618) {
            drawBadge(ctx, sx + 6, sy, r.toFixed(3), "rgba(30,34,45,0.85)");
          }
        });
      }
      return true;
    }

    case "fib_time_zone": {
      if (pts.length >= 2 && item.points.length >= 2) {
        const offsets = computeFibTimeZoneOffsets(item.points[0].time, item.points[1].time);
        const tsApi = chart.timeScale();
        const range = tsApi.getVisibleRange();
        offsets.forEach(({ ratio, time }) => {
          let x = tsApi.timeToCoordinate(time as Time);
          if (x === null && range && typeof range.from === "number" && typeof range.to === "number" && range.to > range.from) {
            x = (((time - range.from) / (range.to - range.from)) * width) as unknown as typeof x;
          }
          if (x === null) return;
          const numX = Number(x);
          if (numX < -20 || numX > width + 20) return;
          ctx.strokeStyle = ratio === 1 || ratio === 5 || ratio === 13 ? "#f59e0b" : color;
          ctx.lineWidth = ratio === 0 || ratio === 1 ? 1.8 : 1;
          ctx.setLineDash(ratio <= 1 ? [] : [4, 4]);
          ctx.beginPath();
          ctx.moveTo(numX, 0);
          ctx.lineTo(numX, height);
          ctx.stroke();
          drawBadge(ctx, numX + 4, 24, String(ratio), "rgba(30,34,45,0.85)");
        });
      }
      return true;
    }

    case "fib_trend_time": {
      if (pts.length >= 2) {
        const [p1, p2] = pts;
        const p3 = pts[2] ?? p2;
        const unitX = p2.x - p1.x;
        const seq = [0, 0.382, 0.5, 0.618, 1.0, 1.618, 2.618];
        ctx.strokeStyle = withAlpha(color, 0.55);
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.lineTo(p3.x, p3.y);
        ctx.stroke();

        seq.forEach((r) => {
          const x = p3.x + unitX * r;
          if (x < -20 || x > width + 20) return;
          ctx.strokeStyle = r === 0.618 || r === 1.618 ? "#f59e0b" : color;
          ctx.lineWidth = 1.2;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, height);
          ctx.stroke();
          drawBadge(ctx, x + 4, 40, r.toFixed(3), "rgba(30,34,45,0.85)");
        });
      }
      return true;
    }

    case "fib_speed_fan": {
      if (pts.length >= 2) {
        const [p1, p2] = pts;
        const left = Math.min(p1.x, p2.x);
        const top = Math.min(p1.y, p2.y);
        const w = Math.abs(p2.x - p1.x);
        const h = Math.abs(p2.y - p1.y);
        ctx.strokeStyle = withAlpha(color, 0.35);
        ctx.setLineDash([3, 3]);
        ctx.strokeRect(left, top, w, h);

        const dx = p2.x - p1.x;
        const dy = p2.y - p1.y;
        FIB_FAN_RATIOS.forEach((r) => {
          ctx.strokeStyle = r === 0.618 || r === 0.5 ? "#f59e0b" : color;
          ctx.lineWidth = r === 1 ? 1.8 : 1.1;
          ctx.setLineDash(r === 1 ? [] : [4, 3]);
          extendRayToEdge(ctx, p1.x, p1.y, dx, dy * r, width, height);
          extendRayToEdge(ctx, p1.x, p1.y, dx * r, dy, width, height);
          drawBadge(ctx, p1.x + dx * r, p1.y + dy, r.toFixed(3), "rgba(30,34,45,0.85)");
        });
      }
      return true;
    }

    case "fib_circles": {
      if (pts.length >= 2) {
        const [p1, p2] = pts;
        const baseR = Math.max(8, Math.hypot(p2.x - p1.x, p2.y - p1.y));
        ctx.strokeStyle = withAlpha(color, 0.5);
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();

        FIB_ARC_RATIOS.forEach((r) => {
          ctx.strokeStyle = r === 0.618 || r === 1 ? "#f59e0b" : color;
          ctx.lineWidth = r === 1 ? 1.8 : 1.1;
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.arc(p1.x, p1.y, baseR * r, 0, Math.PI * 2);
          ctx.stroke();
          drawBadge(ctx, p1.x + baseR * r - 14, p1.y, r.toFixed(3), "rgba(30,34,45,0.8)");
        });
      }
      return true;
    }

    case "fib_spiral": {
      if (pts.length >= 2) {
        const [p1, p2] = pts;
        const r0 = Math.max(12, Math.hypot(p2.x - p1.x, p2.y - p1.y));
        const startAng = Math.atan2(p2.y - p1.y, p2.x - p1.x);
        const spiralPts = computeFibSpiralPoints(p1.x, p1.y, r0, startAng, 140);
        if (spiralPts.length >= 2) {
          ctx.strokeStyle = "#f59e0b";
          ctx.lineWidth = lineWidth;
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.moveTo(spiralPts[0].x, spiralPts[0].y);
          for (let i = 1; i < spiralPts.length; i++) {
            ctx.lineTo(spiralPts[i].x, spiralPts[i].y);
          }
          ctx.stroke();
        }
        ctx.strokeStyle = withAlpha(color, 0.45);
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
      }
      return true;
    }

    case "fib_speed_arcs": {
      if (pts.length >= 2) {
        const [p1, p2] = pts;
        const baseR = Math.max(8, Math.hypot(p2.x - p1.x, p2.y - p1.y));
        const isUp = p2.y <= p1.y;
        ctx.strokeStyle = withAlpha(color, 0.45);
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();

        [0.236, 0.382, 0.5, 0.618, 0.786, 1.0].forEach((r) => {
          ctx.strokeStyle = r === 0.618 || r === 0.5 ? "#f59e0b" : color;
          ctx.lineWidth = 1.3;
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.arc(p2.x, p2.y, baseR * r, isUp ? 0 : Math.PI, isUp ? Math.PI : Math.PI * 2);
          ctx.stroke();
        });
      }
      return true;
    }

    case "fib_wedge": {
      if (pts.length >= 2) {
        const [p1, p2] = pts;
        const p3 = pts[2] ?? { x: p2.x, y: p1.y + (p1.y - p2.y) * 0.6 };
        const a1 = Math.atan2(p2.y - p1.y, p2.x - p1.x);
        const a2 = Math.atan2(p3.y - p1.y, p3.x - p1.x);
        const r = Math.max(16, Math.hypot(p2.x - p1.x, p2.y - p1.y), Math.hypot(p3.x - p1.x, p3.y - p1.y));

        ctx.strokeStyle = color;
        ctx.lineWidth = lineWidth;
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(p2.x, p2.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.lineTo(p3.x, p3.y);
        ctx.stroke();

        [0.236, 0.382, 0.5, 0.618, 0.786, 1.0].forEach((ratio) => {
          ctx.strokeStyle = ratio === 0.618 ? "#f59e0b" : withAlpha(color, 0.75);
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.arc(p1.x, p1.y, r * ratio, Math.min(a1, a2), Math.max(a1, a2));
          ctx.stroke();
        });
      }
      return true;
    }

    case "pitchfan": {
      if (pts.length >= 2) {
        const [p1, p2] = pts;
        const p3 = pts[2] ?? { x: p2.x + 40, y: p2.y + 30 };
        const midX = (p2.x + p3.x) / 2;
        const midY = (p2.y + p3.y) / 2;
        ctx.strokeStyle = withAlpha(color, 0.5);
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(p2.x, p2.y);
        ctx.lineTo(p3.x, p3.y);
        ctx.stroke();

        [0, 0.25, 0.5, 0.75, 1.0].forEach((r) => {
          const tx = p2.x + (p3.x - p2.x) * r;
          const ty = p2.y + (p3.y - p2.y) * r;
          ctx.strokeStyle = r === 0.5 ? "#ef5350" : color;
          ctx.lineWidth = r === 0.5 ? 1.8 : 1.1;
          ctx.setLineDash(r === 0.5 ? [] : [4, 3]);
          extendRayToEdge(ctx, p1.x, p1.y, tx - p1.x, ty - p1.y, width, height);
        });
        extendRayToEdge(ctx, p1.x, p1.y, midX - p1.x, midY - p1.y, width, height);
      }
      return true;
    }

    case "gann_square":
    case "gann_square_fixed": {
      if (pts.length >= 2) {
        const [p1, p2] = pts;
        const x1 = Math.min(p1.x, p2.x);
        const y1 = Math.min(p1.y, p2.y);
        const rawW = Math.max(16, Math.abs(p2.x - p1.x));
        const rawH = Math.max(16, Math.abs(p2.y - p1.y));
        const size = Math.max(rawW, rawH);
        const w = item.tool_type === "gann_square_fixed" ? size : rawW;
        const h = item.tool_type === "gann_square_fixed" ? size : rawH;

        ctx.fillStyle = withAlpha(color, 0.06);
        ctx.fillRect(x1, y1, w, h);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([]);
        ctx.strokeRect(x1, y1, w, h);

        // 8 等分江恩正方内部网格
        ctx.strokeStyle = withAlpha(color, 0.35);
        ctx.lineWidth = 1;
        for (let i = 1; i < 8; i++) {
          const r = i / 8;
          ctx.setLineDash(i === 4 ? [] : [3, 3]);
          ctx.beginPath();
          ctx.moveTo(x1 + w * r, y1);
          ctx.lineTo(x1 + w * r, y1 + h);
          ctx.moveTo(x1, y1 + h * r);
          ctx.lineTo(x1 + w, y1 + h * r);
          ctx.stroke();
        }
        // 主对角线 + 内切椭圆/圆
        ctx.strokeStyle = withAlpha("#f59e0b", 0.75);
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x1 + w, y1 + h);
        ctx.moveTo(x1, y1 + h);
        ctx.lineTo(x1 + w, y1);
        ctx.stroke();

        ctx.strokeStyle = withAlpha("#26a69a", 0.65);
        ctx.beginPath();
        ctx.ellipse(x1 + w / 2, y1 + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
        ctx.stroke();

        if (item.points[0] && item.points[1]) {
          const pMin = series.coordinateToPrice(y1 + h);
          const pMax = series.coordinateToPrice(y1);
          if (pMax !== null && pMin !== null) {
            drawBadge(ctx, x1 + 4, y1 + 10, `${item.tool_type === "gann_square_fixed" ? "固定" : ""}江恩正方 ${formatPrice(pMax)}`, color);
          }
        }
      }
      return true;
    }

    case "gann_fan": {
      if (pts.length >= 2) {
        const [p1, p2] = pts;
        const dx = p2.x - p1.x;
        const dy = p2.y - p1.y;
        const baseDx = Math.abs(dx) < 8 ? 40 : dx;
        const baseDy = Math.abs(dy) < 8 ? -40 : dy;
        GANN_FAN_SLOPES.forEach((fan) => {
          ctx.strokeStyle = fan.color;
          ctx.lineWidth = fan.label === "1×1" ? 2 : 1.1;
          ctx.setLineDash(fan.label === "1×1" ? [] : [4, 3]);
          const rx = baseDx * fan.kx;
          const ry = baseDy * fan.ky;
          extendRayToEdge(ctx, p1.x, p1.y, rx, ry, width, height);
          const len = Math.hypot(rx, ry);
          if (len > 0) {
            const lx = p1.x + (rx / len) * 90;
            const ly = p1.y + (ry / len) * 90;
            drawBadge(ctx, lx, ly, fan.label, withAlpha(fan.color, 0.85));
          }
        });
      }
      return true;
    }

    default:
      return false;
  }
}
