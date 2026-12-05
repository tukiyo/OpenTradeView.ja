import {
  Activity, BarChart3, Brush, ChevronRight, Crosshair, Eye, EyeOff, Infinity as InfinityIcon,
  Layers, Lock, Magnet, MessageSquare, PenTool, Ruler, SlidersHorizontal, Star, Target, Trash2,
  TrendingUp, Unlock, Waves, ZoomIn,
} from "lucide-react";
import { useState, type ComponentType } from "react";
import { useShallow } from "zustand/react/shallow";
import { useActivePane, useAppStore } from "../store/useAppStore";
import type { DrawingTool } from "../types/market";

export interface ToolItem { id: DrawingTool; label: string; section?: string; }
export interface ToolGroup { key: string; title: string; icon: ComponentType<{ className?: string }>; items: ToolItem[]; }

export const TOOL_GROUPS: ToolGroup[] = [
  {
    key: "lines", title: "趋势线与通道", icon: TrendingUp,
    items: [
      { id: "trend_line", label: "趋势线" }, { id: "ray", label: "射线（向右延伸）" },
      { id: "info_line", label: "信息线（含价差/角度）" }, { id: "extended_line", label: "扩展线（双向延伸）" },
      { id: "horizontal_line", label: "水平支撑/阻力线" }, { id: "horizontal_ray", label: "水平射线" },
      { id: "vertical_line", label: "垂直时间线" }, { id: "parallel_channel", label: "平行通道" },
      { id: "pitchfork", label: "干草叉 Pitchfork" },
    ],
  },
  {
    key: "fib_gann", title: "斐波那契与江恩", icon: SlidersHorizontal,
    items: [
      { id: "fib_retracement", label: "斐波那契回撤", section: "斐波那契" }, { id: "fib_extension", label: "斐波那契趋势扩展" },
      { id: "fib_channel", label: "斐波那契通道" }, { id: "fib_time_zone", label: "斐波那契时区" },
      { id: "fib_speed_fan", label: "斐波那契速度阻力扇" }, { id: "fib_trend_time", label: "斐波那契趋势时间" },
      { id: "fib_circles", label: "斐波那契圈" }, { id: "fib_spiral", label: "斐波那契螺旋" },
      { id: "fib_speed_arcs", label: "斐波那契速度阻力弧" }, { id: "fib_wedge", label: "斐波那契楔形" },
      { id: "pitchfan", label: "倾斜扇形 Pitchfan" }, { id: "gann_box", label: "江恩箱", section: "江恩" },
      { id: "gann_square_fixed", label: "固定江恩正方" }, { id: "gann_square", label: "江恩正方" }, { id: "gann_fan", label: "江恩扇" },
    ],
  },
  {
    key: "brush_shapes", title: "画笔与几何图形", icon: Brush,
    items: [
      { id: "brush", label: "画笔（自由涂鸦）" }, { id: "highlighter", label: "荧光笔（宽半透明）" },
      { id: "rectangle", label: "矩形区域" }, { id: "ellipse", label: "圆与椭圆" }, { id: "triangle", label: "三角形" },
      { id: "path", label: "折线路径（双击完成）" }, { id: "arrow_line", label: "箭头线" },
      { id: "arrow_up", label: "向上箭头标记" }, { id: "arrow_down", label: "向下箭头标记" },
    ],
  },
  {
    key: "annotations", title: "文字与价格标注", icon: MessageSquare,
    items: [{ id: "text_note", label: "文字标注" }, { id: "price_label", label: "价格标签" }, { id: "callout", label: "气泡标注 Callout" }],
  },
  {
    key: "patterns", title: "图表形态、波浪与循环", icon: Waves,
    items: [
      { id: "harmonic_xabcd", label: "XABCD形态", section: "图表形态" },
      { id: "cypher_pattern", label: "赛福形态" },
      { id: "head_shoulders", label: "头肩形态" },
      { id: "abcd_pattern", label: "ABCD形态" },
      { id: "triangle_pattern", label: "三角形态" },
      { id: "three_drives", label: "三驱形态" },
      { id: "elliott_wave", label: "艾略特脉冲波 (1·2·3·4·5)", section: "艾略特波浪" },
      { id: "elliott_correction", label: "艾略特修正浪 (A·B·C)" },
      { id: "elliott_triangle", label: "艾略特三角波 (A·B·C·D·E)" },
      { id: "elliott_double_combo", label: "艾略特双重组合浪 (W·X·Y)" },
      { id: "elliott_triple_combo", label: "艾略特三重组合浪 (W·X·Y·X·Z)" },
      { id: "cyclic_lines", label: "循环线", section: "循环" },
      { id: "time_cycles", label: "时间循环" },
      { id: "sine_line", label: "正弦线" },
    ],
  },
  {
    key: "position_measure", title: "预测、成交量与测量", icon: Target,
    items: [
      { id: "long_position", label: "多头仓位", section: "预测" },
      { id: "short_position", label: "空头仓位" },
      { id: "forecast", label: "仓位预测" },
      { id: "bars_pattern", label: "K线形态" },
      { id: "ghost_feed", label: "模拟K线" },
      { id: "projection", label: "扇形" },
      { id: "anchored_vwap", label: "锚定VWAP", section: "基于成交量" },
      { id: "frvp", label: "固定范围成交量分布图" },
      { id: "anchored_vp", label: "锚定成交量分布图" },
      { id: "price_range", label: "价格范围", section: "测量" },
      { id: "date_range", label: "日期范围" },
      { id: "date_price_range", label: "日期和价格范围" },
    ],
  },
];

const btnCls = (active: boolean, tone = "accent") =>
  `w-8 h-8 flex items-center justify-center rounded transition cursor-pointer ${
    active
      ? tone === "solid" ? "bg-[var(--tv-accent)] text-white"
      : tone === "warn" ? "bg-[#f59e0b1f] text-[#f59e0b] border border-[#f59e0b]/60"
      : "bg-[#2962ff24] text-[var(--tv-accent)] border border-[var(--tv-accent)]/60"
      : "text-[var(--tv-text-muted)] hover:bg-[var(--tv-panel-hover)] hover:text-[var(--tv-text)]"
  }`;

export function LeftDrawingBar() {
  const pane = useActivePane();
  const {
    activeTool, magnetMode, stayInDrawingMode, allDrawingsLocked, visibilityLayers, favoriteTools,
    showFavoritesBar, selectedDrawingId, setActiveTool, cycleMagnetMode, toggleStayInDrawingMode,
    toggleAllDrawingsLocked, setVisibilityLayer, toggleHideAllLayers, toggleFavoriteTool,
    toggleFavoritesBar, deleteDrawing, clearPaneDrawings, setRightPanelTab,
  } = useAppStore(
    useShallow((s) => ({
      activeTool: s.activeTool, magnetMode: s.magnetMode, stayInDrawingMode: s.stayInDrawingMode,
      allDrawingsLocked: s.allDrawingsLocked, visibilityLayers: s.visibilityLayers,
      favoriteTools: s.favoriteTools, showFavoritesBar: s.showFavoritesBar, selectedDrawingId: s.selectedDrawingId,
      setActiveTool: s.setActiveTool, cycleMagnetMode: s.cycleMagnetMode, toggleStayInDrawingMode: s.toggleStayInDrawingMode,
      toggleAllDrawingsLocked: s.toggleAllDrawingsLocked, setVisibilityLayer: s.setVisibilityLayer,
      toggleHideAllLayers: s.toggleHideAllLayers, toggleFavoriteTool: s.toggleFavoriteTool,
      toggleFavoritesBar: s.toggleFavoritesBar, deleteDrawing: s.deleteDrawing, clearPaneDrawings: s.clearPaneDrawings,
      setRightPanelTab: s.setRightPanelTab,
    }))
  );

  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [visOpen, setVisOpen] = useState(false);
  const [groupLast, setGroupLast] = useState<Record<string, DrawingTool>>({
    lines: "trend_line", fib_gann: "fib_retracement", brush_shapes: "brush",
    annotations: "text_note", patterns: "elliott_wave", position_measure: "long_position",
  });

  const selectTool = (k: string, id: DrawingTool) => { setGroupLast((p) => ({ ...p, [k]: id })); setActiveTool(id); setOpenGroup(null); };
  const magnetLabel = magnetMode === "off" ? "磁吸：关闭（点击开启弱磁吸）" : magnetMode === "weak" ? "弱磁吸：贴近 OHLC 自动吸附（点击切强磁吸）" : "强磁吸：强制吸附最近 K 线 OHLC（点击关闭）";
  const anyHidden = !visibilityLayers.drawings || !visibilityLayers.indicators || !visibilityLayers.scriptsAndPositions;

  return (
    <aside className="hidden lg:flex relative w-11 shrink-0 flex-col items-center py-2 gap-1 border-r border-[var(--tv-border)] bg-[var(--tv-panel)] z-30">
      <button onClick={() => { setActiveTool("crosshair"); setOpenGroup(null); setVisOpen(false); }} title="十字光标 (Esc)" className={btnCls(activeTool === "crosshair", "solid")}><Crosshair className="w-4 h-4" /></button>

      {TOOL_GROUPS.map((g) => {
        const Icon = g.icon;
        const cur = groupLast[g.key] ?? g.items[0].id;
        return (
          <div key={g.key} className="relative flex items-center">
            <button onClick={() => { setVisOpen(false); selectTool(g.key, cur); }} onContextMenu={(e) => { e.preventDefault(); setVisOpen(false); setOpenGroup(openGroup === g.key ? null : g.key); }} title={`${g.title}（点击使用当前工具，点击右侧箭头展开列表）`} className={btnCls(g.items.some((i) => i.id === activeTool), "solid")}>
              <Icon className="w-4 h-4" />
            </button>
            <button onClick={() => { setVisOpen(false); setOpenGroup(openGroup === g.key ? null : g.key); }} aria-label={`展开${g.title}`} title={`展开${g.title}`} className="absolute -right-1 bottom-0.5 w-3 h-3 flex items-center justify-center text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] cursor-pointer"><ChevronRight className="w-2.5 h-2.5" /></button>
            {openGroup === g.key && (
              <div className="absolute left-11 top-0 w-64 max-h-[76vh] overflow-y-auto rounded-lg border border-[var(--tv-border)] bg-[var(--tv-panel)] shadow-2xl py-1.5 z-40" onMouseLeave={() => setOpenGroup(null)}>
                <div className="px-3 py-1 text-[10px] font-semibold text-[var(--tv-text-muted)] border-b border-[var(--tv-border)] mb-1">{g.title}</div>
                {g.items.map((it) => {
                  const fav = favoriteTools.includes(it.id);
                  return (
                    <div key={it.id}>
                      {it.section && <div className="px-3 pt-2 pb-1 text-[10px] font-semibold text-[var(--tv-accent)] uppercase tracking-wider border-t border-[var(--tv-border)]/50 first:border-t-0">{it.section}</div>}
                      <div className={`flex items-center justify-between px-2 py-1 text-xs transition ${activeTool === it.id ? "bg-[#2962ff28] text-[var(--tv-accent)] font-semibold" : "text-[var(--tv-text)] hover:bg-[var(--tv-panel-hover)]"}`}>
                        <button onClick={() => selectTool(g.key, it.id)} className="flex-1 text-left px-1 py-0.5 flex items-center gap-1.5 cursor-pointer truncate">
                          <span className="truncate">{it.label}</span>
                          {it.id === "frvp" && <BarChart3 className="w-3 h-3 opacity-60 shrink-0" />}
                          {it.id === "anchored_vwap" && <Activity className="w-3 h-3 opacity-60 shrink-0" />}
                          {it.id === "text_note" && <PenTool className="w-3 h-3 opacity-60 shrink-0" />}
                        </button>
                        <button type="button" onClick={(e) => { e.stopPropagation(); toggleFavoriteTool(it.id); }} title={fav ? "取消收藏" : "收藏到悬浮快捷栏"} aria-label={`收藏 ${it.label}`} className={`p-1 rounded cursor-pointer ${fav ? "text-[#f59e0b]" : "text-[var(--tv-text-muted)]/50 hover:text-[#f59e0b]"}`}><Star className={`w-3 h-3 ${fav ? "fill-current" : ""}`} /></button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}

      <button onClick={() => { setActiveTool("measure"); setOpenGroup(null); }} title="测量标尺（计算涨跌幅、K线数与时长）" className={btnCls(activeTool === "measure", "solid")}><Ruler className="w-4 h-4" /></button>
      <button onClick={() => { setActiveTool("zoom_box"); setOpenGroup(null); }} title="放大镜（拖选区域聚焦放大）" className={btnCls(activeTool === "zoom_box", "solid")}><ZoomIn className="w-4 h-4" /></button>
      <div className="w-6 h-px bg-[var(--tv-border)] my-0.5" />

      <button onClick={cycleMagnetMode} title={magnetLabel} className={`relative ${btnCls(magnetMode !== "off")}`}>
        <Magnet className="w-4 h-4" />
        {magnetMode !== "off" && <span className={`absolute -top-0.5 -right-0.5 text-[8px] px-0.5 rounded text-white font-bold ${magnetMode === "strong" ? "bg-[var(--tv-accent)]" : "bg-[#f59e0b]"}`}>{magnetMode === "strong" ? "强" : "弱"}</span>}
      </button>
      <button onClick={toggleStayInDrawingMode} title={stayInDrawingMode ? "连续绘图模式：已开启（绘制后保留当前工具）" : "开启连续绘图模式"} className={btnCls(stayInDrawingMode)}><InfinityIcon className="w-4 h-4" /></button>
      <button onClick={toggleAllDrawingsLocked} title={allDrawingsLocked ? "解锁全部画线" : "锁定全部画线（防止误拖）"} className={btnCls(allDrawingsLocked, "warn")}>{allDrawingsLocked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}</button>

      <div className="relative flex items-center">
        <button onClick={toggleHideAllLayers} title={anyHidden ? "恢复显示全部图层" : "一键隐藏所有画线、指标与脚本"} className={btnCls(anyHidden, "warn")}>{anyHidden ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}</button>
        <button onClick={() => { setOpenGroup(null); setVisOpen(!visOpen); }} aria-label="分层显隐选项" title="分层显隐设置（画线/指标/脚本）" className="absolute -right-1 bottom-0.5 w-3 h-3 flex items-center justify-center text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] cursor-pointer"><ChevronRight className="w-2.5 h-2.5" /></button>
        {visOpen && (
          <div className="absolute left-11 bottom-0 w-48 rounded-lg border border-[var(--tv-border)] bg-[var(--tv-panel)] shadow-2xl py-1.5 z-40 text-xs" onMouseLeave={() => setVisOpen(false)}>
            <div className="px-3 py-1 text-[10px] font-semibold text-[var(--tv-text-muted)] border-b border-[var(--tv-border)] mb-1">图层显隐控制</div>
            {([["drawings", "显示画线"], ["indicators", "显示技术指标"], ["scriptsAndPositions", "显示脚本与持仓"]] as const).map(([k, lbl]) => (
              <label key={k} className="flex items-center justify-between px-3 py-1.5 hover:bg-[var(--tv-panel-hover)] cursor-pointer">
                <span>{lbl}</span>
                <input type="checkbox" checked={visibilityLayers[k]} onChange={(e) => setVisibilityLayer(k, e.target.checked)} className="accent-[var(--tv-accent)]" />
              </label>
            ))}
          </div>
        )}
      </div>

      <button onClick={toggleFavoritesBar} title={showFavoritesBar ? "隐藏悬浮收藏工具栏" : "显示悬浮收藏工具栏"} className={`w-8 h-8 flex items-center justify-center rounded transition cursor-pointer ${showFavoritesBar && favoriteTools.length > 0 ? "text-[#f59e0b] bg-[#f59e0b1a]" : "text-[var(--tv-text-muted)] hover:bg-[var(--tv-panel-hover)] hover:text-[var(--tv-text)]"}`}><Star className={`w-4 h-4 ${showFavoritesBar && favoriteTools.length > 0 ? "fill-current" : ""}`} /></button>
      <button onClick={() => setRightPanelTab("objects")} title="打开对象树面板管理画线与指标" className="w-8 h-8 flex items-center justify-center rounded text-[var(--tv-text-muted)] hover:bg-[var(--tv-panel-hover)] hover:text-[var(--tv-text)] cursor-pointer transition"><Layers className="w-4 h-4" /></button>

      <div className="mt-auto flex flex-col items-center gap-1">
        {pane.drawings.length > 0 && <span className="text-[10px] text-[var(--tv-text-muted)]" title="当前标的画线数量">{pane.drawings.length}线</span>}
        <button
          disabled={!selectedDrawingId && !pane.drawings.length}
          onClick={() => { if (selectedDrawingId) void deleteDrawing(selectedDrawingId); else if (pane.drawings.length && window.confirm(`清空 ${pane.symbol} 全部 ${pane.drawings.length} 条画线？`)) void clearPaneDrawings(pane.id); }}
          title={selectedDrawingId ? "删除当前选中画线 (Delete)" : "清空当前标的画线"}
          className={`w-8 h-8 flex items-center justify-center rounded transition ${selectedDrawingId || pane.drawings.length ? "text-[#ef5350] hover:bg-[#ef535022] cursor-pointer" : "text-[var(--tv-text-muted)] opacity-35 cursor-not-allowed"}`}
        ><Trash2 className="w-4 h-4" /></button>
      </div>
    </aside>
  );
}
