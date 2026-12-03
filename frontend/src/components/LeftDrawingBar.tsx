import {
  Activity,
  BarChart3,
  ChevronRight,
  Crosshair,
  Eye,
  EyeOff,
  Layers,
  Magnet,
  PenTool,
  Ruler,
  SlidersHorizontal,
  Square,
  Target,
  Trash2,
  TrendingUp,
  Waves,
} from "lucide-react";
import { useState, type ComponentType } from "react";
import { useAppStore, useActivePane } from "../store/useAppStore";
import type { DrawingTool } from "../types/market";

export interface ToolItem {
  id: DrawingTool;
  label: string;
}

export interface ToolGroup {
  key: string;
  title: string;
  icon: ComponentType<{ className?: string }>;
  items: ToolItem[];
}

export const TOOL_GROUPS: ToolGroup[] = [
  {
    key: "lines",
    title: "趋势线与通道",
    icon: TrendingUp,
    items: [
      { id: "trend_line", label: "趋势线" },
      { id: "ray", label: "射线（向右延伸）" },
      { id: "horizontal_line", label: "水平支撑/阻力线" },
      { id: "vertical_line", label: "垂直时间线" },
      { id: "parallel_channel", label: "平行通道" },
    ],
  },
  {
    key: "fib_gann",
    title: "斐波那契与江恩",
    icon: SlidersHorizontal,
    items: [
      { id: "fib_retracement", label: "斐波那契回撤" },
      { id: "fib_extension", label: "基于趋势斐波那契扩展" },
      { id: "gann_box", label: "江恩箱 Gann Box" },
    ],
  },
  {
    key: "shapes",
    title: "几何图形与标注",
    icon: Square,
    items: [
      { id: "rectangle", label: "矩形区域" },
      { id: "path", label: "折线路径（双击结束）" },
      { id: "text_note", label: "文字标注" },
    ],
  },
  {
    key: "position_vol",
    title: "头寸测算与量价分析",
    icon: Target,
    items: [
      { id: "long_position", label: "多头头寸测算 (Long)" },
      { id: "short_position", label: "空头头寸测算 (Short)" },
      { id: "frvp", label: "固定范围成交量分布 (FRVP)" },
      { id: "anchored_vwap", label: "锚定 VWAP" },
    ],
  },
  {
    key: "patterns",
    title: "波浪与谐波形态",
    icon: Waves,
    items: [
      { id: "elliott_wave", label: "艾略特推动浪 (0-5)" },
      { id: "harmonic_xabcd", label: "谐波形态 (XABCD)" },
    ],
  },
];

export function LeftDrawingBar() {
  const pane = useActivePane();
  const {
    activeTool,
    magnetMode,
    allDrawingsVisible,
    selectedDrawingId,
    setActiveTool,
    cycleMagnetMode,
    toggleAllDrawingsVisible,
    deleteDrawing,
    clearPaneDrawings,
    setRightPanelTab,
  } = useAppStore();

  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [groupLastTool, setGroupLastTool] = useState<Record<string, DrawingTool>>({
    lines: "trend_line",
    fib_gann: "fib_retracement",
    shapes: "rectangle",
    position_vol: "long_position",
    patterns: "elliott_wave",
  });

  const selectTool = (groupKey: string, toolId: DrawingTool) => {
    setGroupLastTool((prev) => ({ ...prev, [groupKey]: toolId }));
    setActiveTool(toolId);
    setOpenGroup(null);
  };

  const magnetLabel =
    magnetMode === "off"
      ? "磁吸：关闭（点击开启弱磁吸）"
      : magnetMode === "weak"
      ? "弱磁吸：贴近 OHLC 自动吸附（点击切强磁吸）"
      : "强磁吸：强制吸附最近 K 线 OHLC（点击关闭）";

  return (
    <aside className="hidden lg:flex relative w-11 shrink-0 flex-col items-center py-2 gap-1 border-r border-[var(--tv-border)] bg-[var(--tv-panel)] z-30">
      {/* 十字光标 */}
      <button
        onClick={() => {
          setActiveTool("crosshair");
          setOpenGroup(null);
        }}
        title="十字光标 (Esc)"
        className={`w-8 h-8 flex items-center justify-center rounded transition cursor-pointer ${
          activeTool === "crosshair"
            ? "bg-[var(--tv-accent)] text-white"
            : "text-[var(--tv-text-muted)] hover:bg-[var(--tv-panel-hover)] hover:text-[var(--tv-text)]"
        }`}
      >
        <Crosshair className="w-4 h-4" />
      </button>

      {/* 分组专业画线工具 */}
      {TOOL_GROUPS.map((group) => {
        const Icon = group.icon;
        const isGroupActive = group.items.some((i) => i.id === activeTool);
        const currentGroupTool = groupLastTool[group.key] ?? group.items[0].id;
        return (
          <div key={group.key} className="relative flex items-center">
            <button
              onClick={() => selectTool(group.key, currentGroupTool)}
              onContextMenu={(e) => {
                e.preventDefault();
                setOpenGroup(openGroup === group.key ? null : group.key);
              }}
              title={`${group.title}（点击使用当前工具，点击右侧箭头展开列表）`}
              className={`w-8 h-8 flex items-center justify-center rounded transition cursor-pointer ${
                isGroupActive
                  ? "bg-[var(--tv-accent)] text-white"
                  : "text-[var(--tv-text-muted)] hover:bg-[var(--tv-panel-hover)] hover:text-[var(--tv-text)]"
              }`}
            >
              <Icon className="w-4 h-4" />
            </button>
            <button
              onClick={() => setOpenGroup(openGroup === group.key ? null : group.key)}
              title={`展开${group.title}`}
              className="absolute -right-1 bottom-0.5 w-3 h-3 flex items-center justify-center text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] cursor-pointer"
            >
              <ChevronRight className="w-2.5 h-2.5" />
            </button>

            {openGroup === group.key && (
              <div
                className="absolute left-11 top-0 w-56 rounded-lg border border-[var(--tv-border)] bg-[var(--tv-panel)] shadow-2xl py-1.5 z-40"
                onMouseLeave={() => setOpenGroup(null)}
              >
                <div className="px-3 py-1 text-[10px] font-semibold text-[var(--tv-text-muted)] border-b border-[var(--tv-border)] mb-1">
                  {group.title}
                </div>
                {group.items.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => selectTool(group.key, item.id)}
                    className={`w-full text-left px-3 py-1.5 text-xs flex items-center justify-between cursor-pointer transition ${
                      activeTool === item.id
                        ? "bg-[#2962ff28] text-[var(--tv-accent)] font-semibold"
                        : "text-[var(--tv-text)] hover:bg-[var(--tv-panel-hover)]"
                    }`}
                  >
                    <span>{item.label}</span>
                    {item.id === "frvp" && <BarChart3 className="w-3 h-3 opacity-60" />}
                    {item.id === "anchored_vwap" && <Activity className="w-3 h-3 opacity-60" />}
                    {item.id === "text_note" && <PenTool className="w-3 h-3 opacity-60" />}
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}

      {/* 测量尺 */}
      <button
        onClick={() => {
          setActiveTool("measure");
          setOpenGroup(null);
        }}
        title="测量标尺（计算涨跌幅、K线数与时长）"
        className={`w-8 h-8 flex items-center justify-center rounded transition cursor-pointer ${
          activeTool === "measure"
            ? "bg-[var(--tv-accent)] text-white"
            : "text-[var(--tv-text-muted)] hover:bg-[var(--tv-panel-hover)] hover:text-[var(--tv-text)]"
        }`}
      >
        <Ruler className="w-4 h-4" />
      </button>

      <div className="w-6 h-px bg-[var(--tv-border)] my-1" />

      {/* 强弱磁吸 */}
      <button
        onClick={cycleMagnetMode}
        title={magnetLabel}
        className={`relative w-8 h-8 flex items-center justify-center rounded transition cursor-pointer ${
          magnetMode !== "off"
            ? "bg-[#2962ff24] text-[var(--tv-accent)] border border-[var(--tv-accent)]/60"
            : "text-[var(--tv-text-muted)] hover:bg-[var(--tv-panel-hover)] hover:text-[var(--tv-text)]"
        }`}
      >
        <Magnet className="w-4 h-4" />
        {magnetMode === "strong" && (
          <span className="absolute -top-0.5 -right-0.5 text-[8px] px-0.5 rounded bg-[var(--tv-accent)] text-white font-bold">
            强
          </span>
        )}
        {magnetMode === "weak" && (
          <span className="absolute -top-0.5 -right-0.5 text-[8px] px-0.5 rounded bg-[#f59e0b] text-white font-bold">
            弱
          </span>
        )}
      </button>

      {/* 显隐全部画线 */}
      <button
        onClick={toggleAllDrawingsVisible}
        title={allDrawingsVisible ? "隐藏当前图表所有画线" : "显示所有画线"}
        className={`w-8 h-8 flex items-center justify-center rounded transition cursor-pointer ${
          !allDrawingsVisible
            ? "text-[#f59e0b] bg-[#f59e0b1f]"
            : "text-[var(--tv-text-muted)] hover:bg-[var(--tv-panel-hover)] hover:text-[var(--tv-text)]"
        }`}
      >
        {allDrawingsVisible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
      </button>

      {/* 快捷切到右侧对象树 */}
      <button
        onClick={() => setRightPanelTab("objects")}
        title="打开对象树面板管理画线与指标"
        className="w-8 h-8 flex items-center justify-center rounded text-[var(--tv-text-muted)] hover:bg-[var(--tv-panel-hover)] hover:text-[var(--tv-text)] cursor-pointer transition"
      >
        <Layers className="w-4 h-4" />
      </button>

      <div className="mt-auto flex flex-col items-center gap-1">
        {pane.drawings.length > 0 && (
          <span className="text-[10px] text-[var(--tv-text-muted)]" title="当前标的画线数量">
            {pane.drawings.length}线
          </span>
        )}
        <button
          disabled={!selectedDrawingId && pane.drawings.length === 0}
          onClick={() => {
            if (selectedDrawingId) {
              void deleteDrawing(selectedDrawingId);
            } else if (pane.drawings.length > 0 && window.confirm(`清空 ${pane.symbol} 全部 ${pane.drawings.length} 条画线？`)) {
              void clearPaneDrawings(pane.id);
            }
          }}
          title={selectedDrawingId ? "删除当前选中画线 (Delete)" : "清空当前标的画线"}
          className={`w-8 h-8 flex items-center justify-center rounded transition ${
            selectedDrawingId || pane.drawings.length > 0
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
