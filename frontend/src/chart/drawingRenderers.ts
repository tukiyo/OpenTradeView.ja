import type { IChartApi, ISeriesApi, SeriesType, Time } from "lightweight-charts";
import type { Bar, DrawingObject, DrawingPoint, DrawingStyle, DrawingTool } from "../types/market";
import {
  computeAnchoredVWAP,
  computeFRVP,
  computeHarmonicRatios,
  computeMeasureMetrics,
  computePositionMetrics,
} from "../utils/drawingMath";
import { formatPrice } from "../utils/time";
import { renderExtendedTool } from "./drawingExtendedRenderers";
import { renderFibGannTool } from "./drawingFibGannRenderers";

export interface ScreenPoint {
  x: number;
  y: number;
}

export interface RenderedDrawing {
  id: string;
  tool_type: DrawingTool;
  points: DrawingPoint[];
  screenPoints: ScreenPoint[];
  style: DrawingStyle;
  selected: boolean;
  locked: boolean;
  isDraft?: boolean;
  bounds?: { x1: number; y1: number; x2: number; y2: number };
}

export function setDash(ctx: CanvasRenderingContext2D, lineStyle?: "solid" | "dashed" | "dotted") {
  if (lineStyle === "dashed") ctx.setLineDash([6, 4]);
  else if (lineStyle === "dotted") ctx.setLineDash([2, 3]);
  else ctx.setLineDash([]);
}

export function drawBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  bgColor: string,
  textColor = "#ffffff"
) {
  ctx.save();
  ctx.font = "11px -apple-system, BlinkMacSystemFont, sans-serif";
  const metrics = ctx.measureText(text);
  const padX = 6;
  const h = 18;
  const w = metrics.width + padX * 2;
  ctx.fillStyle = bgColor;
  ctx.beginPath();
  ctx.roundRect(x, y - h / 2, w, h, 3);
  ctx.fill();
  ctx.fillStyle = textColor;
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + padX, y);
  ctx.restore();
}

export function drawAnchor(ctx: CanvasRenderingContext2D, x: number, y: number, color: string) {
  ctx.save();
  ctx.setLineDash([]);
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function withAlpha(hex: string, alpha: number): string {
  if (!hex.startsWith("#") || (hex.length !== 7 && hex.length !== 4)) {
    return `rgba(41, 98, 255, ${alpha})`;
  }
  const full = hex.length === 4 ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}` : hex;
  const r = parseInt(full.slice(1, 3), 16);
  const g = parseInt(full.slice(3, 5), 16);
  const b = parseInt(full.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function projectDrawing(
  d: Pick<DrawingObject, "id" | "points" | "style" | "locked"> & { tool_type: DrawingTool; isDraft?: boolean },
  chart: IChartApi,
  series: ISeriesApi<SeriesType, Time>,
  selected: boolean
): RenderedDrawing | null {
  if (d.points.length === 0) return null;
  const tsApi = chart.timeScale();
  const screenPoints: ScreenPoint[] = [];

  for (const pt of d.points) {
    const y = series.priceToCoordinate(pt.price);
    if (y === null) return null;
    let x = tsApi.timeToCoordinate(pt.time as Time);
    if (x === null) {
      // 超出当前视图的时间点估算大致像素位置，保证线段与锚点依然连续绘制
      const range = tsApi.getVisibleRange();
      if (range && typeof range.from === "number" && typeof range.to === "number" && range.to > range.from) {
        const w = tsApi.width();
        x = (((pt.time - range.from) / (range.to - range.from)) * w) as unknown as typeof x;
      } else {
        x = 80 as unknown as typeof x;
      }
    }
    screenPoints.push({ x: Number(x), y: Number(y) });
  }

  const xs = screenPoints.map((p) => p.x);
  const ys = screenPoints.map((p) => p.y);
  return {
    id: d.id,
    tool_type: d.tool_type,
    points: d.points,
    screenPoints,
    style: d.style,
    selected,
    locked: d.locked,
    isDraft: d.isDraft,
    bounds: {
      x1: Math.min(...xs),
      y1: Math.min(...ys),
      x2: Math.max(...xs),
      y2: Math.max(...ys),
    },
  };
}

export function renderDrawingItem(
  ctx: CanvasRenderingContext2D,
  item: RenderedDrawing,
  width: number,
  height: number,
  chart: IChartApi,
  series: ISeriesApi<SeriesType, Time>,
  bars: Bar[]
): void {
  const color = item.style.color || "#2962ff";
  const lineWidth = item.style.lineWidth || 2;
  const pts = item.screenPoints;
  if (pts.length === 0) return;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  setDash(ctx, item.style.lineStyle);

  switch (item.tool_type) {
    case "horizontal_line": {
      const y = pts[0].y;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
      drawBadge(ctx, Math.max(8, width - 92), y, formatPrice(item.points[0].price), color);
      if (item.selected) drawAnchor(ctx, Math.min(width - 110, Math.max(40, pts[0].x)), y, color);
      break;
    }

    case "vertical_line": {
      const x = pts[0].x;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
      if (item.selected) drawAnchor(ctx, x, Math.min(height - 30, Math.max(30, pts[0].y)), color);
      break;
    }

    case "trend_line": {
      if (pts.length >= 2) {
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        ctx.lineTo(pts[1].x, pts[1].y);
        ctx.stroke();
      }
      break;
    }

    case "ray": {
      if (pts.length >= 2) {
        const dx = pts[1].x - pts[0].x;
        const dy = pts[1].y - pts[0].y;
        const len = Math.hypot(dx, dy);
        if (len > 0.5) {
          const scale = Math.max(width, height) * 2 / len;
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          ctx.lineTo(pts[0].x + dx * scale, pts[0].y + dy * scale);
          ctx.stroke();
        }
      }
      break;
    }

    case "parallel_channel": {
      if (pts.length >= 2) {
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        ctx.lineTo(pts[1].x, pts[1].y);
        ctx.stroke();
        if (pts.length >= 3) {
          // 计算 p3 到 p1-p2 的垂直/平行偏移
          const dx = pts[1].x - pts[0].x;
          const dy = pts[1].y - pts[0].y;
          const offY = pts[2].y - (pts[0].y + (dx !== 0 ? ((pts[2].x - pts[0].x) / dx) * dy : 0));
          const p3 = { x: pts[0].x, y: pts[0].y + offY };
          const p4 = { x: pts[1].x, y: pts[1].y + offY };

          ctx.fillStyle = withAlpha(color, 0.12);
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          ctx.lineTo(pts[1].x, pts[1].y);
          ctx.lineTo(p4.x, p4.y);
          ctx.lineTo(p3.x, p3.y);
          ctx.closePath();
          ctx.fill();

          ctx.beginPath();
          ctx.moveTo(p3.x, p3.y);
          ctx.lineTo(p4.x, p4.y);
          ctx.stroke();

          ctx.save();
          ctx.setLineDash([4, 4]);
          ctx.strokeStyle = withAlpha(color, 0.7);
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y + offY / 2);
          ctx.lineTo(pts[1].x, pts[1].y + offY / 2);
          ctx.stroke();
          ctx.restore();
        }
      }
      break;
    }

    case "rectangle": {
      if (pts.length >= 2) {
        const x = Math.min(pts[0].x, pts[1].x);
        const y = Math.min(pts[0].y, pts[1].y);
        const w = Math.abs(pts[1].x - pts[0].x);
        const h = Math.abs(pts[1].y - pts[0].y);
        ctx.fillStyle = withAlpha(color, 0.14);
        ctx.fillRect(x, y, w, h);
        ctx.strokeRect(x, y, w, h);
      }
      break;
    }

    case "fib_retracement": {
      if (pts.length >= 2) {
        const levels = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
        const levelColors = ["#787b86", "#ef5350", "#f59e0b", "#22c55e", "#2962ff", "#a855f7", "#787b86"];
        const xLeft = Math.min(pts[0].x, pts[1].x);
        const xRight = Math.max(Math.max(pts[0].x, pts[1].x), xLeft + 180);
        const pStart = item.points[0].price;
        const pEnd = item.points[1].price;
        const diffPrice = pEnd - pStart;

        // 对角基准虚线
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = withAlpha(color, 0.55);
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        ctx.lineTo(pts[1].x, pts[1].y);
        ctx.stroke();
        ctx.restore();

        let prevY: number | null = null;
        levels.forEach((lv, idx) => {
          const lvPrice = pEnd - diffPrice * lv;
          const lvY = series.priceToCoordinate(lvPrice);
          if (lvY === null) return;
          const c = levelColors[idx % levelColors.length];
          if (prevY !== null) {
            ctx.fillStyle = withAlpha(c, 0.06);
            ctx.fillRect(xLeft, Math.min(prevY, lvY), xRight - xLeft, Math.abs(lvY - prevY));
          }
          prevY = lvY;
          ctx.strokeStyle = c;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(xLeft, lvY);
          ctx.lineTo(xRight, lvY);
          ctx.stroke();

          ctx.fillStyle = c;
          ctx.font = "11px monospace";
          ctx.fillText(`${lv} (${formatPrice(lvPrice)})`, xLeft + 4, lvY - 3);
        });
      }
      break;
    }

    case "fib_extension": {
      if (pts.length >= 2) {
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        ctx.lineTo(pts[1].x, pts[1].y);
        if (pts[2]) ctx.lineTo(pts[2].x, pts[2].y);
        ctx.stroke();
        ctx.restore();

        if (pts.length >= 3) {
          const levels = [0, 0.618, 1, 1.272, 1.618, 2.618];
          const move = item.points[1].price - item.points[0].price;
          const base = item.points[2].price;
          const xLeft = pts[2].x;
          const xRight = Math.max(xLeft + 200, width * 0.85);
          levels.forEach((lv) => {
            const p = base + move * lv;
            const y = series.priceToCoordinate(p);
            if (y === null) return;
            ctx.strokeStyle = color;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(xLeft, y);
            ctx.lineTo(xRight, y);
            ctx.stroke();
            ctx.fillStyle = color;
            ctx.font = "11px monospace";
            ctx.fillText(`Ext ${lv} (${formatPrice(p)})`, xLeft + 4, y - 3);
          });
        }
      }
      break;
    }

    case "gann_box": {
      if (pts.length >= 2) {
        const x = Math.min(pts[0].x, pts[1].x);
        const y = Math.min(pts[0].y, pts[1].y);
        const w = Math.abs(pts[1].x - pts[0].x);
        const h = Math.abs(pts[1].y - pts[0].y);
        ctx.fillStyle = withAlpha(color, 0.06);
        ctx.fillRect(x, y, w, h);
        ctx.strokeRect(x, y, w, h);

        const ratios = [0.25, 0.382, 0.5, 0.618, 0.75];
        ctx.save();
        ctx.lineWidth = 1;
        ctx.strokeStyle = withAlpha(color, 0.55);
        ctx.setLineDash([3, 3]);
        for (const r of ratios) {
          ctx.beginPath();
          ctx.moveTo(x, y + h * r);
          ctx.lineTo(x + w, y + h * r);
          ctx.moveTo(x + w * r, y);
          ctx.lineTo(x + w * r, y + h);
          ctx.stroke();
        }
        // 江恩 1x1, 2x1, 1x2 扇形角线
        ctx.setLineDash([]);
        ctx.strokeStyle = "#f59e0b";
        ctx.beginPath();
        ctx.moveTo(x, y + h);
        ctx.lineTo(x + w, y);
        ctx.moveTo(x, y + h);
        ctx.lineTo(x + w * 0.5, y);
        ctx.moveTo(x, y + h);
        ctx.lineTo(x + w, y + h * 0.5);
        ctx.stroke();
        ctx.restore();
      }
      break;
    }

    case "long_position":
    case "short_position": {
      if (pts.length >= 3) {
        const [entryPt, targetPt, stopPt] = pts;
        const x1 = entryPt.x;
        const x2 = Math.abs(targetPt.x - entryPt.x) > 40 ? targetPt.x : x1 + 150;
        const boxLeft = Math.min(x1, x2);
        const boxW = Math.max(90, Math.abs(x2 - x1));

        // 盈利区 (绿色)
        ctx.fillStyle = "rgba(38, 166, 154, 0.24)";
        ctx.fillRect(boxLeft, Math.min(entryPt.y, targetPt.y), boxW, Math.abs(targetPt.y - entryPt.y));
        ctx.strokeStyle = "#26a69a";
        ctx.lineWidth = 1;
        ctx.strokeRect(boxLeft, Math.min(entryPt.y, targetPt.y), boxW, Math.abs(targetPt.y - entryPt.y));

        // 止损区 (红色)
        ctx.fillStyle = "rgba(239, 83, 80, 0.24)";
        ctx.fillRect(boxLeft, Math.min(entryPt.y, stopPt.y), boxW, Math.abs(stopPt.y - entryPt.y));
        ctx.strokeStyle = "#ef5350";
        ctx.strokeRect(boxLeft, Math.min(entryPt.y, stopPt.y), boxW, Math.abs(stopPt.y - entryPt.y));

        // 入场中线
        ctx.strokeStyle = "#d1d4dc";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(boxLeft, entryPt.y);
        ctx.lineTo(boxLeft + boxW, entryPt.y);
        ctx.stroke();

        const m = computePositionMetrics(
          item.tool_type,
          item.points[0].price,
          item.points[1].price,
          item.points[2].price
        );
        drawBadge(
          ctx,
          boxLeft + 6,
          targetPt.y,
          `止盈 ${formatPrice(item.points[1].price)} (${m.rewardPct >= 0 ? "+" : ""}${m.rewardPct.toFixed(2)}%)`,
          "#26a69a"
        );
        drawBadge(
          ctx,
          boxLeft + 6,
          entryPt.y,
          `盈亏比 1:${m.riskRewardRatio.toFixed(2)}`,
          "#1e222d"
        );
        drawBadge(
          ctx,
          boxLeft + 6,
          stopPt.y,
          `止损 ${formatPrice(item.points[2].price)} (-${Math.abs(m.riskPct).toFixed(2)}%)`,
          "#ef5350"
        );
      }
      break;
    }

    case "frvp": {
      if (pts.length >= 2) {
        const xLeft = Math.min(pts[0].x, pts[1].x);
        const xRight = Math.max(pts[0].x, pts[1].x);
        const rangeW = Math.max(40, xRight - xLeft);
        const frvp = computeFRVP(bars, item.points[0].time, item.points[1].time, 24);
        if (frvp) {
          const yTop = series.priceToCoordinate(frvp.maxPrice) ?? Math.min(pts[0].y, pts[1].y);
          const yBot = series.priceToCoordinate(frvp.minPrice) ?? Math.max(pts[0].y, pts[1].y);
          ctx.fillStyle = "rgba(41, 98, 255, 0.05)";
          ctx.fillRect(xLeft, yTop, rangeW, yBot - yTop);
          ctx.strokeStyle = withAlpha(color, 0.5);
          ctx.lineWidth = 1;
          ctx.strokeRect(xLeft, yTop, rangeW, yBot - yTop);

          const maxBarW = rangeW * 0.65;
          const maxVol = Math.max(1, frvp.pocVolume);
          for (const bin of frvp.bins) {
            const by1 = series.priceToCoordinate(bin.priceHigh);
            const by2 = series.priceToCoordinate(bin.priceLow);
            if (by1 === null || by2 === null) continue;
            const bh = Math.max(1.5, Math.abs(by2 - by1) - 1);
            const yPos = Math.min(by1, by2);
            const upW = (bin.upVolume / maxVol) * maxBarW;
            const downW = (bin.downVolume / maxVol) * maxBarW;

            const inVA = bin.priceMid >= frvp.valPrice && bin.priceMid <= frvp.vahPrice;
            ctx.fillStyle = inVA ? "rgba(38, 166, 154, 0.65)" : "rgba(38, 166, 154, 0.3)";
            ctx.fillRect(xLeft, yPos, upW, bh);
            ctx.fillStyle = inVA ? "rgba(239, 83, 80, 0.65)" : "rgba(239, 83, 80, 0.3)";
            ctx.fillRect(xLeft + upW, yPos, downW, bh);
          }

          // POC 高亮线 + VAH / VAL 虚线
          const pocY = series.priceToCoordinate(frvp.pocPrice);
          const vahY = series.priceToCoordinate(frvp.vahPrice);
          const valY = series.priceToCoordinate(frvp.valPrice);
          if (pocY !== null) {
            ctx.strokeStyle = "#facc15";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(xLeft, pocY);
            ctx.lineTo(xRight, pocY);
            ctx.stroke();
            drawBadge(ctx, xRight + 4, pocY, `POC ${formatPrice(frvp.pocPrice)}`, "#ca8a04");
          }
          ctx.save();
          ctx.setLineDash([4, 3]);
          ctx.strokeStyle = "#38bdf8";
          ctx.lineWidth = 1;
          if (vahY !== null) {
            ctx.beginPath();
            ctx.moveTo(xLeft, vahY);
            ctx.lineTo(xRight, vahY);
            ctx.stroke();
          }
          if (valY !== null) {
            ctx.beginPath();
            ctx.moveTo(xLeft, valY);
            ctx.lineTo(xRight, valY);
            ctx.stroke();
          }
          ctx.restore();
        } else {
          ctx.strokeRect(xLeft, Math.min(pts[0].y, pts[1].y), rangeW, Math.abs(pts[1].y - pts[0].y));
        }
      }
      break;
    }

    case "anchored_vwap": {
      const avwap = computeAnchoredVWAP(bars, item.points[0].time);
      const tsApi = chart.timeScale();
      if (avwap.length > 0) {
        const drawLine = (getter: (p: (typeof avwap)[0]) => number, strokeColor: string, dashed = false) => {
          ctx.save();
          ctx.strokeStyle = strokeColor;
          ctx.lineWidth = dashed ? 1 : 2;
          if (dashed) ctx.setLineDash([4, 4]);
          ctx.beginPath();
          let started = false;
          for (const pt of avwap) {
            const px = tsApi.timeToCoordinate(pt.time as Time);
            const py = series.priceToCoordinate(getter(pt));
            if (px === null || py === null) continue;
            if (!started) {
              ctx.moveTo(px, py);
              started = true;
            } else {
              ctx.lineTo(px, py);
            }
          }
          ctx.stroke();
          ctx.restore();
        };
        drawLine((p) => p.vwap, color === "#2962ff" ? "#f59e0b" : color, false);
        drawLine((p) => p.upper, withAlpha("#f59e0b", 0.55), true);
        drawLine((p) => p.lower, withAlpha("#f59e0b", 0.55), true);
      }
      drawBadge(ctx, pts[0].x + 8, pts[0].y - 12, "AVWAP", "#d97706");
      break;
    }

    case "path": {
      if (pts.length >= 2) {
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
        ctx.stroke();

        // 末段箭头
        const last = pts[pts.length - 1];
        const prev = pts[pts.length - 2];
        const angle = Math.atan2(last.y - prev.y, last.x - prev.x);
        const headLen = 10;
        ctx.beginPath();
        ctx.moveTo(last.x, last.y);
        ctx.lineTo(last.x - headLen * Math.cos(angle - Math.PI / 6), last.y - headLen * Math.sin(angle - Math.PI / 6));
        ctx.moveTo(last.x, last.y);
        ctx.lineTo(last.x - headLen * Math.cos(angle + Math.PI / 6), last.y - headLen * Math.sin(angle + Math.PI / 6));
        ctx.stroke();
      }
      break;
    }

    case "text_note": {
      const label = item.style.text?.trim() || "双击/上方栏编辑标注";
      drawBadge(ctx, pts[0].x, pts[0].y, label, color);
      break;
    }

    case "elliott_wave": {
      if (pts.length >= 2) {
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
        ctx.stroke();
      }
      pts.forEach((p, idx) => {
        drawBadge(ctx, p.x - 10, p.y - 16, `(${idx})`, color);
      });
      break;
    }

    case "harmonic_xabcd": {
      const labels = ["X", "A", "B", "C", "D"];
      if (pts.length >= 3) {
        ctx.fillStyle = withAlpha(color, 0.14);
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        ctx.lineTo(pts[1].x, pts[1].y);
        ctx.lineTo(pts[2].x, pts[2].y);
        ctx.closePath();
        ctx.fill();
      }
      if (pts.length >= 5) {
        ctx.fillStyle = withAlpha("#a855f7", 0.16);
        ctx.beginPath();
        ctx.moveTo(pts[2].x, pts[2].y);
        ctx.lineTo(pts[3].x, pts[3].y);
        ctx.lineTo(pts[4].x, pts[4].y);
        ctx.closePath();
        ctx.fill();
      }
      if (pts.length >= 2) {
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
        ctx.stroke();
      }
      const ratios = computeHarmonicRatios(item.points);
      if (ratios && pts.length >= 5) {
        ctx.save();
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = withAlpha(color, 0.65);
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        ctx.lineTo(pts[2].x, pts[2].y);
        ctx.moveTo(pts[1].x, pts[1].y);
        ctx.lineTo(pts[3].x, pts[3].y);
        ctx.moveTo(pts[0].x, pts[0].y);
        ctx.lineTo(pts[4].x, pts[4].y);
        ctx.stroke();
        ctx.restore();

        drawBadge(ctx, pts[4].x + 8, pts[4].y, `${ratios.patternName} (${ratios.adXa.toFixed(3)})`, "#7c3aed");
      }
      pts.forEach((p, idx) => {
        drawBadge(ctx, p.x - 8, p.y - 16, labels[idx] ?? String(idx), "#1e222d");
      });
      break;
    }

    case "measure": {
      if (pts.length >= 2) {
        const m = computeMeasureMetrics(bars, item.points[0], item.points[1]);
        const isUp = m.priceDiff >= 0;
        const fill = isUp ? "rgba(38, 166, 154, 0.22)" : "rgba(239, 83, 80, 0.22)";
        const stroke = isUp ? "#26a69a" : "#ef5350";
        const x = Math.min(pts[0].x, pts[1].x);
        const y = Math.min(pts[0].y, pts[1].y);
        const w = Math.abs(pts[1].x - pts[0].x);
        const h = Math.abs(pts[1].y - pts[0].y);

        ctx.fillStyle = fill;
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x, y, w, h);

        const label = `${m.priceDiff >= 0 ? "+" : ""}${formatPrice(m.priceDiff)} (${m.pctChange >= 0 ? "+" : ""}${m.pctChange.toFixed(2)}%) | ${m.barCount}根 | ${m.durationLabel}`;
        drawBadge(ctx, x + 6, y + h / 2, label, stroke);
      }
      break;
    }

    default: {
      const handled =
        renderFibGannTool(ctx, item, width, height, chart, series) ||
        renderExtendedTool(ctx, item, width, height, chart, series, bars);
      void handled;
      break;
    }
  }

  const hideAnchorsForFreehand = item.tool_type === "brush" || item.tool_type === "highlighter";
  if (
    item.selected &&
    item.tool_type !== "horizontal_line" &&
    item.tool_type !== "vertical_line" &&
    !hideAnchorsForFreehand
  ) {
    for (const pt of pts) {
      drawAnchor(ctx, pt.x, pt.y, color);
    }
  } else if (item.selected && hideAnchorsForFreehand && pts.length >= 2) {
    drawAnchor(ctx, pts[0].x, pts[0].y, color);
    drawAnchor(ctx, pts[pts.length - 1].x, pts[pts.length - 1].y, color);
  }

  ctx.restore();
}
