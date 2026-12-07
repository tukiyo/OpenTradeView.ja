import { GripVertical, Star, X } from "lucide-react";
import { useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { useAppStore } from "../store/useAppStore";
import { DRAWING_TOOL_LABELS } from "../utils/drawingMath";

const SHORT_LABELS: Record<string, string> = {
  trend_line: "トレンド線", ray: "レイ", info_line: "情報線", extended_line: "延長線",
  horizontal_line: "水平線", horizontal_ray: "水平レイ", vertical_line: "垂直線", parallel_channel: "平行CH",
  pitchfork: "フォーク", fib_retracement: "Fib戻し", fib_extension: "Fib拡張", fib_channel: "FibCH",
  fib_time_zone: "Fib時間", fib_speed_fan: "Fibファン", fib_trend_time: "トレンド時間", fib_circles: "Fib円",
  fib_spiral: "Fib螺旋", fib_speed_arcs: "Fibアーク", fib_wedge: "Fib楔", pitchfan: "ピッチファン",
  gann_box: "ギャン箱", gann_square_fixed: "固定ギャン", gann_square: "ギャン正方", gann_fan: "ギャン扇",
  brush: "ブラシ", highlighter: "蛍光ペン", rectangle: "長方形", ellipse: "楕円", triangle: "三角",
  path: "パス", arrow_line: "矢印線", arrow_up: "上矢印", arrow_down: "下矢印", text_note: "テキスト",
  price_label: "価格ラベル", callout: "吹き出し", long_position: "ロング", short_position: "ショート",
  price_range: "値幅", date_range: "期間", date_price_range: "値幅/期間", frvp: "FRVP",
  anchored_vwap: "VWAP", elliott_wave: "波動", harmonic_xabcd: "XABCD", head_shoulders: "三尊", abcd_pattern: "ABCD",
};

export function FloatingFavoritesBar() {
  const { activeTool, favoriteTools, showFavoritesBar, setActiveTool, toggleFavoritesBar } = useAppStore(
    useShallow((s) => ({
      activeTool: s.activeTool, favoriteTools: s.favoriteTools, showFavoritesBar: s.showFavoritesBar,
      setActiveTool: s.setActiveTool, toggleFavoritesBar: s.toggleFavoritesBar,
    }))
  );
  const [pos, setPos] = useState(() => ({ x: 240, y: typeof window !== "undefined" ? Math.max(60, window.innerHeight - 96) : 560 }));
  const dragRef = useRef<{ pid: number; sx: number; sy: number; ox: number; oy: number } | null>(null);

  if (!showFavoritesBar || !favoriteTools.length) return null;

  return (
    <div style={{ left: pos.x, top: pos.y }} onPointerDown={(e) => e.stopPropagation()} className="hidden sm:flex fixed z-30 items-center gap-1 px-1.5 py-1 rounded-lg border border-[var(--tv-border)] bg-[var(--tv-panel)]/95 backdrop-blur shadow-xl text-[11px] select-none">
      <div
        onPointerDown={(e) => {
          dragRef.current = { pid: e.pointerId, sx: e.clientX, sy: e.clientY, ox: pos.x, oy: pos.y };
          try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
        }}
        onPointerMove={(e) => {
          const d = dragRef.current;
          if (!d || d.pid !== e.pointerId) return;
          setPos({ x: Math.max(48, Math.min(window.innerWidth - 260, d.ox + (e.clientX - d.sx))), y: Math.max(44, Math.min(window.innerHeight - 80, d.oy + (e.clientY - d.sy))) });
        }}
        onPointerUp={(e) => { if (dragRef.current?.pid === e.pointerId) dragRef.current = null; }}
        title="お気に入り描画ツールバーをドラッグ移動"
        className="flex items-center px-0.5 py-1 text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] cursor-grab active:cursor-grabbing"
      >
        <GripVertical className="w-3.5 h-3.5" /><Star className="w-3 h-3 text-[#f59e0b] fill-current ml-0.5" />
      </div>
      <div className="flex items-center gap-0.5 max-w-[360px] overflow-x-auto no-scrollbar">
        {favoriteTools.map((t) => (
          <button key={t} type="button" onClick={() => setActiveTool(t)} title={DRAWING_TOOL_LABELS[t]} className={`px-2 py-1 rounded whitespace-nowrap cursor-pointer transition ${activeTool === t ? "bg-[var(--tv-accent)] text-white font-medium" : "text-[var(--tv-text)] hover:bg-[var(--tv-panel-hover)]"}`}>
            {SHORT_LABELS[t] ?? DRAWING_TOOL_LABELS[t]}
          </button>
        ))}
      </div>
      <button type="button" onClick={toggleFavoritesBar} title="お気に入りツールバーを非表示" aria-label="お気に入りツールバーを非表示" className="p-1 text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] cursor-pointer"><X className="w-3 h-3" /></button>
    </div>
  );
}
