import {
  Activity, AlignEndHorizontal, AreaChart, ArrowUpDown, BarChart3, Bell, Bookmark, Bot, Calendar, Camera,
  CandlestickChart, ChevronDown, CirclePlus, FileCode2, GitCommitHorizontal, Grid3x3, Layers, LayoutGrid,
  Map as MapIcon, Maximize, Minimize, Moon, Redo2, RefreshCw, Rewind, Save, Search, Settings, SlidersHorizontal,
  Star, Sun, Trash2, TrendingUp, Undo2, X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { useActivePane, useAppStore } from "../store/useAppStore";
import type { ChartStyle, Interval, SplitMode, TimezoneMode } from "../types/market";
import { formatPrice } from "../utils/time";

export const ALL_INTERVALS: Array<{ value: Interval; shortLabel: string; label: string; group: string }> = [
  { value: "1m", shortLabel: "M1", label: "1分", group: "分足" },
  { value: "2m", shortLabel: "M2", label: "2分", group: "分足" },
  { value: "3m", shortLabel: "M3", label: "3分", group: "分足" },
  { value: "5m", shortLabel: "M5", label: "5分", group: "分足" },
  { value: "10m", shortLabel: "M10", label: "10分", group: "分足" },
  { value: "15m", shortLabel: "M15", label: "15分", group: "分足" },
  { value: "30m", shortLabel: "M30", label: "30分", group: "分足" },
  { value: "1h", shortLabel: "H1", label: "1時間", group: "時間足" },
  { value: "2h", shortLabel: "H2", label: "2時間", group: "時間足" },
  { value: "4h", shortLabel: "H4", label: "4時間", group: "時間足" },
  { value: "6h", shortLabel: "H6", label: "6時間", group: "時間足" },
  { value: "12h", shortLabel: "H12", label: "12時間", group: "時間足" },
  { value: "1d", shortLabel: "D1", label: "日足", group: "日・週・月足" },
  { value: "1wk", shortLabel: "W1", label: "週足", group: "日・週・月足" },
  { value: "1mo", shortLabel: "MN", label: "月足", group: "日・週・月足" },
];
const CHART_STYLE_GROUPS: Array<Array<{ value: ChartStyle; label: string; badge?: string }>> = [
  [
    { value: "bars", label: "バー" },
    { value: "candles", label: "ローソク足" },
    { value: "hollow", label: "中空ローソク足" },
    { value: "volume_candles", label: "出来高ローソク足" },
  ],
  [
    { value: "line", label: "ライン" },
    { value: "line_markers", label: "マーカー付きライン" },
    { value: "step_line", label: "ステップライン" },
  ],
  [
    { value: "area", label: "エリア" },
    { value: "hlc_area", label: "HLCエリア" },
    { value: "baseline", label: "ベースライン" },
  ],
  [
    { value: "columns", label: "コラム" },
    { value: "high_low", label: "高値-安値" },
  ],
  [
    { value: "volume_footprint", label: "出来高フットプリント" },
    { value: "tpo", label: "TPO" },
    { value: "session_vp", label: "セッション出来高プロファイル" },
  ],
  [
    { value: "heikin_ashi", label: "平均足" },
    { value: "renko", label: "練行足" },
    { value: "line_break", label: "新値足" },
    { value: "kagi", label: "カギ足" },
    { value: "point_figure", label: "ポイント＆フィギュア" },
    { value: "range_bars", label: "レンジバー" },
  ],
];
const CHART_STYLES = CHART_STYLE_GROUPS.flat();

function StyleIcon({ style }: { style: ChartStyle }) {
  if (style === "area" || style === "hlc_area") return <AreaChart className="w-3.5 h-3.5 shrink-0" />;
  if (style === "line" || style === "step_line") return <TrendingUp className="w-3.5 h-3.5 shrink-0" />;
  if (style === "line_markers") return <GitCommitHorizontal className="w-3.5 h-3.5 shrink-0" />;
  if (style === "baseline" || style === "kagi") return <Activity className="w-3.5 h-3.5 shrink-0" />;
  if (style === "columns" || style === "high_low" || style === "bars") return <BarChart3 className="w-3.5 h-3.5 shrink-0" />;
  if (style === "volume_footprint" || style === "tpo" || style === "session_vp") return <AlignEndHorizontal className="w-3.5 h-3.5 shrink-0" />;
  if (style === "point_figure" || style === "renko") return <Grid3x3 className="w-3.5 h-3.5 shrink-0" />;
  return <CandlestickChart className="w-3.5 h-3.5 shrink-0" />;
}
const SPLIT_PRESETS: Array<{ mode: SplitMode; label: string }> = [
  { mode: "1", label: "1画面" }, { mode: "2h", label: "左右2分割" }, { mode: "2v", label: "上下2分割" },
  { mode: "3", label: "左1・右2" }, { mode: "4", label: "4分割" }, { mode: "6", label: "6分割" }, { mode: "8", label: "8分割" },
];
const SYNC_ITEMS = [["symbol", "シンボルを同期"], ["interval", "時間足を同期"], ["crosshair", "クロスヘアを同期"], ["timeRange", "時間範囲を同期"]] as const;

export function TopToolbar() {
  const pane = useActivePane();
  const activeQuote = useAppStore((s) => s.quotes[pane.symbol]);
  const {
    splitMode, syncOptions, layoutId, layoutName, savedLayouts, layoutToast, showSessionHighlight, timezone,
    theme, colorScheme, showEventMarkers, replay, alerts, drawingUndoStack, drawingRedoStack, favoriteIntervals,
    compareSymbols, indicatorTemplates, bottomDrawerOpen, bottomTab, heatmapFullscreen, quantFullscreen, quantRunningCount,
    setInterval, setHeatmapFullscreen, setQuantFullscreen, toggleFavoriteInterval, setSessionMode, toggleSessionHighlight,
    toggleEventMarkers, startReplaySelection, exitReplay, openAlertCreator, undoDrawing, redoDrawing,
    setChartStyle, setTimezone, toggleTheme, toggleColorScheme, setSearchModalOpen, setIndicatorModalOpen,
    setPineImportModalOpen, setChartSettingsModalOpen, setCompareModalOpen, setBottomDrawer, loadPaneData,
    setSplitMode, setSyncOption, saveCurrentLayout, applyLayoutById, deleteLayoutById,
    saveIndicatorTemplate, applyIndicatorTemplate, deleteIndicatorTemplate, requestChartScreenshot,
  } = useAppStore(
    useShallow((s) => ({
      splitMode: s.splitMode, syncOptions: s.syncOptions, layoutId: s.layoutId, layoutName: s.layoutName,
      savedLayouts: s.savedLayouts, layoutToast: s.layoutToast, showSessionHighlight: s.showSessionHighlight,
      timezone: s.timezone, theme: s.theme, colorScheme: s.colorScheme, showEventMarkers: s.showEventMarkers,
      replay: s.replay, alerts: s.alerts, drawingUndoStack: s.drawingUndoStack, drawingRedoStack: s.drawingRedoStack,
      favoriteIntervals: s.favoriteIntervals, compareSymbols: s.compareSymbols, indicatorTemplates: s.indicatorTemplates,
      bottomDrawerOpen: s.bottomDrawerOpen, bottomTab: s.bottomTab, heatmapFullscreen: s.heatmapFullscreen,
      quantFullscreen: s.quantFullscreen, quantRunningCount: s.quantRunningCount,
      setInterval: s.setInterval, setHeatmapFullscreen: s.setHeatmapFullscreen, setQuantFullscreen: s.setQuantFullscreen, toggleFavoriteInterval: s.toggleFavoriteInterval,
      setSessionMode: s.setSessionMode, toggleSessionHighlight: s.toggleSessionHighlight, toggleEventMarkers: s.toggleEventMarkers,
      startReplaySelection: s.startReplaySelection, exitReplay: s.exitReplay, openAlertCreator: s.openAlertCreator,
      undoDrawing: s.undoDrawing, redoDrawing: s.redoDrawing, setChartStyle: s.setChartStyle, setTimezone: s.setTimezone,
      toggleTheme: s.toggleTheme, toggleColorScheme: s.toggleColorScheme, setSearchModalOpen: s.setSearchModalOpen,
      setIndicatorModalOpen: s.setIndicatorModalOpen, setPineImportModalOpen: s.setPineImportModalOpen,
      setChartSettingsModalOpen: s.setChartSettingsModalOpen, setCompareModalOpen: s.setCompareModalOpen,
      setBottomDrawer: s.setBottomDrawer, loadPaneData: s.loadPaneData, setSplitMode: s.setSplitMode,
      setSyncOption: s.setSyncOption, saveCurrentLayout: s.saveCurrentLayout, applyLayoutById: s.applyLayoutById,
      deleteLayoutById: s.deleteLayoutById, saveIndicatorTemplate: s.saveIndicatorTemplate,
      applyIndicatorTemplate: s.applyIndicatorTemplate, deleteIndicatorTemplate: s.deleteIndicatorTemplate,
      requestChartScreenshot: s.requestChartScreenshot,
    }))
  );

  const [openMenu, setOpenMenu] = useState<null | "interval" | "chartStyle" | "template" | "split" | "layout" | "camera">(null);
  const [mobileSettingsOpen, setMobileSettingsOpen] = useState(false);
  const [newLayoutName, setNewLayoutName] = useState("");
  const [newTemplateName, setNewTemplateName] = useState("");
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  const toggleFullscreen = async () => {
    try { if (!document.fullscreenElement) await document.documentElement.requestFullscreen(); else await document.exitFullscreen(); }
    catch { /* ignore */ }
  };

  const { symbol, interval, sessionMode, chartStyle, barsLoading, marketType, bars } = pane;
  const displayPrice = activeQuote?.price ?? bars[bars.length - 1]?.close ?? null;
  const pct = activeQuote?.change_percent ?? null;
  const isUp = (pct ?? 0) >= 0;
  const activeAlertsCount = alerts.filter((a) => a.status === "active").length;
  const upCls = colorScheme === "intl" ? "text-[#26a69a]" : "text-[#ef5350]";
  const downCls = colorScheme === "intl" ? "text-[#ef5350]" : "text-[#26a69a]";
  const isPaperOpen = bottomDrawerOpen && bottomTab === "paper";
  const visibleIntervals = ALL_INTERVALS.filter((i) => favoriteIntervals.includes(i.value) || i.value === interval);

  const toggleReplay = () => (replay.active || replay.selectingCutPoint ? exitReplay() : startReplaySelection());

  const renderSplitSync = (mobile = false) => (
    <div className={mobile ? "space-y-2 border-t border-[var(--tv-border)] pt-3" : "space-y-3"}>
      <div>
        <div className="text-[11px] font-semibold text-[var(--tv-text-muted)] mb-1.5">{mobile ? "マルチチャート分割・同期" : "分割レイアウト"}</div>
        <div className={`grid grid-cols-4 ${mobile ? "gap-1.5" : "gap-1"}`}>
          {SPLIT_PRESETS.map((p) => (
            <button key={p.mode} onClick={() => setSplitMode(p.mode)} className={`${mobile ? "py-2" : "py-1.5"} rounded text-[11px] border cursor-pointer ${splitMode === p.mode ? "bg-[var(--tv-accent)] text-white border-[var(--tv-accent)]" : "border-[var(--tv-border)] hover:bg-[var(--tv-panel-hover)]"}`}>{p.label}</button>
          ))}
        </div>
      </div>
      <div className={mobile ? "grid grid-cols-2 gap-1.5 pt-1" : "border-t border-[var(--tv-border)] pt-2 space-y-1.5"}>
        {!mobile && <div className="text-[11px] font-semibold text-[var(--tv-text-muted)]">マルチチャート連動同期</div>}
        {SYNC_ITEMS.map(([k, label]) => (
          <label key={k} className={`flex items-center justify-between cursor-pointer ${mobile ? "px-2.5 py-2 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)]" : "py-0.5"}`}>
            <span>{label}</span>
            <input type="checkbox" checked={syncOptions[k]} onChange={(e) => setSyncOption(k, e.target.checked)} className="accent-[var(--tv-accent)]" />
          </label>
        ))}
      </div>
    </div>
  );

  const renderLayoutMgr = (mobile = false) => (
    <div className={mobile ? "space-y-2 border-t border-[var(--tv-border)] pt-3" : "space-y-2.5"}>
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold text-[var(--tv-text-muted)]">{mobile ? `ワークスペースレイアウト（現在：${layoutName}）` : "ワークスペースレイアウト"}</span>
        <button onClick={() => { void saveCurrentLayout(); if (!mobile) setOpenMenu(null); }} className="flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--tv-accent)] text-white text-[11px] cursor-pointer"><Save className="w-3 h-3" /> 現在を保存</button>
      </div>
      <div className="flex gap-1">
        <input value={newLayoutName} onChange={(e) => setNewLayoutName(e.target.value)} placeholder="新しいレイアウト名..." className="flex-1 px-2 py-1 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] text-xs outline-none focus:border-[var(--tv-accent)]" />
        <button onClick={() => { const c = newLayoutName.trim(); if (!c) return; setNewLayoutName(""); void saveCurrentLayout(`layout-${Date.now()}`, c); }} className="px-2 py-1 rounded border border-[var(--tv-border)] hover:bg-[var(--tv-panel-hover)] cursor-pointer">別名保存</button>
      </div>
      <div className={mobile ? "space-y-1" : "max-h-40 overflow-y-auto space-y-1 border-t border-[var(--tv-border)] pt-2"}>
        {savedLayouts.map((ly) => (
          <div key={ly.id} className={`flex items-center justify-between px-2 py-1 rounded ${ly.id === layoutId ? "bg-[#2962ff24] text-[var(--tv-accent)]" : "hover:bg-[var(--tv-panel-hover)]"}`}>
            <button onClick={() => { setOpenMenu(null); setMobileSettingsOpen(false); void applyLayoutById(ly.id); }} className="flex-1 text-left truncate cursor-pointer">{ly.name} ({ly.config.splitMode})</button>
            {ly.id !== "default" && <button onClick={() => void deleteLayoutById(ly.id)} aria-label="レイアウトを削除" className="p-0.5 text-[var(--tv-text-muted)] hover:text-[#ef5350] cursor-pointer" title="レイアウトを削除"><Trash2 className="w-3 h-3" /></button>}
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <>
      {openMenu && <div className="fixed inset-0 z-40" onClick={() => setOpenMenu(null)} />}

      <header className="hidden lg:flex h-11 shrink-0 items-center justify-between border-b border-[var(--tv-border)] bg-[var(--tv-panel)] px-2 text-xs select-none relative z-40">
        <div className="flex items-center gap-1 min-w-0">
          <button onClick={() => setSearchModalOpen(true)} className="flex items-center gap-1.5 px-2 py-1 rounded hover:bg-[var(--tv-panel-hover)] font-semibold text-sm text-[var(--tv-text)] cursor-pointer shrink-0" title="銘柄を検索・切替 (ショートカット / または ⌘K)">
            <Search className="w-3.5 h-3.5 text-[var(--tv-accent)]" /><span>{symbol}</span>
          </button>
          <button onClick={() => setCompareModalOpen(true)} className={`relative p-1 rounded hover:bg-[var(--tv-panel-hover)] cursor-pointer shrink-0 ${compareSymbols.length > 0 ? "text-[var(--tv-accent)]" : "text-[var(--tv-text-muted)]"}`} title="銘柄を比較・重ね合わせ (+)" aria-label="銘柄を比較・重ね合わせ">
            <CirclePlus className="w-4 h-4" />
            {compareSymbols.length > 0 && <span className="absolute -top-0.5 -right-0.5 w-3 h-3 rounded-full bg-[var(--tv-accent)] text-white text-[9px] flex items-center justify-center">{compareSymbols.length}</span>}
          </button>
          <div className="h-4 w-px bg-[var(--tv-border)] mx-0.5 shrink-0" />

          <div className="relative flex items-center gap-0.5 shrink-0">
            {visibleIntervals.map((it) => (
              <button key={it.value} onClick={() => setInterval(it.value)} title={`${it.label} (${it.shortLabel})`} className={`px-1.5 py-1 rounded cursor-pointer transition whitespace-nowrap ${interval === it.value ? "bg-[var(--tv-accent)] text-white font-medium" : "text-[var(--tv-text-muted)] hover:bg-[var(--tv-panel-hover)] hover:text-[var(--tv-text)]"}`}>{it.shortLabel}</button>
            ))}
            <button onClick={() => setOpenMenu(openMenu === "interval" ? null : "interval")} className="p-1 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] cursor-pointer" title="すべての時間足とお気に入りを表示" aria-label="すべての時間足を表示"><ChevronDown className="w-3.5 h-3.5" /></button>
            {openMenu === "interval" && (
              <div className="absolute left-0 top-9 w-64 rounded-lg border border-[var(--tv-border)] bg-[var(--tv-panel)] shadow-2xl p-2 z-50 space-y-2">
                {(["分足", "時間足", "日・週・月足"] as const).map((grp) => (
                  <div key={grp} className="space-y-1">
                    <div className="px-1 text-[10px] font-semibold text-[var(--tv-text-muted)]">{grp}</div>
                    <div className="grid grid-cols-3 gap-1">
                      {ALL_INTERVALS.filter((i) => i.group === grp).map((it) => {
                        const isFav = favoriteIntervals.includes(it.value);
                        return (
                          <div key={it.value} className={`flex items-center justify-between px-1.5 py-1 rounded border text-[11px] ${interval === it.value ? "border-[var(--tv-accent)] bg-[#2962ff24] text-[var(--tv-accent)] font-medium" : "border-[var(--tv-border)]/70 bg-[var(--tv-bg)] hover:border-[var(--tv-accent)]"}`}>
                            <button onClick={() => { setInterval(it.value); setOpenMenu(null); }} className="flex-1 text-left cursor-pointer" title={it.label}><span>{it.shortLabel}</span> <span className="text-[10px] text-[var(--tv-text-muted)]">{it.label}</span></button>
                            <button onClick={(e) => { e.stopPropagation(); toggleFavoriteInterval(it.value); }} title={isFav ? "ツールバーから外す" : "ツールバーにお気に入り登録"} className={`p-0.5 cursor-pointer ${isFav ? "text-[#f59e0b]" : "text-[var(--tv-text-muted)]/40 hover:text-[#f59e0b]"}`}><Star className={`w-2.5 h-2.5 ${isFav ? "fill-current" : ""}`} /></button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="h-4 w-px bg-[var(--tv-border)] mx-0.5 shrink-0" />
          <div className="relative shrink-0">
            <button onClick={() => setOpenMenu(openMenu === "chartStyle" ? null : "chartStyle")} className="flex items-center gap-1 px-1.5 py-1 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text)] cursor-pointer whitespace-nowrap" title="チャート種類を選択（21種類）" aria-label="チャート種類">
              <StyleIcon style={chartStyle} />
              <span className="hidden xl:inline text-[11px]">{CHART_STYLES.find((s) => s.value === chartStyle)?.label ?? "ローソク足"}</span>
              <ChevronDown className="w-3 h-3 text-[var(--tv-text-muted)]" />
            </button>
            {openMenu === "chartStyle" && (
              <div className="absolute left-0 top-9 w-56 max-h-[calc(100vh-56px)] overflow-y-auto rounded-lg border border-[var(--tv-border)] bg-[var(--tv-panel)] shadow-2xl py-1 z-50">
                {CHART_STYLE_GROUPS.map((grp, gIdx) => (
                  <div key={gIdx} className={gIdx > 0 ? "mt-0.5 pt-0.5 border-t border-[var(--tv-border)]/70" : ""}>
                    {grp.map((st) => (
                      <button
                        key={st.value}
                        onClick={() => { setChartStyle(st.value); setOpenMenu(null); }}
                        className={`w-full flex items-center gap-2.5 px-3 py-1 text-xs text-left cursor-pointer transition ${chartStyle === st.value ? "bg-[#2962ff26] text-[var(--tv-accent)] font-semibold" : "text-[var(--tv-text)] hover:bg-[var(--tv-panel-hover)]"}`}
                      >
                        <StyleIcon style={st.value} />
                        <span className="truncate">{st.label}</span>
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
          <button onClick={() => setIndicatorModalOpen(true)} className="flex items-center gap-1 px-1.5 py-1 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text)] cursor-pointer shrink-0 whitespace-nowrap"><Activity className="w-3.5 h-3.5 text-[var(--tv-accent)]" /><span>インジケーター</span></button>
          <div className="relative shrink-0">
            <button onClick={() => setOpenMenu(openMenu === "template" ? null : "template")} className="flex items-center gap-0.5 px-1.5 py-1 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] cursor-pointer" title="インジケーターテンプレート" aria-label="インジケーターテンプレート"><Layers className="w-3.5 h-3.5" /><ChevronDown className="w-3 h-3" /></button>
            {openMenu === "template" && (
              <div className="absolute left-0 top-9 w-64 rounded-lg border border-[var(--tv-border)] bg-[var(--tv-panel)] shadow-2xl p-2.5 z-50 space-y-2">
                <div className="text-[11px] font-semibold text-[var(--tv-text-muted)]">現在のインジケーター構成を保存</div>
                <div className="flex gap-1">
                  <input
                    value={newTemplateName}
                    onChange={(e) => setNewTemplateName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key !== "Enter") return;
                      const c = newTemplateName.trim();
                      if (!c) return;
                      setNewTemplateName("");
                      void saveIndicatorTemplate(c);
                    }}
                    placeholder="テンプレート名を入力..."
                    className="flex-1 px-2 py-1 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] text-xs outline-none focus:border-[var(--tv-accent)]"
                  />
                  <button onClick={() => { const c = newTemplateName.trim(); if (!c) return; setNewTemplateName(""); void saveIndicatorTemplate(c); }} className="px-2 py-1 rounded bg-[var(--tv-accent)] text-white text-[11px] cursor-pointer">保存</button>
                </div>
                <div className="border-t border-[var(--tv-border)] pt-1.5 space-y-1 max-h-48 overflow-y-auto">
                  {indicatorTemplates.length === 0 ? (
                    <div className="px-2 py-2 text-center text-[11px] text-[var(--tv-text-muted)]">保存済みのテンプレートはありません</div>
                  ) : (
                    indicatorTemplates.map((t) => (
                      <div key={t.id} className="flex items-center justify-between gap-1 px-2 py-1 rounded hover:bg-[var(--tv-panel-hover)]">
                        <button onClick={() => { applyIndicatorTemplate(t.id); setOpenMenu(null); }} className="flex-1 text-left truncate cursor-pointer text-[var(--tv-text)]">{t.name}</button>
                        <button onClick={(e) => { e.stopPropagation(); void deleteIndicatorTemplate(t.id); }} aria-label={`テンプレート ${t.name} を削除`} className="p-0.5 shrink-0 text-[var(--tv-text-muted)] hover:text-[#ef5350] cursor-pointer" title="テンプレートを削除"><Trash2 className="w-3 h-3" /></button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          <button onClick={() => setPineImportModalOpen(true)} className="flex items-center gap-1 px-1.5 py-1 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text)] cursor-pointer shrink-0 whitespace-nowrap" title="ローカルファイルまたは GitHub URL から .pine スクリプトを読み込む"><FileCode2 className="w-3.5 h-3.5 text-[#26a69a]" /><span>Pine</span></button>
          <button onClick={toggleReplay} className={`flex items-center gap-1 px-1.5 py-1 rounded cursor-pointer shrink-0 whitespace-nowrap transition ${replay.active || replay.selectingCutPoint ? "bg-[var(--tv-accent)] text-white font-medium" : "hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text)]"}`} title="バーリプレイ（過去チャート再生・模擬トレード）"><Rewind className="w-3.5 h-3.5" /><span>リプレイ</span></button>
          <button onClick={toggleEventMarkers} className={`flex items-center gap-1 px-1.5 py-1 rounded border cursor-pointer shrink-0 whitespace-nowrap transition ${showEventMarkers ? "border-[var(--tv-accent)] text-[var(--tv-accent)] bg-[#2962ff1a]" : "border-[var(--tv-border)] text-[var(--tv-text-muted)]"}`} title="チャート下部に決算(E)・配当(D)・分割(S)イベントを表示"><Calendar className="w-3.5 h-3.5" /><span>イベント</span></button>
          <button onClick={() => openAlertCreator()} className="flex items-center gap-1 px-1.5 py-1 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text)] cursor-pointer shrink-0 whitespace-nowrap" title="24/7 価格アラートを作成・管理">
            <Bell className="w-3.5 h-3.5 text-[#f59e0b]" /><span>アラート</span>
            {activeAlertsCount > 0 && <span className="px-1 rounded-full bg-[#f59e0b]/25 text-[#f59e0b] text-[10px] font-mono">{activeAlertsCount}</span>}
          </button>
          <div className="h-4 w-px bg-[var(--tv-border)] mx-0.5 shrink-0" />
          <button onClick={() => void undoDrawing()} disabled={!drawingUndoStack.length} className="p-1 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text)] disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed shrink-0" title="描画を元に戻す (⌘Z / Ctrl+Z)" aria-label="描画を元に戻す"><Undo2 className="w-3.5 h-3.5" /></button>
          <button onClick={() => void redoDrawing()} disabled={!drawingRedoStack.length} className="p-1 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text)] disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed shrink-0" title="描画をやり直す (⇧⌘Z / Ctrl+Y)" aria-label="描画をやり直す"><Redo2 className="w-3.5 h-3.5" /></button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {layoutToast && (
            <div className="pointer-events-none fixed bottom-10 right-6 z-50 px-3 py-1.5 rounded-lg border border-[#26a69a]/40 bg-[var(--tv-panel)]/95 backdrop-blur text-[#26a69a] text-xs shadow-xl">
              {layoutToast}
            </div>
          )}
          <div className="relative">
            <button onClick={() => setOpenMenu(openMenu === "split" ? null : "split")} className={`flex items-center gap-1 px-1.5 py-1 rounded border cursor-pointer transition ${splitMode !== "1" ? "border-[var(--tv-accent)] text-[var(--tv-accent)] bg-[#2962ff1a]" : "border-[var(--tv-border)] text-[var(--tv-text)] hover:bg-[var(--tv-panel-hover)]"}`} title="マルチチャート分割・同期設定">
              <LayoutGrid className="w-3.5 h-3.5" /><span className="hidden 2xl:inline">{SPLIT_PRESETS.find((p) => p.mode === splitMode)?.label}</span>
            </button>
            {openMenu === "split" && <div className="absolute right-0 top-9 w-64 rounded-lg border border-[var(--tv-border)] bg-[var(--tv-panel)] shadow-2xl p-3 z-50">{renderSplitSync(false)}</div>}
          </div>
          <div className="relative">
            <button onClick={() => setOpenMenu(openMenu === "layout" ? null : "layout")} className="flex items-center gap-1 px-1.5 py-1 rounded border border-[var(--tv-border)] text-[var(--tv-text)] hover:bg-[var(--tv-panel-hover)] cursor-pointer" title={`現在のレイアウト：${layoutName}`}>
              <Bookmark className="w-3.5 h-3.5 text-[var(--tv-accent)]" /><span className="max-w-[70px] truncate hidden 2xl:inline">{layoutName}</span>
            </button>
            {openMenu === "layout" && <div className="absolute right-0 top-9 w-64 rounded-lg border border-[var(--tv-border)] bg-[var(--tv-panel)] shadow-2xl p-3 z-50">{renderLayoutMgr(false)}</div>}
          </div>
          {marketType === "us_equity" && (
            <div className="flex items-center bg-[var(--tv-bg)] rounded p-0.5 border border-[var(--tv-border)]">
              {(["eth", "rth"] as const).map((m) => (
                <button key={m} onClick={() => setSessionMode(m)} title={m === "eth" ? "米国株 23×5 時間外取引（夜間・プレ・アフター含む）" : "通常立会時間のみ 09:30-16:00 ET"} className={`px-1.5 py-0.5 rounded cursor-pointer transition ${sessionMode === m ? "bg-[var(--tv-accent)] text-white" : "text-[var(--tv-text-muted)] hover:text-[var(--tv-text)]"}`}>{m.toUpperCase()}</button>
              ))}
            </div>
          )}
          <button onClick={() => setChartSettingsModalOpen(true)} className="p-1.5 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] cursor-pointer" title="チャート詳細設定（対数・パーセント・反転軸・カウントダウン・配色）" aria-label="チャート設定"><Settings className="w-3.5 h-3.5" /></button>
          <button onClick={() => void toggleFullscreen()} className="p-1.5 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] cursor-pointer" title={isFullscreen ? "全画面を終了" : "全画面表示"} aria-label="全画面表示">{isFullscreen ? <Minimize className="w-3.5 h-3.5" /> : <Maximize className="w-3.5 h-3.5" />}</button>
          <div className="relative">
            <button onClick={() => setOpenMenu(openMenu === "camera" ? null : "camera")} className="p-1.5 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] cursor-pointer" title="高画質スナップショット" aria-label="チャートスクリーンショット"><Camera className="w-3.5 h-3.5" /></button>
            {openMenu === "camera" && (
              <div className="absolute right-0 top-9 w-44 rounded-lg border border-[var(--tv-border)] bg-[var(--tv-panel)] shadow-2xl py-1 z-50 text-xs">
                <button onClick={() => { requestChartScreenshot("download"); setOpenMenu(null); }} className="w-full text-left px-3 py-1.5 hover:bg-[var(--tv-panel-hover)] cursor-pointer">PNG画像をダウンロード</button>
                <button onClick={() => { requestChartScreenshot("copy"); setOpenMenu(null); }} className="w-full text-left px-3 py-1.5 hover:bg-[var(--tv-panel-hover)] cursor-pointer">クリップボードにコピー</button>
              </div>
            )}
          </div>
          <button onClick={() => setHeatmapFullscreen(!heatmapFullscreen)} className={`p-1.5 rounded cursor-pointer transition ${heatmapFullscreen ? "bg-[var(--tv-accent)] text-white" : "hover:bg-[var(--tv-panel-hover)] text-[#26a69a]"}`} title="全画面マーケットヒートマップ" aria-label="マーケットヒートマップ"><MapIcon className="w-3.5 h-3.5" /></button>
          <button onClick={() => setQuantFullscreen(!quantFullscreen)} className={`flex items-center gap-1 px-2 py-1 rounded border cursor-pointer transition whitespace-nowrap ${quantFullscreen ? "bg-[var(--tv-accent)] text-white border-[var(--tv-accent)] font-medium" : "border-[#26a69a]/50 text-[#26a69a] hover:bg-[#26a69a]/12"}`} title="OKX 自動売買クオンツコンソールを開く"><Bot className="w-3.5 h-3.5" /><span>クオンツ</span>{quantRunningCount > 0 && <span className="px-1 rounded-full bg-[#26a69a] text-white text-[10px] font-mono">{quantRunningCount}</span>}</button>
          <button onClick={() => setBottomDrawer(!isPaperOpen, "paper")} className={`flex items-center gap-1 px-2 py-1 rounded border cursor-pointer transition whitespace-nowrap ${isPaperOpen ? "bg-[var(--tv-accent)] text-white border-[var(--tv-accent)] font-medium" : "border-[var(--tv-border)] text-[var(--tv-text)] hover:border-[var(--tv-accent)]"}`} title="リアルタイム・ペーパートレードパネルを開く"><TrendingUp className="w-3.5 h-3.5" /><span>トレード</span></button>
          <button onClick={() => void loadPaneData(pane.id, true)} className="p-1.5 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] cursor-pointer" title="現在のチャートの最新データを更新"><RefreshCw className={`w-3.5 h-3.5 ${barsLoading ? "animate-spin text-[var(--tv-accent)]" : ""}`} /></button>
          <button onClick={toggleTheme} className="p-1.5 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] cursor-pointer" title="ダーク/ライトテーマを切替">{theme === "dark" ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}</button>
        </div>
      </header>

      <header className="lg:hidden shrink-0 border-b border-[var(--tv-border)] bg-[var(--tv-panel)] safe-pt select-none">
        <div className="h-11 px-2 flex items-center justify-between gap-1.5">
          <button onClick={() => setSearchModalOpen(true)} className="flex items-center gap-1.5 min-w-0 px-2 py-1 rounded bg-[var(--tv-bg)]/80 border border-[var(--tv-border)] cursor-pointer">
            <Search className="w-3.5 h-3.5 text-[var(--tv-accent)] shrink-0" /><span className="font-bold text-sm text-[var(--tv-text)] truncate">{symbol}</span>
            {displayPrice !== null && <span className="font-mono text-xs text-[var(--tv-text)] shrink-0">{formatPrice(displayPrice)}</span>}
            {pct !== null && <span className={`font-mono text-[11px] shrink-0 ${isUp ? upCls : downCls}`}>{isUp ? "+" : ""}{pct.toFixed(2)}%</span>}
          </button>
          <div className="flex items-center gap-0.5 shrink-0">
            <button onClick={() => setQuantFullscreen(true)} aria-label="クオンツコンソール" title="OKX クオンツコンソール" className="touch-target relative w-8 h-9 flex items-center justify-center rounded hover:bg-[var(--tv-panel-hover)] text-[#26a69a] cursor-pointer">
              <Bot className="w-4 h-4" />
              {quantRunningCount > 0 && <span className="absolute top-1 right-1 min-w-3.5 h-3.5 px-1 rounded-full bg-[#26a69a] text-white text-[9px] font-bold flex items-center justify-center">{quantRunningCount}</span>}
            </button>
            <button onClick={() => { useAppStore.getState().setRightPanelTab("heatmap"); useAppStore.getState().setMobileSheet("market"); }} aria-label="ヒートマップ" title="マーケットヒートマップ" className="touch-target w-8 h-9 flex items-center justify-center rounded hover:bg-[var(--tv-panel-hover)] text-[#26a69a] cursor-pointer"><MapIcon className="w-4 h-4" /></button>
            <button onClick={() => setIndicatorModalOpen(true)} aria-label="インジケーター" title="テクニカル指標" className="touch-target w-9 h-9 flex items-center justify-center rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text)] cursor-pointer"><Activity className="w-4 h-4 text-[var(--tv-accent)]" /></button>
            <button onClick={() => setPineImportModalOpen(true)} aria-label="Pine スクリプトを読み込む" title=".pine を読み込む" className="touch-target w-9 h-9 flex items-center justify-center rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text)] cursor-pointer"><FileCode2 className="w-4 h-4 text-[#26a69a]" /></button>
            <button onClick={() => openAlertCreator()} aria-label="アラートセンター" title="アラートセンター" className="touch-target relative w-9 h-9 flex items-center justify-center rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text)] cursor-pointer">
              <Bell className="w-4 h-4 text-[#f59e0b]" />
              {activeAlertsCount > 0 && <span className="absolute top-1 right-1 min-w-3.5 h-3.5 px-1 rounded-full bg-[#f59e0b] text-black text-[9px] font-bold flex items-center justify-center">{activeAlertsCount}</span>}
            </button>
            <button onClick={() => void loadPaneData(pane.id, true)} aria-label="市況データを更新" title="データを更新" className="touch-target w-9 h-9 flex items-center justify-center rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] cursor-pointer"><RefreshCw className={`w-4 h-4 ${barsLoading ? "animate-spin text-[var(--tv-accent)]" : ""}`} /></button>
            <button onClick={() => setMobileSettingsOpen(true)} aria-label="詳細設定" title="詳細設定" className="touch-target w-9 h-9 flex items-center justify-center rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text)] cursor-pointer"><SlidersHorizontal className="w-4 h-4" /></button>
          </div>
        </div>
        <div className="h-9 px-2 border-t border-[var(--tv-border)]/70 flex items-center gap-1 overflow-x-auto no-scrollbar text-xs">
          {visibleIntervals.map((it) => (
            <button key={it.value} onClick={() => setInterval(it.value)} title={it.label} className={`px-2 py-1 rounded shrink-0 cursor-pointer transition ${interval === it.value ? "bg-[var(--tv-accent)] text-white font-medium" : "text-[var(--tv-text-muted)] active:bg-[var(--tv-panel-hover)]"}`}>{it.shortLabel}</button>
          ))}
          <div className="h-4 w-px bg-[var(--tv-border)] mx-0.5 shrink-0" />
          <button onClick={toggleReplay} className={`flex items-center gap-1 px-2.5 py-1 rounded shrink-0 cursor-pointer transition ${replay.active || replay.selectingCutPoint ? "bg-[var(--tv-accent)] text-white font-medium" : "text-[var(--tv-text-muted)] border border-[var(--tv-border)]"}`}><Rewind className="w-3 h-3" /><span>リプレイ</span></button>
        </div>
      </header>

      {mobileSettingsOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex flex-col justify-end bg-black/60 backdrop-blur-[1px]" onClick={() => setMobileSettingsOpen(false)}>
          <div className="w-full max-h-[85dvh] rounded-t-2xl border-t border-[var(--tv-border)] bg-[var(--tv-panel)] shadow-2xl flex flex-col overflow-hidden safe-pb" onClick={(e) => e.stopPropagation()}>
            <div className="px-4 py-3 border-b border-[var(--tv-border)] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-[var(--tv-text)]">チャート・ターミナル設定</span>
                {layoutToast && <span className="px-2 py-0.5 rounded bg-[#26a69a]/20 text-[#26a69a] text-[11px]">{layoutToast}</span>}
              </div>
              <button onClick={() => setMobileSettingsOpen(false)} aria-label="設定を閉じる" className="p-1.5 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-1.5">
                <button onClick={() => { setMobileSettingsOpen(false); setCompareModalOpen(true); }} className="flex items-center justify-center gap-1.5 py-2 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)] text-[var(--tv-text)] cursor-pointer"><CirclePlus className="w-3.5 h-3.5 text-[var(--tv-accent)]" /><span>銘柄の比較・重ね表示</span></button>
                <button onClick={() => { setMobileSettingsOpen(false); setChartSettingsModalOpen(true); }} className="flex items-center justify-center gap-1.5 py-2 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)] text-[var(--tv-text)] cursor-pointer"><Settings className="w-3.5 h-3.5 text-[var(--tv-accent)]" /><span>対数軸・カウントダウン</span></button>
                <button onClick={() => { requestChartScreenshot("download"); setMobileSettingsOpen(false); }} className="flex items-center justify-center gap-1.5 py-2 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)] text-[var(--tv-text)] cursor-pointer"><Camera className="w-3.5 h-3.5 text-[#26a69a]" /><span>PNG画像を書き出し</span></button>
                <button onClick={() => { setMobileSettingsOpen(false); setBottomDrawer(true, "paper"); }} className="flex items-center justify-center gap-1.5 py-2 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)] text-[var(--tv-text)] cursor-pointer"><TrendingUp className="w-3.5 h-3.5 text-[#f59e0b]" /><span>ペーパートレード</span></button>
              </div>
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-[var(--tv-text-muted)]">チャート種類</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {CHART_STYLES.map((st) => <button key={st.value} onClick={() => setChartStyle(st.value)} className={`py-2 px-2 rounded border text-center cursor-pointer transition ${chartStyle === st.value ? "bg-[var(--tv-accent)] text-white border-[var(--tv-accent)] font-medium" : "border-[var(--tv-border)] bg-[var(--tv-bg)] text-[var(--tv-text)]"}`}>{st.label}</button>)}
                </div>
              </div>
              <div className="space-y-2">
                <div className="text-[11px] font-semibold text-[var(--tv-text-muted)]">表示オーバーレイ・セッション設定</div>
                {marketType === "us_equity" && (
                  <div className="grid grid-cols-2 gap-1.5">
                    <button onClick={() => setSessionMode("eth")} className={`py-2 rounded border cursor-pointer ${sessionMode === "eth" ? "bg-[var(--tv-accent)] text-white border-[var(--tv-accent)]" : "border-[var(--tv-border)] bg-[var(--tv-bg)] text-[var(--tv-text)]"}`}>ETH 23×5 時間外含む</button>
                    <button onClick={() => setSessionMode("rth")} className={`py-2 rounded border cursor-pointer ${sessionMode === "rth" ? "bg-[var(--tv-accent)] text-white border-[var(--tv-accent)]" : "border-[var(--tv-border)] bg-[var(--tv-bg)] text-[var(--tv-text)]"}`}>RTH 通常立会のみ</button>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-1.5">
                  {marketType === "us_equity" && <button onClick={toggleSessionHighlight} className={`py-2 px-2 rounded border cursor-pointer ${showSessionHighlight ? "border-[var(--tv-accent)] text-[var(--tv-accent)] bg-[#2962ff1a]" : "border-[var(--tv-border)] bg-[var(--tv-bg)] text-[var(--tv-text-muted)]"}`}>{showSessionHighlight ? "✓ セッション背景ON" : "セッション背景色"}</button>}
                  <button onClick={toggleEventMarkers} className={`py-2 px-2 rounded border cursor-pointer ${showEventMarkers ? "border-[var(--tv-accent)] text-[var(--tv-accent)] bg-[#2962ff1a]" : "border-[var(--tv-border)] bg-[var(--tv-bg)] text-[var(--tv-text-muted)]"}`}>{showEventMarkers ? "✓ 決算・配当バッジON" : "E/D/S イベントバッジ"}</button>
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-[var(--tv-text-muted)]">外観・タイムゾーン</div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button onClick={toggleTheme} className="flex items-center justify-center gap-1.5 py-2 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)] text-[var(--tv-text)] cursor-pointer">{theme === "dark" ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}<span>{theme === "dark" ? "ライトテーマに切替" : "ダークテーマに切替"}</span></button>
                  <button onClick={toggleColorScheme} className="flex items-center justify-center gap-1.5 py-2 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)] text-[var(--tv-text)] cursor-pointer"><ArrowUpDown className="w-3.5 h-3.5" /><span>{colorScheme === "intl" ? "緑上げ/赤下げ (国際標準)" : "赤上げ/緑下げ (日本/アジア式)"}</span></button>
                </div>
                <select value={timezone} onChange={(e) => setTimezone(e.target.value as TimezoneMode)} className="w-full px-3 py-2 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] text-base sm:text-xs text-[var(--tv-text)] outline-none">
                  <option value="Asia/Tokyo">日本時間 (JST / UTC+9)</option>
                  <option value="America/New_York">米国東部時間 (ET)</option>
                  <option value="Asia/Shanghai">中国標準時 (UTC+8)</option>
                  <option value="local">ローカル時刻</option>
                </select>
              </div>
              {renderSplitSync(true)}
              {renderLayoutMgr(true)}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
