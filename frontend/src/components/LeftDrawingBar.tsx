import {
  Crosshair,
  Minus,
  TrendingUp,
  Trash2,
  SlidersHorizontal,
  Square,
  Type,
  Waves,
} from "lucide-react";
import { useAppStore } from "../store/useAppStore";

export function LeftDrawingBar() {
  const { activeTool, selectedDrawingId, drawings, setActiveTool, deleteDrawing } = useAppStore();

  const activeTools = [
    { id: "crosshair" as const, icon: Crosshair, label: "十字光标 (Esc)" },
    { id: "trend_line" as const, icon: TrendingUp, label: "趋势线（点击两锚点绘制）" },
    { id: "horizontal_line" as const, icon: Minus, label: "水平支撑/阻力线（点击即画）" },
  ];

  const m2PreviewTools = [
    { icon: SlidersHorizontal, label: "斐波那契回撤（M2 规划）" },
    { icon: Square, label: "矩形 / 筹码 FRVP（M2 规划）" },
    { icon: Waves, label: "波浪 / 谐波 / 头寸测算（M2 规划）" },
    { icon: Type, label: "文字标注（M2 规划）" },
  ];

  return (
    <aside className="w-11 shrink-0 flex flex-col items-center py-2 gap-1 border-r border-[var(--tv-border)] bg-[var(--tv-panel)]">
      {activeTools.map((tool) => {
        const Icon = tool.icon;
        const isActive = activeTool === tool.id;
        return (
          <button
            key={tool.id}
            onClick={() => setActiveTool(tool.id)}
            title={tool.label}
            className={`w-8 h-8 flex items-center justify-center rounded transition cursor-pointer ${
              isActive
                ? "bg-[var(--tv-accent)] text-white"
                : "text-[var(--tv-text-muted)] hover:bg-[var(--tv-panel-hover)] hover:text-[var(--tv-text)]"
            }`}
          >
            <Icon className="w-4 h-4" />
          </button>
        );
      })}

      <div className="w-6 h-px bg-[var(--tv-border)] my-1.5" />

      {m2PreviewTools.map((item, idx) => {
        const Icon = item.icon;
        return (
          <button
            key={idx}
            disabled
            title={item.label}
            className="w-8 h-8 flex items-center justify-center rounded text-[var(--tv-text-muted)] opacity-35 cursor-not-allowed"
          >
            <Icon className="w-4 h-4" />
          </button>
        );
      })}

      <div className="mt-auto flex flex-col items-center gap-1">
        {drawings.length > 0 && (
          <span className="text-[10px] text-[var(--tv-text-muted)]" title="当前标的画线数量">
            {drawings.length}线
          </span>
        )}
        <button
          disabled={!selectedDrawingId}
          onClick={() => selectedDrawingId && void deleteDrawing(selectedDrawingId)}
          title={selectedDrawingId ? "删除当前选中画线 (Delete)" : "点击选中一条画线后可删除"}
          className={`w-8 h-8 flex items-center justify-center rounded transition ${
            selectedDrawingId
              ? "text-[#ef5350] hover:bg-[#ef535022] cursor-pointer"
              : "text-[var(--tv-text-muted)] opacity-35 cursor-not-allowed"
          }`}
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </aside>
  );
}
