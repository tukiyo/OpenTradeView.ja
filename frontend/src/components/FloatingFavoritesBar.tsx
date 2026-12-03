import { GripVertical, Star, X } from "lucide-react";
import { useRef, useState } from "react";
import { useAppStore } from "../store/useAppStore";
import { DRAWING_TOOL_LABELS } from "../utils/drawingMath";

const SHORT_LABEL_MAP: Record<string, string> = {
  trend_line: "趋势线",
  ray: "射线",
  info_line: "信息线",
  extended_line: "扩展线",
  horizontal_line: "水平线",
  horizontal_ray: "水平射",
  vertical_line: "垂直线",
  parallel_channel: "平行通",
  pitchfork: "干草叉",
  fib_retracement: "斐波回",
  fib_extension: "斐波扩",
  fib_channel: "斐波通",
  fib_time_zone: "斐波时",
  fib_speed_fan: "斐波扇",
  fib_trend_time: "趋势时",
  fib_circles: "斐波圈",
  fib_spiral: "斐波螺",
  fib_speed_arcs: "斐波弧",
  fib_wedge: "斐波楔",
  pitchfan: "倾斜扇",
  gann_box: "江恩箱",
  gann_square_fixed: "定正方",
  gann_square: "江恩方",
  gann_fan: "江恩扇",
  brush: "画笔",
  highlighter: "荧光笔",
  rectangle: "矩形",
  ellipse: "椭圆",
  triangle: "三角",
  path: "折线",
  arrow_line: "箭头线",
  arrow_up: "上箭头",
  arrow_down: "下箭头",
  text_note: "文字",
  price_label: "价签",
  callout: "气泡",
  long_position: "做多",
  short_position: "做空",
  price_range: "价差",
  date_range: "时间",
  date_price_range: "价时框",
  frvp: "FRVP",
  anchored_vwap: "VWAP",
  elliott_wave: "波浪",
  harmonic_xabcd: "谐波",
  head_shoulders: "头肩",
  abcd_pattern: "ABCD",
};

/**
 * 可拖拽的悬浮收藏画线快捷条，方便在看盘中快速切换高频工具。
 */
export function FloatingFavoritesBar() {
  const { activeTool, favoriteTools, showFavoritesBar, setActiveTool, toggleFavoritesBar } = useAppStore();
  const [pos, setPos] = useState(() => ({
    x: 240,
    y: typeof window !== "undefined" ? Math.max(60, window.innerHeight - 96) : 560,
  }));
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; origX: number; origY: number } | null>(
    null
  );

  if (!showFavoritesBar || favoriteTools.length === 0) return null;

  return (
    <div
      style={{ left: pos.x, top: pos.y }}
      onPointerDown={(e) => e.stopPropagation()}
      className="hidden sm:flex fixed z-30 items-center gap-1 px-1.5 py-1 rounded-lg border border-[var(--tv-border)] bg-[var(--tv-panel)]/95 backdrop-blur shadow-xl text-[11px] select-none"
    >
      <div
        onPointerDown={(e) => {
          dragRef.current = {
            pointerId: e.pointerId,
            startX: e.clientX,
            startY: e.clientY,
            origX: pos.x,
            origY: pos.y,
          };
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // ignore
          }
        }}
        onPointerMove={(e) => {
          const d = dragRef.current;
          if (!d || d.pointerId !== e.pointerId) return;
          setPos({
            x: Math.max(48, Math.min(window.innerWidth - 260, d.origX + (e.clientX - d.startX))),
            y: Math.max(44, Math.min(window.innerHeight - 80, d.origY + (e.clientY - d.startY))),
          });
        }}
        onPointerUp={(e) => {
          if (dragRef.current?.pointerId === e.pointerId) {
            dragRef.current = null;
          }
        }}
        title="拖动悬浮画线栏"
        className="flex items-center px-0.5 py-1 text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] cursor-grab active:cursor-grabbing"
      >
        <GripVertical className="w-3.5 h-3.5" />
        <Star className="w-3 h-3 text-[#f59e0b] fill-current ml-0.5" />
      </div>

      <div className="flex items-center gap-0.5 max-w-[360px] overflow-x-auto no-scrollbar">
        {favoriteTools.map((tool) => (
          <button
            key={tool}
            type="button"
            onClick={() => setActiveTool(tool)}
            title={DRAWING_TOOL_LABELS[tool]}
            className={`px-2 py-1 rounded whitespace-nowrap cursor-pointer transition ${
              activeTool === tool
                ? "bg-[var(--tv-accent)] text-white font-medium"
                : "text-[var(--tv-text)] hover:bg-[var(--tv-panel-hover)]"
            }`}
          >
            {SHORT_LABEL_MAP[tool] ?? DRAWING_TOOL_LABELS[tool]}
          </button>
        ))}
      </div>

      <button
        type="button"
        onClick={toggleFavoritesBar}
        title="隐藏收藏快捷条"
        aria-label="隐藏收藏快捷条"
        className="p-1 text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] cursor-pointer"
      >
        <X className="w-3 h-3" />
      </button>
    </div>
  );
}
