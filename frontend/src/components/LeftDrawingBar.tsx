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
    key: "lines", title: "トレンドライン・チャネル", icon: TrendingUp,
    items: [
      { id: "trend_line", label: "トレンドライン" }, { id: "ray", label: "レイ（右方向延長）" },
      { id: "info_line", label: "情報ライン（値幅・角度付き）" }, { id: "extended_line", label: "延長ライン（両方向）" },
      { id: "horizontal_line", label: "水平線（サポート/レジスタンス）" }, { id: "horizontal_ray", label: "水平レイ" },
      { id: "vertical_line", label: "垂直線" }, { id: "parallel_channel", label: "平行チャネル" },
      { id: "pitchfork", label: "ピッチフォーク" },
    ],
  },
  {
    key: "fib_gann", title: "フィボナッチ・ギャン", icon: SlidersHorizontal,
    items: [
      { id: "fib_retracement", label: "フィボナッチ・リトレースメント", section: "フィボナッチ" }, { id: "fib_extension", label: "トレンドベースのフィボナッチ拡張" },
      { id: "fib_channel", label: "フィボナッチ・チャネル" }, { id: "fib_time_zone", label: "フィボナッチ・タイムゾーン" },
      { id: "fib_speed_fan", label: "フィボナッチ・スピードレジスタンスファン" }, { id: "fib_trend_time", label: "トレンドベースのフィボナッチ時間" },
      { id: "fib_circles", label: "フィボナッチ・サークル" }, { id: "fib_spiral", label: "フィボナッチ・スパイラル" },
      { id: "fib_speed_arcs", label: "フィボナッチ・スピードレジスタンスアーク" }, { id: "fib_wedge", label: "フィボナッチ・ウェッジ" },
      { id: "pitchfan", label: "ピッチファン" }, { id: "gann_box", label: "ギャンボックス", section: "ギャン" },
      { id: "gann_square_fixed", label: "ギャンスクエア（固定）" }, { id: "gann_square", label: "ギャンスクエア" }, { id: "gann_fan", label: "ギャンファン" },
    ],
  },
  {
    key: "brush_shapes", title: "ブラシ・図形", icon: Brush,
    items: [
      { id: "brush", label: "ブラシ（フリーハンド）" }, { id: "highlighter", label: "蛍光ペン（半透明）" },
      { id: "rectangle", label: "長方形" }, { id: "ellipse", label: "円・楕円" }, { id: "triangle", label: "三角形" },
      { id: "path", label: "パス（ダブルクリックで確定）" }, { id: "arrow_line", label: "矢印ライン" },
      { id: "arrow_up", label: "上矢印マーカー" }, { id: "arrow_down", label: "下矢印マーカー" },
    ],
  },
  {
    key: "annotations", title: "テキスト・価格注釈", icon: MessageSquare,
    items: [{ id: "text_note", label: "テキスト" }, { id: "price_label", label: "価格ラベル" }, { id: "callout", label: "吹き出し（コールアウト）" }],
  },
  {
    key: "patterns", title: "チャートパターン・波動・サイクル", icon: Waves,
    items: [
      { id: "harmonic_xabcd", label: "XABCDパターン", section: "チャートパターン" },
      { id: "cypher_pattern", label: "サイファーパターン" },
      { id: "head_shoulders", label: "ヘッドアンドショルダー" },
      { id: "abcd_pattern", label: "ABCDパターン" },
      { id: "triangle_pattern", label: "トライアングルパターン" },
      { id: "three_drives", label: "スリードライブパターン" },
      { id: "elliott_wave", label: "エリオット推進波 (1·2·3·4·5)", section: "エリオット波動" },
      { id: "elliott_correction", label: "エリオット修正波 (A·B·C)" },
      { id: "elliott_triangle", label: "エリオット・トライアングル波 (A·B·C·D·E)" },
      { id: "elliott_double_combo", label: "エリオット・ダブルコンボ波 (W·X·Y)" },
      { id: "elliott_triple_combo", label: "エリオット・トリプルコンボ波 (W·X·Y·X·Z)" },
      { id: "cyclic_lines", label: "サイクリックライン", section: "サイクル" },
      { id: "time_cycles", label: "タイムサイクル" },
      { id: "sine_line", label: "サインライン" },
    ],
  },
  {
    key: "position_measure", title: "予測・出来高・計測", icon: Target,
    items: [
      { id: "long_position", label: "ロングポジション", section: "予測" },
      { id: "short_position", label: "ショートポジション" },
      { id: "forecast", label: "予測" },
      { id: "bars_pattern", label: "バーパターン" },
      { id: "ghost_feed", label: "ゴーストフィード" },
      { id: "projection", label: "プロジェクション" },
      { id: "anchored_vwap", label: "アンカー付きVWAP", section: "出来高ベース" },
      { id: "frvp", label: "固定期間出来高プロファイル" },
      { id: "anchored_vp", label: "アンカー付き出来高プロファイル" },
      { id: "price_range", label: "価格レンジ", section: "計測" },
      { id: "date_range", label: "日付レンジ" },
      { id: "date_price_range", label: "日付・価格レンジ" },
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
  const magnetLabel = magnetMode === "off" ? "マグネット：オフ（クリックで弱マグネットに切替）" : magnetMode === "weak" ? "弱マグネット：OHLC付近に自動吸着（クリックで強マグネット）" : "強マグネット：最も近いローソク足OHLCに強制吸着（クリックでオフ）";
  const anyHidden = !visibilityLayers.drawings || !visibilityLayers.indicators || !visibilityLayers.scriptsAndPositions;

  return (
    <aside className="hidden lg:flex relative w-11 shrink-0 flex-col items-center py-2 gap-1 border-r border-[var(--tv-border)] bg-[var(--tv-panel)] z-40">
      <button onClick={() => { setActiveTool("crosshair"); setOpenGroup(null); setVisOpen(false); }} title="クロスヘア (Esc)" className={btnCls(activeTool === "crosshair", "solid")}><Crosshair className="w-4 h-4" /></button>

      {TOOL_GROUPS.map((g) => {
        const Icon = g.icon;
        const cur = groupLast[g.key] ?? g.items[0].id;
        return (
          <div key={g.key} className="relative flex items-center">
            <button onClick={() => { setVisOpen(false); selectTool(g.key, cur); }} onContextMenu={(e) => { e.preventDefault(); setVisOpen(false); setOpenGroup(openGroup === g.key ? null : g.key); }} title={`${g.title}（クリックで現在のツールを使用、右の矢印で一覧を展開）`} className={btnCls(g.items.some((i) => i.id === activeTool), "solid")}>
              <Icon className="w-4 h-4" />
            </button>
            <button onClick={() => { setVisOpen(false); setOpenGroup(openGroup === g.key ? null : g.key); }} aria-label={`${g.title}を展開`} title={`${g.title}を展開`} className="absolute -right-1 bottom-0.5 w-3 h-3 flex items-center justify-center text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] cursor-pointer"><ChevronRight className="w-2.5 h-2.5" /></button>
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
                        <button type="button" onClick={(e) => { e.stopPropagation(); toggleFavoriteTool(it.id); }} title={fav ? "お気に入りから削除" : "お気に入りバーに追加"} aria-label={`${it.label}をお気に入り`} className={`p-1 rounded cursor-pointer ${fav ? "text-[#f59e0b]" : "text-[var(--tv-text-muted)]/50 hover:text-[#f59e0b]"}`}><Star className={`w-3 h-3 ${fav ? "fill-current" : ""}`} /></button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}

      <button onClick={() => { setActiveTool("measure"); setOpenGroup(null); }} title="ものさし（騰落率・バー数・期間を計測）" className={btnCls(activeTool === "measure", "solid")}><Ruler className="w-4 h-4" /></button>
      <button onClick={() => { setActiveTool("zoom_box"); setOpenGroup(null); }} title="ズームイン（ドラッグ選択範囲を拡大）" className={btnCls(activeTool === "zoom_box", "solid")}><ZoomIn className="w-4 h-4" /></button>
      <div className="w-6 h-px bg-[var(--tv-border)] my-0.5" />

      <button onClick={cycleMagnetMode} title={magnetLabel} className={`relative ${btnCls(magnetMode !== "off")}`}>
        <Magnet className="w-4 h-4" />
        {magnetMode !== "off" && <span className={`absolute -top-0.5 -right-0.5 text-[8px] px-0.5 rounded text-white font-bold ${magnetMode === "strong" ? "bg-[var(--tv-accent)]" : "bg-[#f59e0b]"}`}>{magnetMode === "strong" ? "強" : "弱"}</span>}
      </button>
      <button onClick={toggleStayInDrawingMode} title={stayInDrawingMode ? "連続描画モード：オン（描画後もツールを維持）" : "連続描画モードをオン"} className={btnCls(stayInDrawingMode)}><InfinityIcon className="w-4 h-4" /></button>
      <button onClick={toggleAllDrawingsLocked} title={allDrawingsLocked ? "すべての描画ロックを解除" : "すべての描画をロック（誤操作防止）"} className={btnCls(allDrawingsLocked, "warn")}>{allDrawingsLocked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}</button>

      <div className="relative flex items-center">
        <button onClick={toggleHideAllLayers} title={anyHidden ? "すべてのレイヤーを再表示" : "描画・インジケーター・スクリプトを一括非表示"} className={btnCls(anyHidden, "warn")}>{anyHidden ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}</button>
        <button onClick={() => { setOpenGroup(null); setVisOpen(!visOpen); }} aria-label="レイヤー表示オプション" title="レイヤー別表示設定（描画・指標・スクリプト）" className="absolute -right-1 bottom-0.5 w-3 h-3 flex items-center justify-center text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] cursor-pointer"><ChevronRight className="w-2.5 h-2.5" /></button>
        {visOpen && (
          <div className="absolute left-11 bottom-0 w-48 rounded-lg border border-[var(--tv-border)] bg-[var(--tv-panel)] shadow-2xl py-1.5 z-40 text-xs" onMouseLeave={() => setVisOpen(false)}>
            <div className="px-3 py-1 text-[10px] font-semibold text-[var(--tv-text-muted)] border-b border-[var(--tv-border)] mb-1">レイヤー表示設定</div>
            {([["drawings", "描画を表示"], ["indicators", "インジケーターを表示"], ["scriptsAndPositions", "スクリプト・建玉を表示"]] as const).map(([k, lbl]) => (
              <label key={k} className="flex items-center justify-between px-3 py-1.5 hover:bg-[var(--tv-panel-hover)] cursor-pointer">
                <span>{lbl}</span>
                <input type="checkbox" checked={visibilityLayers[k]} onChange={(e) => setVisibilityLayer(k, e.target.checked)} className="accent-[var(--tv-accent)]" />
              </label>
            ))}
          </div>
        )}
      </div>

      <button onClick={toggleFavoritesBar} title={showFavoritesBar ? "お気に入り描画ツールバーを非表示" : "お気に入り描画ツールバーを表示"} className={`w-8 h-8 flex items-center justify-center rounded transition cursor-pointer ${showFavoritesBar && favoriteTools.length > 0 ? "text-[#f59e0b] bg-[#f59e0b1a]" : "text-[var(--tv-text-muted)] hover:bg-[var(--tv-panel-hover)] hover:text-[var(--tv-text)]"}`}><Star className={`w-4 h-4 ${showFavoritesBar && favoriteTools.length > 0 ? "fill-current" : ""}`} /></button>
      <button onClick={() => setRightPanelTab("objects")} title="オブジェクトツリーを開いて描画と指標を管理" className="w-8 h-8 flex items-center justify-center rounded text-[var(--tv-text-muted)] hover:bg-[var(--tv-panel-hover)] hover:text-[var(--tv-text)] cursor-pointer transition"><Layers className="w-4 h-4" /></button>

      <div className="mt-auto flex flex-col items-center gap-1">
        {pane.drawings.length > 0 && <span className="text-[10px] text-[var(--tv-text-muted)]" title="現在の銘柄の描画数">{pane.drawings.length}件</span>}
        <button
          disabled={!selectedDrawingId && !pane.drawings.length}
          onClick={() => { if (selectedDrawingId) void deleteDrawing(selectedDrawingId); else if (pane.drawings.length && window.confirm(`${pane.symbol} の描画（全 ${pane.drawings.length} 件）をすべて削除しますか？`)) void clearPaneDrawings(pane.id); }}
          title={selectedDrawingId ? "選択中の描画を削除 (Delete)" : "現在の銘柄の描画をすべて削除"}
          className={`w-8 h-8 flex items-center justify-center rounded transition ${selectedDrawingId || pane.drawings.length ? "text-[#ef5350] hover:bg-[#ef535022] cursor-pointer" : "text-[var(--tv-text-muted)] opacity-35 cursor-not-allowed"}`}
        ><Trash2 className="w-4 h-4" /></button>
      </div>
    </aside>
  );
}
