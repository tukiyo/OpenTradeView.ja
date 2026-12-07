import {
  ArrowDown, ArrowUp, ArrowUpDown, ArrowUpToLine, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Edit2, Eye,
  EyeOff, FolderPlus, GripVertical, Info, Lock, Maximize2, PanelRightClose, Plus, Trash2,
  Unlock, X,
} from "lucide-react";
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { useActivePane, useAppStore } from "../store/useAppStore";
import type { WatchlistFlagColor } from "../types/market";
import { DRAWING_TOOL_LABELS } from "../utils/drawingMath";
import { formatPrice, formatVolume } from "../utils/time";
import { formatTvChange, formatTvPercent, formatTvPrice, formatWatchlistTicker } from "../utils/watchlistDisplay";
import { type WatchlistSortKey, getVisibleWatchlist, moveSymbolByStep, moveSymbolRelative } from "../utils/watchlistOrder";
import { DataWindowPanel } from "./DataWindowPanel";
import { EarningsCalendarPanel } from "./EarningsCalendarPanel";
import { FundamentalsPanel } from "./FundamentalsPanel";
import { MarketNewsPanel } from "./MarketNewsPanel";
import { MarketScreenerPanel } from "./MarketScreenerPanel";
import { RightAlertsDrawer } from "./RightAlertsDrawer";
import { RIGHT_RAIL_ITEMS, RightIconRail } from "./RightIconRail";
import { SymbolIcon } from "./SymbolIcon";
import { SymbolNotesPanel } from "./SymbolNotesPanel";

const MarketHeatmapView = lazy(() => import("./MarketHeatmapView").then((m) => ({ default: m.MarketHeatmapView })));

const SORT_OPTIONS: Array<{ key: WatchlistSortKey; label: string; shortLabel: string }> = [
  { key: "manual", label: "手動順（デフォルト）", shortLabel: "並び替え" },
  { key: "change_percent_desc", label: "騰落率 高い順 (%)", shortLabel: "騰落率↓" },
  { key: "change_percent_asc", label: "騰落率 低い順 (%)", shortLabel: "騰落率↑" },
  { key: "change_desc", label: "前日比 高い順", shortLabel: "前日比↓" },
  { key: "change_asc", label: "前日比 低い順", shortLabel: "前日比↑" },
];
const FLAG_ORDER: Array<WatchlistFlagColor | null> = [null, "red", "orange", "green", "blue"];
const FLAG_META: Record<WatchlistFlagColor, { label: string; color: string }> = {
  red: { label: "赤", color: "#f23645" }, orange: { label: "橙", color: "#ff9800" },
  green: { label: "緑", color: "#22ab94" }, blue: { label: "青", color: "#2962ff" },
};

function FlagRibbon({ color, active }: { color?: string; active: boolean }) {
  return (
    <svg viewBox="0 0 10 12" className="w-[9px] h-[11px] shrink-0" aria-hidden="true">
      <path
        d="M0 0 H10 L7.2 6 L10 12 H0 Z"
        fill={active && color ? color : "currentColor"}
        opacity={active ? 0.95 : 0.35}
      />
    </svg>
  );
}

const isJpyAsset = (sym?: string | null, currency?: string | null) =>
  Boolean(sym && !sym.endsWith("=X") && (sym.endsWith(".T") || sym === "^N225" || sym === "^TOPX" || currency === "JPY"));

const formatWatchlistPrice = (price: number | null | undefined, sym?: string | null, currency?: string | null) => {
  if (price === null || price === undefined || Number.isNaN(price)) return "--";
  if (isJpyAsset(sym, currency)) {
    const num = Math.abs(price) >= 100
      ? price.toLocaleString("ja-JP", { maximumFractionDigits: 1 })
      : price.toLocaleString("ja-JP", { minimumFractionDigits: 1, maximumFractionDigits: 2 });
    return sym?.startsWith("^") ? num : `¥${num}`;
  }
  return formatPrice(price);
};

const formatMarketCap = (v: number | null | undefined, currency?: string | null, sym?: string | null) => {
  if (!v) return "--";
  if (isJpyAsset(sym, currency)) {
    return v >= 1e12 ? `¥${(v / 1e12).toFixed(2)}兆` : v >= 1e8 ? `¥${(v / 1e8).toFixed(1)}億` : v >= 1e4 ? `¥${(v / 1e4).toFixed(0)}万` : `¥${v.toFixed(0)}`;
  }
  const prefix = currency === "USD" ? "$" : "";
  return v >= 1e12 ? `${prefix}${(v / 1e12).toFixed(2)}T` : v >= 1e9 ? `${prefix}${(v / 1e9).toFixed(2)}B` : v >= 1e6 ? `${prefix}${(v / 1e6).toFixed(2)}M` : `${prefix}${v.toFixed(0)}`;
};
const formatFundingRate = (r: number | null | undefined) => r == null || !Number.isFinite(r) ? "--" : `${r >= 0 ? "+" : ""}${(r * 100).toFixed(4)}%`;
const formatFundingCountdown = (nextTs: number | null | undefined) => {
  if (!nextTs) return "--";
  const diff = Math.max(0, nextTs - Math.floor(Date.now() / 1000));
  if (diff < 60) return "<1m";
  const h = Math.floor(diff / 3600), m = Math.floor((diff % 3600) / 60);
  return `${h}h ${String(m).padStart(2, "0")}m`;
};

export function RightWatchlistPanel({ embedded = false, onSelectSymbol }: { embedded?: boolean; onSelectSymbol?: () => void } = {}) {
  const pane = useActivePane();
  const {
    watchlist, watchlistGroups, activeWatchlistGroupId, activeFlagFilter, watchlistSortKey, quotes, quoteDirections, summary,
    colorScheme, rightPanelTab, rightDrawerOpen, rightDrawerWidth, selectedDrawingId,
    setRightDrawerOpen, setRightDrawerWidth, setHeatmapFullscreen, setSymbol, setSearchModalOpen,
    removeFromWatchlist, reorderWatchlist, createWatchlistGroup, renameWatchlistGroup, deleteWatchlistGroup,
    patchWatchlistItem, setActiveWatchlistGroupId, setActiveFlagFilter, setWatchlistSortKey, setSelectedDrawingId,
    updateDrawing, deleteDrawing, clearPaneDrawings, toggleIndicator, removeIndicator, prefetchGroupQuotes,
  } = useAppStore(
    useShallow((s) => ({
      watchlist: s.watchlist, watchlistGroups: s.watchlistGroups, activeWatchlistGroupId: s.activeWatchlistGroupId,
      activeFlagFilter: s.activeFlagFilter, watchlistSortKey: s.watchlistSortKey, quotes: s.quotes, quoteDirections: s.quoteDirections, summary: s.summary,
      colorScheme: s.colorScheme, rightPanelTab: s.rightPanelTab, rightDrawerOpen: s.rightDrawerOpen,
      rightDrawerWidth: s.rightDrawerWidth, selectedDrawingId: s.selectedDrawingId,
      setRightDrawerOpen: s.setRightDrawerOpen, setRightDrawerWidth: s.setRightDrawerWidth,
      setHeatmapFullscreen: s.setHeatmapFullscreen, setSymbol: s.setSymbol, setSearchModalOpen: s.setSearchModalOpen,
      removeFromWatchlist: s.removeFromWatchlist, reorderWatchlist: s.reorderWatchlist,
      createWatchlistGroup: s.createWatchlistGroup, renameWatchlistGroup: s.renameWatchlistGroup,
      deleteWatchlistGroup: s.deleteWatchlistGroup, patchWatchlistItem: s.patchWatchlistItem,
      setActiveWatchlistGroupId: s.setActiveWatchlistGroupId, setActiveFlagFilter: s.setActiveFlagFilter,
      setWatchlistSortKey: s.setWatchlistSortKey,
      setSelectedDrawingId: s.setSelectedDrawingId, updateDrawing: s.updateDrawing, deleteDrawing: s.deleteDrawing,
      clearPaneDrawings: s.clearPaneDrawings, toggleIndicator: s.toggleIndicator, removeIndicator: s.removeIndicator,
      prefetchGroupQuotes: s.prefetchGroupQuotes,
    }))
  );

  const { symbol, drawings, indicators } = pane;
  const upColor = colorScheme === "intl" ? "text-[#26a69a]" : "text-[#ef5350]";
  const downColor = colorScheme === "intl" ? "text-[#ef5350]" : "text-[#26a69a]";

  const [creatingGroup, setCreatingGroup] = useState(false);
  const [groupDraftName, setGroupDraftName] = useState("");
  const [renamingGroupId, setRenamingGroupId] = useState<string | null>(null);
  const [sortMode, setSortMode] = useState(false);
  const sortKey = watchlistSortKey;
  const setSortKey = setWatchlistSortKey;
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const [summaryCollapsed, setSummaryCollapsed] = useState(false);
  const [draggingSymbol, setDraggingSymbol] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ symbol: string; position: "before" | "after" } | null>(null);
  const [groupScrollState, setGroupScrollState] = useState({ left: false, right: false });
  const sortMenuRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const groupTabsRef = useRef<HTMLDivElement | null>(null);
  const groupDragRef = useRef({ active: false, startX: 0, startScrollLeft: 0, dragged: false });
  const suppressGroupClickRef = useRef(false);
  const rowRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const updateGroupScrollState = useCallback(() => {
    const el = groupTabsRef.current;
    if (!el) return;
    const left = el.scrollLeft > 2, right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setGroupScrollState((p) => (p.left === left && p.right === right ? p : { left, right }));
  }, []);

  const groupCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const item of watchlist) m.set(item.group_id || "default", (m.get(item.group_id || "default") ?? 0) + 1);
    return m;
  }, [watchlist]);

  const filteredWatchlist = useMemo(() => watchlist.filter((it) =>
    (activeWatchlistGroupId === "all" || (it.group_id || "default") === activeWatchlistGroupId) &&
    (activeFlagFilter === "all" || it.flag_color === activeFlagFilter)
  ), [watchlist, activeWatchlistGroupId, activeFlagFilter]);

  useEffect(() => {
    if (filteredWatchlist.length > 0) void prefetchGroupQuotes(filteredWatchlist.map((w) => w.symbol));
  }, [activeWatchlistGroupId, filteredWatchlist, prefetchGroupQuotes]);

  useEffect(() => {
    const el = groupTabsRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth > el.clientWidth + 1 && Math.abs(e.deltaY) >= Math.abs(e.deltaX) && e.deltaY !== 0) {
        e.preventDefault(); el.scrollLeft += e.deltaY; updateGroupScrollState();
      }
    };
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(updateGroupScrollState) : null;
    ro?.observe(el);
    const onMove = (e: PointerEvent) => {
      const d = groupDragRef.current;
      if (!d.active) return;
      const dx = e.clientX - d.startX;
      if (!d.dragged && Math.abs(dx) > 4) { d.dragged = true; suppressGroupClickRef.current = true; }
      if (d.dragged) { el.scrollLeft = d.startScrollLeft - dx; updateGroupScrollState(); }
    };
    const onUp = () => {
      const d = groupDragRef.current;
      if (!d.active) return;
      const had = d.dragged;
      d.active = false; d.dragged = false;
      if (had) window.setTimeout(() => { suppressGroupClickRef.current = false; }, 0);
    };
    updateGroupScrollState();
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("scroll", updateGroupScrollState, { passive: true });
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      ro?.disconnect();
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("scroll", updateGroupScrollState);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [updateGroupScrollState, watchlistGroups.length, watchlist.length, rightDrawerOpen, rightDrawerWidth, rightPanelTab]);

  useEffect(() => {
    if (!sortMenuOpen) return;
    const onDown = (e: PointerEvent) => { if (sortMenuRef.current && !sortMenuRef.current.contains(e.target as Node)) setSortMenuOpen(false); };
    window.addEventListener("pointerdown", onDown);
    return () => window.removeEventListener("pointerdown", onDown);
  }, [sortMenuOpen]);

  const visibleItems = useMemo(
    () => getVisibleWatchlist(watchlist, activeWatchlistGroupId, activeFlagFilter, quotes, sortKey),
    [watchlist, activeWatchlistGroupId, activeFlagFilter, quotes, sortKey]
  );

  useEffect(() => {
    const rowEl = rowRefs.current.get(symbol);
    if (rowEl && typeof rowEl.scrollIntoView === "function") {
      rowEl.scrollIntoView({ block: "nearest" });
    }
  }, [symbol]);

  const handleStartResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (embedded) return;
    e.preventDefault(); draggingRef.current = true;
    const sx = e.clientX, sw = rightDrawerWidth;
    const onMove = (ev: PointerEvent) => { if (draggingRef.current) setRightDrawerWidth(sw + (sx - ev.clientX)); };
    const onUp = () => { draggingRef.current = false; window.removeEventListener("pointermove", onMove); window.removeEventListener("pointerup", onUp); };
    window.addEventListener("pointermove", onMove); window.addEventListener("pointerup", onUp);
  };

  const activeRailMeta = RIGHT_RAIL_ITEMS.find((i) => i.id === rightPanelTab);

  const renderDrawerBody = () => {
    if (rightPanelTab === "data_window") return <DataWindowPanel />;
    if (rightPanelTab === "alerts") return <RightAlertsDrawer onSelectSymbol={onSelectSymbol} />;
    if (rightPanelTab === "news") return <MarketNewsPanel onSelectSymbol={onSelectSymbol} />;
    if (rightPanelTab === "calendar") return <EarningsCalendarPanel onSelectSymbol={onSelectSymbol} />;
    if (rightPanelTab === "screener") return <MarketScreenerPanel onSelectSymbol={onSelectSymbol} />;
    if (rightPanelTab === "notes") return <SymbolNotesPanel onSelectSymbol={onSelectSymbol} />;
    if (rightPanelTab === "heatmap") return <Suspense fallback={null}><MarketHeatmapView mode={embedded ? "mobile" : "drawer"} onSelectSymbol={onSelectSymbol} /></Suspense>;
    if (rightPanelTab === "fundamentals") return <FundamentalsPanel />;
    if (rightPanelTab === "objects") {
      return (
        <div className="flex-1 overflow-y-auto p-2 space-y-3">
          <div>
            <div className="flex items-center justify-between px-1 pb-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--tv-text-muted)]">{symbol} 描画オブジェクト</span>
              {drawings.length > 0 && <button onClick={() => void clearPaneDrawings(pane.id)} className="text-[10px] text-[#ef5350] hover:underline cursor-pointer">すべて削除</button>}
            </div>
            {drawings.length === 0 ? (
              <div className="px-2 py-4 text-center text-[11px] text-[var(--tv-text-muted)] border border-dashed border-[var(--tv-border)] rounded">この銘柄には描画オブジェクトがありません</div>
            ) : (
              <div className="space-y-1">
                {drawings.map((d) => (
                  <div
                    key={d.id}
                    onClick={() => setSelectedDrawingId(d.id)}
                    className={`px-2 py-1.5 rounded flex items-center justify-between text-xs cursor-pointer transition ${d.id === selectedDrawingId ? "bg-[#2962ff24] border border-[var(--tv-accent)]/60" : "hover:bg-[var(--tv-panel-hover)]"}`}
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: d.style.color || "#2962ff" }} />
                      <div className="min-w-0">
                        <div className="truncate font-medium text-[var(--tv-text)]">{DRAWING_TOOL_LABELS[d.tool_type] ?? d.tool_type}</div>
                        <div className="truncate text-[10px] font-mono text-[var(--tv-text-muted)]">
                          {d.tool_type === "text_note" ? d.style.text || "テキスト注釈" : d.points.length > 0 ? formatPrice(d.points[0].price) : ""}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <button onClick={() => void updateDrawing(d.id, { locked: !d.locked })} className={`p-1 rounded hover:bg-[var(--tv-bg)] cursor-pointer ${d.locked ? "text-[#f59e0b]" : "text-[var(--tv-text-muted)]"}`} title={d.locked ? "ロック解除" : "ロック"}>
                        {d.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                      </button>
                      <button onClick={() => void updateDrawing(d.id, { visible: !d.visible })} className="p-1 rounded hover:bg-[var(--tv-bg)] text-[var(--tv-text-muted)] cursor-pointer" title={d.visible ? "非表示" : "表示"}>
                        {d.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                      </button>
                      <button onClick={() => void deleteDrawing(d.id)} className="p-1 rounded hover:bg-[var(--tv-bg)] text-[var(--tv-text-muted)] hover:text-[#ef5350] cursor-pointer" title="削除">
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div>
            <div className="px-1 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--tv-text-muted)]">テクニカル指標 ({indicators.length})</div>
            <div className="space-y-1">
              {indicators.map((ind) => (
                <div key={ind.id} className="px-2 py-1.5 rounded flex items-center justify-between text-xs hover:bg-[var(--tv-panel-hover)]">
                  <span className={`truncate ${ind.visible ? "text-[var(--tv-text)]" : "text-[var(--tv-text-muted)] line-through"}`}>{ind.name}</span>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button onClick={() => toggleIndicator(ind.id)} className="p-1 rounded hover:bg-[var(--tv-bg)] text-[var(--tv-text-muted)] cursor-pointer" title={ind.visible ? "非表示" : "表示"}>{ind.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}</button>
                    <button onClick={() => removeIndicator(ind.id)} className="p-1 rounded hover:bg-[var(--tv-bg)] text-[var(--tv-text-muted)] hover:text-[#ef5350] cursor-pointer" title="指標を削除"><Trash2 className="w-3 h-3" /></button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      );
    }

    const selectedCustomGroup = watchlistGroups.find((g) => g.id === activeWatchlistGroupId && g.id !== "default");
    const stepBtns: Array<{ dir: "top" | "up" | "down"; label: string; title: string; Icon: typeof ArrowUp }> = [
      { dir: "top", label: "先頭へ", title: "先頭へ移動", Icon: ArrowUpToLine },
      { dir: "up", label: "上へ", title: "1つ上へ移動", Icon: ArrowUp },
      { dir: "down", label: "下へ", title: "1つ下へ移動", Icon: ArrowDown },
    ];

    return (
      <div className="flex-1 flex flex-col min-h-0">
        <div className="px-2 py-1.5 border-b border-[var(--tv-border)]/70 space-y-1.5 shrink-0 text-[11px]">
          <div className="flex items-center gap-1">
            {(groupScrollState.left || groupScrollState.right) && (
              <button type="button" disabled={!groupScrollState.left} onClick={() => groupTabsRef.current?.scrollBy({ left: -160, behavior: "smooth" })} className="p-0.5 rounded border border-[var(--tv-border)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] disabled:opacity-30 disabled:cursor-default shrink-0 cursor-pointer" title="グループを左にスクロール" aria-label="ウォッチリストグループを左にスクロール">
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
            )}
            <div
              ref={groupTabsRef} data-testid="watchlist-group-tabs"
              onPointerDown={(e) => {
                if (e.pointerType !== "mouse" || e.button !== 0 || !groupTabsRef.current) return;
                groupDragRef.current = { active: true, startX: e.clientX, startScrollLeft: groupTabsRef.current.scrollLeft, dragged: false };
              }}
              onClickCapture={(e) => { if (suppressGroupClickRef.current) { e.preventDefault(); e.stopPropagation(); } }}
              className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto no-scrollbar select-none cursor-grab active:cursor-grabbing"
            >
              <button onClick={() => setActiveWatchlistGroupId("all")} className={`px-2 py-0.5 rounded shrink-0 cursor-pointer transition ${activeWatchlistGroupId === "all" ? "bg-[var(--tv-accent)] text-white font-medium" : "text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] bg-[var(--tv-bg)]/60"}`}>
                すべて ({watchlist.length})
              </button>
              {watchlistGroups.map((g) => (
                <button key={g.id} onClick={() => setActiveWatchlistGroupId(g.id)} className={`px-2 py-0.5 rounded shrink-0 cursor-pointer transition ${activeWatchlistGroupId === g.id ? "bg-[var(--tv-accent)] text-white font-medium" : "text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] bg-[var(--tv-bg)]/60"}`}>
                  {g.name} ({groupCounts.get(g.id) ?? 0})
                </button>
              ))}
            </div>
            {(groupScrollState.left || groupScrollState.right) && (
              <button type="button" disabled={!groupScrollState.right} onClick={() => groupTabsRef.current?.scrollBy({ left: 160, behavior: "smooth" })} className="p-0.5 rounded border border-[var(--tv-border)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] disabled:opacity-30 disabled:cursor-default shrink-0 cursor-pointer" title="グループを右にスクロール" aria-label="ウォッチリストグループを右にスクロール">
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
            <button onClick={() => { setRenamingGroupId(null); setCreatingGroup((v) => !v); setGroupDraftName(""); }} className="p-1 rounded border border-[var(--tv-border)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] shrink-0 cursor-pointer" title="新規グループを作成" aria-label="新規グループを作成">
              <FolderPlus className="w-3 h-3" />
            </button>
          </div>

          {selectedCustomGroup && !renamingGroupId && (
            <div className="flex items-center justify-between text-[10px] text-[var(--tv-text-muted)] px-0.5">
              <span>選択中グループ：{selectedCustomGroup.name}</span>
              <div className="flex items-center gap-1.5">
                <button onClick={() => { setCreatingGroup(false); setRenamingGroupId(selectedCustomGroup.id); setGroupDraftName(selectedCustomGroup.name); }} className="hover:text-[var(--tv-text)] flex items-center gap-0.5 cursor-pointer"><Edit2 className="w-2.5 h-2.5" /> 名前変更</button>
                <button onClick={() => void deleteWatchlistGroup(selectedCustomGroup.id)} className="hover:text-[#ef5350] flex items-center gap-0.5 cursor-pointer"><Trash2 className="w-2.5 h-2.5" /> グループ削除</button>
              </div>
            </div>
          )}

          {(creatingGroup || renamingGroupId) && (
            <div className="flex items-center gap-1">
              <input value={groupDraftName} onChange={(e) => setGroupDraftName(e.target.value)} placeholder={renamingGroupId ? "新しいグループ名..." : "新規グループ名（例：日本株・AI関連）..."} className="flex-1 px-2 py-1 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)] text-[var(--tv-text)] outline-none focus:border-[var(--tv-accent)]" />
              <button onClick={() => { const clean = groupDraftName.trim(); if (!clean) return; if (renamingGroupId) { void renameWatchlistGroup(renamingGroupId, clean); setRenamingGroupId(null); } else { void createWatchlistGroup(clean); setCreatingGroup(false); } setGroupDraftName(""); }} className="p-1 rounded bg-[var(--tv-accent)] text-white cursor-pointer" title="確定"><Check className="w-3.5 h-3.5" /></button>
              <button onClick={() => { setCreatingGroup(false); setRenamingGroupId(null); }} className="p-1 rounded border border-[var(--tv-border)] text-[var(--tv-text-muted)] cursor-pointer" title="キャンセル"><X className="w-3.5 h-3.5" /></button>
            </div>
          )}

          <div className="flex items-center justify-between gap-1 pt-0.5">
            <div className="flex items-center gap-1">
              <button onClick={() => setActiveFlagFilter("all")} className={`px-1.5 py-0.5 rounded text-[10px] cursor-pointer ${activeFlagFilter === "all" ? "bg-[var(--tv-panel-hover)] text-[var(--tv-text)] font-semibold" : "text-[var(--tv-text-muted)]"}`}>全色</button>
              {(["red", "orange", "green", "blue"] as const).map((fc) => (
                <button key={fc} onClick={() => setActiveFlagFilter(activeFlagFilter === fc ? "all" : fc)} title={`${FLAG_META[fc].label}フラグで絞り込み`} aria-label={`${FLAG_META[fc].label}フラグで絞り込み`} className={`w-4 h-4 rounded-full flex items-center justify-center cursor-pointer transition ${activeFlagFilter === fc ? "ring-2 ring-white scale-110" : "opacity-75 hover:opacity-100"}`}>
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: FLAG_META[fc].color }} />
                </button>
              ))}
            </div>
            <div className="relative shrink-0" ref={sortMenuRef}>
              <button
                type="button" data-testid="watchlist-sort-mode-btn"
                onClick={() => { if (sortMode) { setSortMode(false); setDraggingSymbol(null); setDropTarget(null); } else setSortMenuOpen((v) => !v); }}
                title={sortMode ? "手動並び替えを完了して通常表示に戻る" : "並び替え方法を選択（騰落率 / 前日比 / 手動順）"}
                className={`flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] cursor-pointer transition shrink-0 ${sortMode ? "bg-[var(--tv-accent)] border-[var(--tv-accent)] text-white font-semibold" : sortKey !== "manual" ? "bg-[#2962ff24] border-[var(--tv-accent)] text-[var(--tv-accent)] font-medium" : "border-[var(--tv-border)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] hover:bg-[var(--tv-panel-hover)]"}`}
              >
                <ArrowUpDown className="w-2.5 h-2.5" />
                <span>{sortMode ? "完了" : (SORT_OPTIONS.find((o) => o.key === sortKey)?.shortLabel ?? "並び替え")}</span>
              </button>
              {sortMenuOpen && !sortMode && (
                <div data-testid="watchlist-sort-menu" className="absolute right-0 top-full mt-1 w-44 rounded-md border border-[var(--tv-border)] bg-[var(--tv-panel)] shadow-xl py-1 z-40">
                  {SORT_OPTIONS.map((opt) => (
                    <button key={opt.key} type="button" data-testid={`watchlist-sort-opt-${opt.key}`} onClick={() => { setSortKey(opt.key); setSortMenuOpen(false); }} className={`w-full px-2.5 py-1.5 text-left text-[11px] flex items-center justify-between gap-2 cursor-pointer transition ${sortKey === opt.key ? "bg-[#2962ff24] text-[var(--tv-accent)] font-medium" : "text-[var(--tv-text)] hover:bg-[var(--tv-panel-hover)]"}`}>
                      <span className="truncate">{opt.label}</span>{sortKey === opt.key && <Check className="w-3 h-3 shrink-0" />}
                    </button>
                  ))}
                  <div className="my-1 border-t border-[var(--tv-border)]/70" />
                  <button type="button" data-testid="watchlist-sort-opt-reorder" onClick={() => { setSortKey("manual"); setSortMenuOpen(false); setSortMode(true); setDraggingSymbol(null); setDropTarget(null); }} className="w-full px-2.5 py-1.5 text-left text-[11px] text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] hover:bg-[var(--tv-panel-hover)] cursor-pointer">
                    手動で並び替え（先頭/上/下）
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* TradingView 風カラムヘッダー */}
        <div className="h-7 px-2 flex items-center border-b border-[var(--tv-border)] text-[11px] text-[var(--tv-text-muted)] select-none shrink-0 bg-[var(--tv-panel)]">
          <div className="flex-1 min-w-0 flex items-center gap-1.5 pl-0.5">
            <span className="text-[var(--tv-text-muted)]/60"><FlagRibbon active={false} /></span>
            <span className="truncate">シンボル</span>
          </div>
          <div className="w-[70px] text-right shrink-0">現在値</div>
          <button
            type="button"
            onClick={() => setSortKey(sortKey === "change_desc" ? "change_asc" : sortKey === "change_asc" ? "manual" : "change_desc")}
            title="変動額で並び替え"
            className={`w-[54px] text-right shrink-0 cursor-pointer hover:text-[var(--tv-text)] transition ${sortKey === "change_desc" || sortKey === "change_asc" ? "text-[var(--tv-accent)] font-medium" : ""}`}
          >
            変動{sortKey === "change_desc" ? "↓" : sortKey === "change_asc" ? "↑" : ""}
          </button>
          <button
            type="button"
            onClick={() => setSortKey(sortKey === "change_percent_desc" ? "change_percent_asc" : sortKey === "change_percent_asc" ? "manual" : "change_percent_desc")}
            title="変動率で並び替え"
            className={`w-[52px] text-right shrink-0 cursor-pointer hover:text-[var(--tv-text)] transition ${sortKey === "change_percent_desc" || sortKey === "change_percent_asc" ? "text-[var(--tv-accent)] font-medium" : ""}`}
          >
            変動率{sortKey === "change_percent_desc" ? "↓" : sortKey === "change_percent_asc" ? "↑" : ""}
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-1 py-0.5">
          {visibleItems.length === 0 ? (
            <div className="p-5 text-center text-[11px] text-[var(--tv-text-muted)]">このグループまたはフラグ条件に該当する銘柄はありません</div>
          ) : (() => {
            const sectionSymbols = visibleItems.map((it) => it.symbol);
            const isManual = sortKey === "manual";
            return visibleItems.map((item, itemIdx) => {
              const q = quotes[item.symbol], dir = quoteDirections[item.symbol];
              const flash = dir && Date.now() - dir.ts < 1200 ? ((dir.dir === "up") === (colorScheme === "intl") ? "animate-flash-up" : "animate-flash-down") : "";
              const pct = q?.change_percent ?? null;
              const chg = q?.change ?? null;
              const isUp = (pct ?? chg ?? 0) >= 0;
              const hasMetric = pct !== null || chg !== null;
              const metricColor = !hasMetric ? "text-[var(--tv-text-muted)]" : isUp ? upColor : downColor;
              const flagInfo = item.flag_color ? FLAG_META[item.flag_color] : null;
              const isSelected = item.symbol === symbol;
              const ticker = formatWatchlistTicker(item.symbol);
              const dropCls = dropTarget?.symbol === item.symbol
                ? (dropTarget.position === "before" ? "border-t-[var(--tv-accent)]" : "border-b-[var(--tv-accent)]")
                : "";
              return (
                <div
                  key={item.symbol}
                  ref={(el) => {
                    if (el) rowRefs.current.set(item.symbol, el);
                    else rowRefs.current.delete(item.symbol);
                  }}
                  draggable={isManual}
                  data-testid={`watchlist-row-${item.symbol}`}
                  title={`${item.name} (${item.symbol})`}
                  onDragStart={(e) => { if (!isManual) return; setDraggingSymbol(item.symbol); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", item.symbol); }}
                  onDragOver={(e) => {
                    if (!isManual || !draggingSymbol || draggingSymbol === item.symbol || !sectionSymbols.includes(draggingSymbol)) return;
                    e.preventDefault(); e.dataTransfer.dropEffect = "move";
                    const rect = e.currentTarget.getBoundingClientRect();
                    const pos = e.clientY - rect.top < rect.height / 2 ? "before" : "after";
                    setDropTarget((p) => (p?.symbol === item.symbol && p.position === pos ? p : { symbol: item.symbol, position: pos }));
                  }}
                  onDragLeave={() => { if (isManual) setDropTarget((p) => (p?.symbol === item.symbol ? null : p)); }}
                  onDrop={(e) => {
                    if (!isManual) return; e.preventDefault();
                    const src = e.dataTransfer.getData("text/plain") || draggingSymbol;
                    if (src && src !== item.symbol && sectionSymbols.includes(src)) {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const pos = dropTarget?.symbol === item.symbol ? dropTarget.position : (e.clientY - rect.top < rect.height / 2 ? "before" : "after");
                      const next = moveSymbolRelative(watchlist, sectionSymbols, src, item.symbol, pos);
                      if (next !== watchlist) void reorderWatchlist(next);
                    }
                    setDraggingSymbol(null); setDropTarget(null);
                  }}
                  onDragEnd={() => { setDraggingSymbol(null); setDropTarget(null); }}
                  onClick={() => { if (sortMode) return; setSymbol(item.symbol); onSelectSymbol?.(); }}
                  className={`group relative h-[34px] px-1 flex items-center transition border-b border-[var(--tv-border)]/45 ${dropCls} ${draggingSymbol === item.symbol ? "opacity-40" : ""} ${sortMode ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"} ${isSelected ? "rounded-[5px] ring-1 ring-inset ring-[#787b86]/80 bg-[var(--tv-panel-hover)]/60 border-b-transparent" : "hover:bg-[var(--tv-panel-hover)]/60"}`}
                >
                  {/* 左端 TradingView フラグ・リボン */}
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); void patchWatchlistItem(item.symbol, { flag_color: FLAG_ORDER[(FLAG_ORDER.indexOf(item.flag_color ?? null) + 1) % FLAG_ORDER.length] }); }}
                    aria-label={`${item.symbol} のフラグ色を切替`}
                    title="クリックで赤/橙/緑/青フラグを切替"
                    className={`-ml-1 mr-1 h-full px-0.5 flex items-center justify-center shrink-0 cursor-pointer transition ${flagInfo ? "opacity-100" : "opacity-0 group-hover:opacity-65 hover:!opacity-100 text-[var(--tv-text-muted)]"}`}
                  >
                    <FlagRibbon color={flagInfo?.color} active={Boolean(flagInfo)} />
                  </button>

                  {sortMode && isManual && (
                    <span title="上下にドラッグして順序を変更" className="mr-1 shrink-0 text-[var(--tv-accent)]"><GripVertical className="w-3 h-3" /></span>
                  )}

                  {/* アイコン＋ティッカー */}
                  <div className="flex-1 min-w-0 flex items-center gap-1.5 pr-1">
                    <SymbolIcon symbol={item.symbol} />
                    <span className="text-[12px] font-medium text-[var(--tv-text)] truncate tracking-tight">{ticker}</span>
                  </div>

                  {/* 現在値 / 変動 / 変動率 */}
                  {sortMode ? (
                    <div className="flex items-center gap-0.5 shrink-0">
                      {stepBtns.map(({ dir: d, label, title, Icon }) => {
                        const disabled = d === "down" ? itemIdx >= visibleItems.length - 1 : itemIdx === 0;
                        return (
                          <button key={d} type="button" disabled={disabled} onClick={(e) => { e.stopPropagation(); const n = moveSymbolByStep(watchlist, sectionSymbols, item.symbol, d); if (n !== watchlist) void reorderWatchlist(n); }} aria-label={`${item.symbol} を${label}移動`} title={title} className="p-1 rounded hover:bg-[var(--tv-bg)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] disabled:opacity-25 disabled:cursor-not-allowed cursor-pointer">
                            <Icon className="w-3 h-3" />
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <>
                      <div key={`${item.symbol}-${q?.price ?? "na"}`} className={`w-[70px] text-right font-mono tabular-nums text-[12px] text-[var(--tv-text)] shrink-0 rounded px-0.5 ${flash}`}>
                        {formatTvPrice(q?.price, item.symbol, q?.currency)}
                      </div>
                      <div className={`w-[54px] text-right font-mono tabular-nums text-[11px] shrink-0 ${metricColor}`}>
                        {formatTvChange(chg, item.symbol, q?.currency)}
                      </div>
                      <div className={`w-[52px] text-right font-mono tabular-nums text-[11px] shrink-0 ${metricColor}`}>
                        {formatTvPercent(pct)}
                      </div>
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); void removeFromWatchlist(item.symbol); }}
                        aria-label={`${item.symbol} をウォッチリストから削除`}
                        title="ウォッチリストから削除"
                        className="opacity-0 group-hover:opacity-100 absolute right-1 top-1/2 -translate-y-1/2 p-1 rounded bg-[var(--tv-panel)]/95 border border-[var(--tv-border)] text-[var(--tv-text-muted)] hover:text-[#ef5350] cursor-pointer transition shadow-sm"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </>
                  )}
                </div>
              );
            });
          })()}
        </div>
      </div>
    );
  };

  if (embedded) {
    return (
      <div className="flex-1 min-h-0 w-full flex flex-col bg-[var(--tv-panel)] overflow-hidden">
        {rightPanelTab === "watchlist" && (
          <div className="px-3 py-1.5 border-b border-[var(--tv-border)] flex items-center justify-between text-xs shrink-0">
            <span className="text-[var(--tv-text-muted)]">ウォッチリスト・4色フラグ</span>
            <button onClick={() => setSearchModalOpen(true)} className="flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--tv-accent)] text-white cursor-pointer"><Plus className="w-3.5 h-3.5" /> 銘柄追加</button>
          </div>
        )}
        {renderDrawerBody()}
      </div>
    );
  }

  return (
    <div className="hidden lg:flex shrink-0 h-full overflow-visible">
      {rightDrawerOpen && (
        <aside style={{ width: rightDrawerWidth }} className="relative flex flex-col border-l border-[var(--tv-border)] bg-[var(--tv-panel)] overflow-hidden" data-testid="right-drawer-panel">
          <div onPointerDown={handleStartResize} title="左右にドラッグして右パネル幅を調整" className="absolute left-0 top-0 bottom-0 w-1 cursor-col-resize hover:bg-[var(--tv-accent)]/60 z-30" />
          <div className="h-9 px-2.5 flex items-center justify-between border-b border-[var(--tv-border)] shrink-0">
            <div className="flex items-center gap-1.5 min-w-0">
              {activeRailMeta && <activeRailMeta.icon className="w-3.5 h-3.5 text-[var(--tv-accent)] shrink-0" />}
              <span className="text-xs font-semibold text-[var(--tv-text)] truncate">{activeRailMeta?.label ?? "ウォッチリスト"}{rightPanelTab === "objects" ? ` (${drawings.length})` : ""}</span>
            </div>
            <div className="flex items-center gap-0.5 shrink-0">
              {rightPanelTab === "watchlist" && <button onClick={() => setSearchModalOpen(true)} className="p-1 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] cursor-pointer" title="ウォッチリストに銘柄を追加"><Plus className="w-3.5 h-3.5" /></button>}
              {rightPanelTab === "heatmap" && <button onClick={() => setHeatmapFullscreen(true)} className="p-1 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] cursor-pointer" title="ヒートマップを全画面表示"><Maximize2 className="w-3.5 h-3.5" /></button>}
              <button onClick={() => setRightDrawerOpen(false)} className="p-1 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] cursor-pointer" title="右サイドパネルを閉じる"><PanelRightClose className="w-3.5 h-3.5" /></button>
            </div>
          </div>
          {renderDrawerBody()}
          {(rightPanelTab === "watchlist" || rightPanelTab === "fundamentals" || rightPanelTab === "objects") && (
            <div className="border-t border-[var(--tv-border)] px-3 py-2 bg-[var(--tv-bg)]/40 shrink-0">
              <div className={`flex items-center justify-between ${summaryCollapsed ? "" : "mb-1.5"}`}>
                <button
                  type="button"
                  onClick={() => setSummaryCollapsed((v) => !v)}
                  className="flex items-center gap-1.5 text-xs font-semibold text-[var(--tv-text)] cursor-pointer hover:text-[var(--tv-accent)] transition min-w-0"
                  title={summaryCollapsed ? "銘柄詳細を展開" : "銘柄詳細を折りたたむ"}
                >
                  <Info className="w-3.5 h-3.5 text-[var(--tv-accent)] shrink-0" />
                  <span className="truncate">{formatWatchlistTicker(summary?.symbol ?? symbol)}</span>
                  <span className="text-[10px] font-normal text-[var(--tv-text-muted)]">{summary?.symbol ?? symbol}</span>
                </button>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[10px] text-[var(--tv-text-muted)]">
                    {summary?.market_type === "crypto" ? (summary.inst_type === "SWAP" || symbol.endsWith("-SWAP") ? "OKX 無期限先物" : "OKX 現物") : (summary?.exchange || "--")}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSummaryCollapsed((v) => !v)}
                    aria-label={summaryCollapsed ? "銘柄詳細を展開" : "銘柄詳細を折りたたむ"}
                    className="p-0.5 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] cursor-pointer"
                  >
                    {summaryCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
              {!summaryCollapsed && (
              <>
              <div className="text-[11px] text-[var(--tv-text-muted)] truncate mb-1.5">{summary?.name || "銘柄情報を読み込み中..."}</div>
              {summary?.market_type === "crypto" ? (
                summary.inst_type === "SWAP" || symbol.endsWith("-SWAP") ? (
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
                    <div className="flex justify-between"><span className="text-[var(--tv-text-muted)]">資金調達率</span><span className={`font-mono ${(summary.funding_rate ?? 0) >= 0 ? upColor : downColor}`}>{formatFundingRate(summary.funding_rate)}</span></div>
                    <div className="flex justify-between"><span className="text-[var(--tv-text-muted)]">次回決済</span><span className="font-mono text-[var(--tv-text)]">{formatFundingCountdown(summary.next_funding_time)}</span></div>
                    <div className="flex justify-between"><span className="text-[var(--tv-text-muted)]">マーク価格</span><span className="font-mono text-[var(--tv-text)]">{formatPrice(summary.mark_price)}</span></div>
                    <div className="flex justify-between"><span className="text-[var(--tv-text-muted)]">建玉 OI</span><span className="font-mono text-[var(--tv-text)]">{formatMarketCap(summary.open_interest_usd, "USD")}</span></div>
                    <div className="flex justify-between"><span className="text-[var(--tv-text-muted)]">24H高値</span><span className="font-mono text-[var(--tv-text)]">{formatPrice(summary.day_high)}</span></div>
                    <div className="flex justify-between"><span className="text-[var(--tv-text-muted)]">24H安値</span><span className="font-mono text-[var(--tv-text)]">{formatPrice(summary.day_low)}</span></div>
                    <div className="flex justify-between col-span-2"><span className="text-[var(--tv-text-muted)]">24H売買代金</span><span className="font-mono text-[var(--tv-text)]">{formatMarketCap(summary.volume_24h_usd, "USD")}</span></div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
                    <div className="flex justify-between"><span className="text-[var(--tv-text-muted)]">24H高値</span><span className="font-mono text-[var(--tv-text)]">{formatPrice(summary.day_high)}</span></div>
                    <div className="flex justify-between"><span className="text-[var(--tv-text-muted)]">24H安値</span><span className="font-mono text-[var(--tv-text)]">{formatPrice(summary.day_low)}</span></div>
                    <div className="flex justify-between"><span className="text-[var(--tv-text-muted)]">24H出来高</span><span className="font-mono text-[var(--tv-text)]">{formatVolume(summary.avg_volume)}</span></div>
                    <div className="flex justify-between"><span className="text-[var(--tv-text-muted)]">24H売買代金</span><span className="font-mono text-[var(--tv-text)]">{formatMarketCap(summary.volume_24h_usd, "USD")}</span></div>
                  </div>
                )
              ) : (
                <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
                  {[
                    ["時価総額", formatMarketCap(summary?.market_cap, summary?.currency, summary?.symbol ?? symbol)],
                    ["PER", summary?.pe_ratio ? summary.pe_ratio.toFixed(2) : "--"],
                    ["52週高値", formatWatchlistPrice(summary?.year_high, summary?.symbol ?? symbol, summary?.currency)],
                    ["52週安値", formatWatchlistPrice(summary?.year_low, summary?.symbol ?? symbol, summary?.currency)],
                  ].map(([k, v]) => (
                    <div key={k} className="flex justify-between"><span className="text-[var(--tv-text-muted)]">{k}</span><span className="font-mono text-[var(--tv-text)]">{v}</span></div>
                  ))}
                  <div className="flex justify-between col-span-2"><span className="text-[var(--tv-text-muted)]">平均出来高</span><span className="font-mono text-[var(--tv-text)]">{formatVolume(summary?.avg_volume)}</span></div>
                </div>
              )}
              </>
              )}
            </div>
          )}
        </aside>
      )}
      <RightIconRail />
    </div>
  );
}
