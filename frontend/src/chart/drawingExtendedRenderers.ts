import type { IChartApi, ISeriesApi, SeriesType } from "lightweight-charts";
import type { Bar } from "../types/market";
import {
  computeAbcdRatios,
  computeInfoLineMetrics,
  computeMeasureMetrics,
} from "../utils/drawingMath";
import { formatPrice } from "../utils/time";
import { drawBadge, setDash, withAlpha, type RenderedDrawing } from "./drawingRenderers";

function drawArrowHead(
  ctx: CanvasRenderingContext2D,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  color: string,
  headLen = 11
) {
  const ang = Math.atan2(toY - fromY, toX - fromX);
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(toX, toY);
  ctx.lineTo(toX - headLen * Math.cos(ang - Math.PI / 6), toY - headLen * Math.sin(ang - Math.PI / 6));
  ctx.lineTo(toX - headLen * Math.cos(ang + Math.PI / 6), toY - headLen * Math.sin(ang + Math.PI / 6));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * 渲染 M7 新增的 18 项常用绘图、几何、标注、范围测量与形态工具（含放大镜框选预览）。
 */
export function renderExtendedTool(
  ctx: CanvasRenderingContext2D,
  item: RenderedDrawing,
  width: number,
  height: number,
  _chart: IChartApi,
  _series: ISeriesApi<SeriesType, import("lightweight-charts").Time>,
  bars: Bar[]
): boolean {
  const color = item.style.color || "#2962ff";
  const lineWidth = item.style.lineWidth || 2;
  const pts = item.screenPoints;
  setDash(ctx, item.style.lineStyle);

  switch (item.tool_type) {
    case "info_line": {
      if (pts.length >= 2 && item.points.length >= 2) {
        ctx.strokeStyle = color;
        ctx.lineWidth = lineWidth;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        ctx.lineTo(pts[1].x, pts[1].y);
        ctx.stroke();
        const m = computeInfoLineMetrics(
          bars,
          item.points[0],
          item.points[1],
          pts[1].x - pts[0].x,
          pts[1].y - pts[0].y
        );
        const midX = (pts[0].x + pts[1].x) / 2;
        const midY = (pts[0].y + pts[1].y) / 2;
        const txt = `${m.priceDiff >= 0 ? "+" : ""}${formatPrice(m.priceDiff)} (${m.pctChange >= 0 ? "+" : ""}${m.pctChange.toFixed(2)}%) | ${m.barCount}根 ${m.durationLabel} | ${m.angleDeg.toFixed(1)}°`;
        drawBadge(ctx, midX + 8, midY - 12, txt, color);
      }
      return true;
    }

    case "extended_line": {
      if (pts.length >= 2) {
        const dx = pts[1].x - pts[0].x;
        const dy = pts[1].y - pts[0].y;
        const len = Math.hypot(dx, dy);
        if (len > 0.5) {
          const scale = (Math.max(width, height) * 2) / len;
          ctx.strokeStyle = color;
          ctx.lineWidth = lineWidth;
          ctx.beginPath();
          ctx.moveTo(pts[0].x - dx * scale, pts[0].y - dy * scale);
          ctx.lineTo(pts[0].x + dx * scale, pts[0].y + dy * scale);
          ctx.stroke();
        }
      }
      return true;
    }

    case "horizontal_ray": {
      const y = pts[0].y;
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, y);
      ctx.lineTo(width, y);
      ctx.stroke();
      drawBadge(ctx, Math.max(8, width - 92), y, formatPrice(item.points[0].price), color);
      return true;
    }

    case "pitchfork": {
      if (pts.length >= 2) {
        const [p0, p1] = pts;
        const p2 = pts[2] ?? { x: p1.x + 25, y: p1.y + 35 };
        const midX = (p1.x + p2.x) / 2;
        const midY = (p1.y + p2.y) / 2;
        const dx = midX - p0.x;
        const dy = midY - p0.y;
        const len = Math.hypot(dx, dy) || 1;
        const scale = (Math.max(width, height) * 1.8) / len;

        ctx.strokeStyle = withAlpha(color, 0.5);
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();

        // 中轴线与上下平行轨道 + 0.5 中分虚线
        [
          { ox: midX, oy: midY, dash: false, w: 1.8, col: color },
          { ox: p1.x, oy: p1.y, dash: false, w: 1.4, col: color },
          { ox: p2.x, oy: p2.y, dash: false, w: 1.4, col: color },
          { ox: (p1.x + midX) / 2, oy: (p1.y + midY) / 2, dash: true, w: 1, col: withAlpha(color, 0.65) },
          { ox: (p2.x + midX) / 2, oy: (p2.y + midY) / 2, dash: true, w: 1, col: withAlpha(color, 0.65) },
        ].forEach((rail) => {
          ctx.strokeStyle = rail.col;
          ctx.lineWidth = rail.w;
          ctx.setLineDash(rail.dash ? [4, 4] : []);
          ctx.beginPath();
          ctx.moveTo(rail.ox, rail.oy);
          ctx.lineTo(rail.ox + dx * scale, rail.oy + dy * scale);
          ctx.stroke();
        });
      }
      return true;
    }

    case "brush":
    case "highlighter": {
      if (pts.length >= 2) {
        const isHi = item.tool_type === "highlighter";
        const strokeCol = isHi ? withAlpha(item.style.color || "#facc15", 0.35) : color;
        ctx.save();
        ctx.strokeStyle = strokeCol;
        ctx.lineWidth = isHi ? Math.max(12, item.style.lineWidth || 14) : lineWidth;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length - 1; i++) {
          const xc = (pts[i].x + pts[i + 1].x) / 2;
          const yc = (pts[i].y + pts[i + 1].y) / 2;
          ctx.quadraticCurveTo(pts[i].x, pts[i].y, xc, yc);
        }
        ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
        ctx.stroke();
        ctx.restore();
      }
      return true;
    }

    case "arrow_line": {
      if (pts.length >= 2) {
        ctx.strokeStyle = color;
        ctx.lineWidth = lineWidth;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        ctx.lineTo(pts[1].x, pts[1].y);
        ctx.stroke();
        drawArrowHead(ctx, pts[0].x, pts[0].y, pts[1].x, pts[1].y, color, 11);
      }
      return true;
    }

    case "arrow_up":
    case "arrow_down": {
      const isUp = item.tool_type === "arrow_up";
      const fill = item.style.color || (isUp ? "#26a69a" : "#ef5350");
      const { x, y } = pts[0];
      ctx.save();
      ctx.fillStyle = fill;
      ctx.beginPath();
      if (isUp) {
        ctx.moveTo(x, y - 12);
        ctx.lineTo(x + 9, y);
        ctx.lineTo(x + 3.5, y);
        ctx.lineTo(x + 3.5, y + 10);
        ctx.lineTo(x - 3.5, y + 10);
        ctx.lineTo(x - 3.5, y);
        ctx.lineTo(x - 9, y);
      } else {
        ctx.moveTo(x, y + 12);
        ctx.lineTo(x + 9, y);
        ctx.lineTo(x + 3.5, y);
        ctx.lineTo(x + 3.5, y - 10);
        ctx.lineTo(x - 3.5, y - 10);
        ctx.lineTo(x - 3.5, y);
        ctx.lineTo(x - 9, y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return true;
    }

    case "ellipse": {
      if (pts.length >= 2) {
        const cx = (pts[0].x + pts[1].x) / 2;
        const cy = (pts[0].y + pts[1].y) / 2;
        const rx = Math.max(4, Math.abs(pts[1].x - pts[0].x) / 2);
        const ry = Math.max(4, Math.abs(pts[1].y - pts[0].y) / 2);
        ctx.fillStyle = withAlpha(color, 0.14);
        ctx.strokeStyle = color;
        ctx.lineWidth = lineWidth;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      return true;
    }

    case "triangle": {
      if (pts.length >= 2) {
        ctx.fillStyle = withAlpha(color, 0.14);
        ctx.strokeStyle = color;
        ctx.lineWidth = lineWidth;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) {
          ctx.lineTo(pts[i].x, pts[i].y);
        }
        if (pts.length >= 3) {
          ctx.closePath();
          ctx.fill();
        }
        ctx.stroke();
      }
      return true;
    }

    case "price_label": {
      const { x, y } = pts[0];
      const txt = formatPrice(item.points[0].price);
      drawBadge(ctx, x + 8, y, `▸ ${txt}`, color);
      return true;
    }

    case "callout": {
      const [p1, p2] = pts.length >= 2 ? pts : [pts[0], { x: pts[0].x + 70, y: pts[0].y - 36 }];
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      drawBadge(ctx, p2.x, p2.y, item.style.text || "重点标注", color);
      return true;
    }

    case "price_range":
    case "date_range":
    case "date_price_range": {
      if (pts.length >= 2 && item.points.length >= 2) {
        const x = Math.min(pts[0].x, pts[1].x);
        const y = Math.min(pts[0].y, pts[1].y);
        const w = Math.max(4, Math.abs(pts[1].x - pts[0].x));
        const h = Math.max(4, Math.abs(pts[1].y - pts[0].y));
        const m = computeMeasureMetrics(bars, item.points[0], item.points[1]);
        const isUp = m.priceDiff >= 0;
        const col = item.tool_type === "date_range" ? "#3b82f6" : isUp ? "#26a69a" : "#ef5350";

        ctx.fillStyle = withAlpha(col, 0.16);
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.4;
        ctx.strokeRect(x, y, w, h);

        let label = "";
        if (item.tool_type === "price_range") {
          label = `${isUp ? "+" : ""}${formatPrice(m.priceDiff)} (${isUp ? "+" : ""}${m.pctChange.toFixed(2)}%)`;
        } else if (item.tool_type === "date_range") {
          label = `${m.barCount} 根 K 线 · ${m.durationLabel}`;
        } else {
          label = `${isUp ? "+" : ""}${formatPrice(m.priceDiff)} (${m.pctChange.toFixed(2)}%) · ${m.barCount}根 · ${m.durationLabel}`;
        }
        drawBadge(ctx, x + 6, y + h / 2, label, col);
      }
      return true;
    }

    case "head_shoulders": {
      const hsLabels = ["左底", "左肩", "颈1", "头部", "颈2", "右肩", "右底"];
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.stroke();

      if (pts.length >= 5) {
        // 颈线延伸
        const dx = pts[4].x - pts[2].x;
        const dy = pts[4].y - pts[2].y;
        ctx.strokeStyle = "#f59e0b";
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(pts[2].x - dx * 0.4, pts[2].y - dy * 0.4);
        ctx.lineTo(pts[4].x + dx * 1.2, pts[4].y + dy * 1.2);
        ctx.stroke();
      }
      pts.forEach((p, idx) => drawBadge(ctx, p.x - 10, p.y - 16, hsLabels[idx] ?? String(idx), "#1e222d"));
      return true;
    }

    case "abcd_pattern": {
      const labels = ["A", "B", "C", "D"];
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.stroke();

      if (pts.length >= 3) {
        ctx.fillStyle = withAlpha(color, 0.14);
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        ctx.lineTo(pts[1].x, pts[1].y);
        ctx.lineTo(pts[2].x, pts[2].y);
        ctx.closePath();
        ctx.fill();
      }
      if (pts.length >= 4 && item.points.length >= 4) {
        ctx.fillStyle = withAlpha("#7c3aed", 0.14);
        ctx.beginPath();
        ctx.moveTo(pts[1].x, pts[1].y);
        ctx.lineTo(pts[2].x, pts[2].y);
        ctx.lineTo(pts[3].x, pts[3].y);
        ctx.closePath();
        ctx.fill();
        const r = computeAbcdRatios(item.points[0], item.points[1], item.points[2], item.points[3]);
        drawBadge(ctx, pts[3].x + 8, pts[3].y, `ABCD (${r.bcAb.toFixed(2)} / ${r.cdBc.toFixed(2)})`, "#7c3aed");
      }
      pts.forEach((p, idx) => drawBadge(ctx, p.x - 6, p.y - 16, labels[idx] ?? String(idx), "#1e222d"));
      return true;
    }

    case "zoom_box": {
      if (pts.length >= 2) {
        const x = Math.min(pts[0].x, pts[1].x);
        const y = Math.min(pts[0].y, pts[1].y);
        const w = Math.abs(pts[1].x - pts[0].x);
        const h = Math.abs(pts[1].y - pts[0].y);
        ctx.fillStyle = "rgba(41, 98, 255, 0.18)";
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = "#2962ff";
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 4]);
        ctx.strokeRect(x, y, w, h);
        drawBadge(ctx, x + 6, y + 12, "松开放大此区域", "#2962ff");
      }
      return true;
    }

    default:
      return false;
  }
}
