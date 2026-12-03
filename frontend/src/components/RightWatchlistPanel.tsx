import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ArrowUpToLine,
  Check,
  ChevronLeft,
  ChevronRight,
  Edit2,
  Eye,
  EyeOff,
  Flag,
  FolderPlus,
  GripVertical,
  Info,
  Lock,
  Maximize2,
  PanelRightClose,
  Plus,
  Trash2,
  Unlock,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useActivePane, useAppStore } from "../store/useAppStore";
import type { WatchlistFlagColor } from "../types/market";
import { DRAWING_TOOL_LABELS } from "../utils/drawingMath";
import { formatPrice, formatVolume } from "../utils/time";
import {
  type WatchlistSortKey,
  moveSymbolByStep,
  moveSymbolRelative,
  sortWatchlistByQuotes,
} from "../utils/watchlistOrder";

const SORT_OPTIONS: Array<{ key: WatchlistSortKey; label: string; shortLabel: string }> = [
  { key: "manual", label: "手动顺序（默认）", shortLabel: "排序" },
  { key: "change_percent_desc", label: "涨幅从高到低 (%)", shortLabel: "涨幅↓" },
  { key: "change_percent_asc", label: "跌幅从大到小 (%)", shortLabel: "涨幅↑" },
  { key: "change_desc", label: "上涨数值从高到低", shortLabel: "涨跌额↓" },
  { key: "change_asc", label: "上涨数值从低到高", shortLabel: "涨跌额↑" },
];

function formatChangeAmount(val: number): string {
  const sign = val >= 0 ? "+" : "-";
  const abs = Math.abs(val);
  return `${sign}${abs >= 1 ? abs.toFixed(2) : abs.toFixed(4)}`;
}
import { DataWindowPanel } from "./DataWindowPanel";
import { EarningsCalendarPanel } from "./EarningsCalendarPanel";
import { FundamentalsPanel } from "./FundamentalsPanel";
import { MarketHeatmapView } from "./MarketHeatmapView";
import { MarketNewsPanel } from "./MarketNewsPanel";
import { MarketScreenerPanel } from "./MarketScreenerPanel";
import { RightAlertsDrawer } from "./RightAlertsDrawer";
import { RIGHT_RAIL_ITEMS, RightIconRail } from "./RightIconRail";
import { SymbolNotesPanel } from "./SymbolNotesPanel";

const FLAG_ORDER: Array<WatchlistFlagColor | null> = [null, "red", "orange", "green", "blue"];

const FLAG_META: Record<WatchlistFlagColor, { label: string; color: string }> = {
  red: { label: "红", color: "#ef4444" },
  orange: { label: "橙", color: "#f97316" },
  green: { label: "绿", color: "#22c55e" },
  blue: { label: "蓝", color: "#3b82f6" },
};

export function RightWatchlistPanel({
  embedded = false,
  onSelectSymbol,
}: {
  embedded?: boolean;
  onSelectSymbol?: () => void;
} = {}) {
  const pane = useActivePane();
  const {
    watchlist,
    watchlistGroups,
    activeWatchlistGroupId,
    activeFlagFilter,
    quotes,
    quoteDirections,
    summary,
    colorScheme,
    rightPanelTab,
    rightDrawerOpen,
    rightDrawerWidth,
    selectedDrawingId,
    setRightDrawerOpen,
    setRightDrawerWidth,
    setHeatmapFullscreen,
    setSymbol,
    setSearchModalOpen,
    removeFromWatchlist,
    reorderWatchlist,
    createWatchlistGroup,
    renameWatchlistGroup,
    deleteWatchlistGroup,
    patchWatchlistItem,
    setActiveWatchlistGroupId,
    setActiveFlagFilter,
    setSelectedDrawingId,
    updateDrawing,
    deleteDrawing,
    clearPaneDrawings,
    toggleIndicator,
    removeIndicator,
    prefetchGroupQuotes,
  } = useAppStore();

  const { symbol, drawings, indicators } = pane;
  const upColor = colorScheme === "intl" ? "text-[#26a69a]" : "text-[#ef5350]";
  const downColor = colorScheme === "intl" ? "text-[#ef5350]" : "text-[#26a69a]";

  const [creatingGroup, setCreatingGroup] = useState(false);
  const [groupDraftName, setGroupDraftName] = useState("");
  const [renamingGroupId, setRenamingGroupId] = useState<string | null>(null);
  const [sortMode, setSortMode] = useState(false);
  const [sortKey, setSortKey] = useState<WatchlistSortKey>("manual");
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const sortMenuRef = useRef<HTMLDivElement | null>(null);
  const [draggingSymbol, setDraggingSymbol] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ symbol: string; position: "before" | "after" } | null>(null);
  const draggingRef = useRef(false);
  const groupTabsRef = useRef<HTMLDivElement | null>(null);
  const groupDragRef = useRef({ active: false, startX: 0, startScrollLeft: 0, dragged: false });
  const suppressGroupClickRef = useRef(false);
  const [groupScrollState, setGroupScrollState] = useState({ left: false, right: false });

  const updateGroupScrollState = useCallback(() => {
    const el = groupTabsRef.current;
    if (!el) return;
    const left = el.scrollLeft > 2;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setGroupScrollState((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  }, []);

  const groupCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of watchlist) {
      const gid = item.group_id || "default";
      map.set(gid, (map.get(gid) ?? 0) + 1);
    }
    return map;
  }, [watchlist]);

  const filteredWatchlist = useMemo(() => {
    return watchlist.filter((item) => {
      const grp = item.group_id || "default";
      if (activeWatchlistGroupId !== "all" && grp !== activeWatchlistGroupId) return false;
      if (activeFlagFilter !== "all" && item.flag_color !== activeFlagFilter) return false;
      return true;
    });
  }, [watchlist, activeWatchlistGroupId, activeFlagFilter]);

  useEffect(() => {
    if (filteredWatchlist.length > 0) {
      void prefetchGroupQuotes(filteredWatchlist.map((w) => w.symbol));
    }
  }, [activeWatchlistGroupId, filteredWatchlist, prefetchGroupQuotes]);

  useEffect(() => {
    const el = groupTabsRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth + 1) return;
      if (Math.abs(e.deltaY) >= Math.abs(e.deltaX) && e.deltaY !== 0) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
        updateGroupScrollState();
      }
    };

    const handleScroll = () => updateGroupScrollState();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => updateGroupScrollState()) : null;
    ro?.observe(el);

    const handleWindowPointerMove = (e: PointerEvent) => {
      const drag = groupDragRef.current;
      if (!drag.active) return;
      const dx = e.clientX - drag.startX;
      if (!drag.dragged && Math.abs(dx) > 4) {
        drag.dragged = true;
        suppressGroupClickRef.current = true;
      }
      if (drag.dragged) {
        el.scrollLeft = drag.startScrollLeft - dx;
        updateGroupScrollState();
      }
    };

    const handleWindowPointerUp = () => {
      const drag = groupDragRef.current;
      if (!drag.active) return;
      const hadDragged = drag.dragged;
      drag.active = false;
      drag.dragged = false;
      if (hadDragged) {
        window.setTimeout(() => {
          suppressGroupClickRef.current = false;
        }, 0);
      }
    };

    updateGroupScrollState();
    el.addEventListener("wheel", handleWheel, { passive: false });
    el.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("pointermove", handleWindowPointerMove);
    window.addEventListener("pointerup", handleWindowPointerUp);
    window.addEventListener("pointercancel", handleWindowPointerUp);

    return () => {
      ro?.disconnect();
      el.removeEventListener("wheel", handleWheel);
      el.removeEventListener("scroll", handleScroll);
      window.removeEventListener("pointermove", handleWindowPointerMove);
      window.removeEventListener("pointerup", handleWindowPointerUp);
      window.removeEventListener("pointercancel", handleWindowPointerUp);
    };
  }, [updateGroupScrollState, watchlistGroups.length, watchlist.length, rightDrawerOpen, rightDrawerWidth, rightPanelTab]);

  useEffect(() => {
    if (!sortMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (sortMenuRef.current && !sortMenuRef.current.contains(e.target as Node)) {
        setSortMenuOpen(false);
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    return () => window.removeEventListener("pointerdown", onPointerDown);
  }, [sortMenuOpen]);

  const grouped = useMemo(() => {
    if (filteredWatchlist.length === 0) return [];
    if (activeWatchlistGroupId !== "all") {
      const grpName =
        watchlistGroups.find((g) => g.id === activeWatchlistGroupId)?.name ?? "当前分组";
      return [
        [grpName, sortWatchlistByQuotes(filteredWatchlist, quotes, sortKey)] as [
          string,
          typeof filteredWatchlist,
        ],
      ];
    }
    const map = new Map<string, typeof filteredWatchlist>();
    for (const item of filteredWatchlist) {
      const group = map.get(item.category) ?? [];
      group.push(item);
      map.set(item.category, group);
    }
    return Array.from(map.entries()).map(
      ([cat, items]) => [cat, sortWatchlistByQuotes(items, quotes, sortKey)] as const
    );
  }, [filteredWatchlist, activeWatchlistGroupId, watchlistGroups, quotes, sortKey]);

  const formatMarketCap = (val: number | null | undefined) => {
    if (!val) return "--";
    if (val >= 1e12) return `${(val / 1e12).toFixed(2)}T`;
    if (val >= 1e9) return `${(val / 1e9).toFixed(2)}B`;
    if (val >= 1e6) return `${(val / 1e6).toFixed(2)}M`;
    return String(val);
  };

  const handleCycleFlag = (sym: string, cur: WatchlistFlagColor | null | undefined) => {
    const idx = FLAG_ORDER.indexOf(cur ?? null);
    const next = FLAG_ORDER[(idx + 1) % FLAG_ORDER.length];
    void patchWatchlistItem(sym, { flag_color: next });
  };

  const handleStartResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (embedded) return;
    e.preventDefault();
    draggingRef.current = true;
    const startX = e.clientX;
    const startW = rightDrawerWidth;
    const onMove = (ev: PointerEvent) => {
      if (!draggingRef.current) return;
      const delta = startX - ev.clientX;
      setRightDrawerWidth(startW + delta);
    };
    const onUp = () => {
      draggingRef.current = false;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const activeRailMeta = RIGHT_RAIL_ITEMS.find((i) => i.id === rightPanelTab);

  const renderDrawerBody = () => {
    if (rightPanelTab === "data_window") return <DataWindowPanel />;
    if (rightPanelTab === "alerts") return <RightAlertsDrawer onSelectSymbol={onSelectSymbol} />;
    if (rightPanelTab === "news") return <MarketNewsPanel onSelectSymbol={onSelectSymbol} />;
    if (rightPanelTab === "calendar") return <EarningsCalendarPanel onSelectSymbol={onSelectSymbol} />;
    if (rightPanelTab === "screener") return <MarketScreenerPanel onSelectSymbol={onSelectSymbol} />;
    if (rightPanelTab === "notes") return <SymbolNotesPanel onSelectSymbol={onSelectSymbol} />;
    if (rightPanelTab === "heatmap") {
      return <MarketHeatmapView mode={embedded ? "mobile" : "drawer"} onSelectSymbol={onSelectSymbol} />;
    }
    if (rightPanelTab === "fundamentals") return <FundamentalsPanel />;

    if (rightPanelTab === "objects") {
      return (
        <div className="flex-1 overflow-y-auto p-2 space-y-3">
          <div>
            <div className="flex items-center justify-between px-1 pb-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--tv-text-muted)]">
                {symbol} 画线对象
              </span>
              {drawings.length > 0 && (
                <button
                  onClick={() => void clearPaneDrawings(pane.id)}
                  className="text-[10px] text-[#ef5350] hover:underline cursor-pointer"
                >
                  清空全部
                </button>
              )}
            </div>

            {drawings.length === 0 ? (
              <div className="px-2 py-4 text-center text-[11px] text-[var(--tv-text-muted)] border border-dashed border-[var(--tv-border)] rounded">
                当前标的暂无画线对象
              </div>
            ) : (
              <div className="space-y-1">
                {drawings.map((d) => {
                  const isSel = d.id === selectedDrawingId;
                  const desc =
                    d.tool_type === "text_note"
                      ? d.style.text || "文字标注"
                      : d.points.length > 0
                      ? formatPrice(d.points[0].price)
                      : "";
                  return (
                    <div
                      key={d.id}
                      onClick={() => setSelectedDrawingId(d.id)}
                      className={`px-2 py-1.5 rounded flex items-center justify-between text-xs cursor-pointer transition ${
                        isSel ? "bg-[#2962ff24] border border-[var(--tv-accent)]/60" : "hover:bg-[var(--tv-panel-hover)]"
                      }`}
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: d.style.color || "#2962ff" }}
                        />
                        <div className="min-w-0">
                          <div className="truncate font-medium text-[var(--tv-text)]">
                            {DRAWING_TOOL_LABELS[d.tool_type] ?? d.tool_type}
                          </div>
                          <div className="truncate text-[10px] font-mono text-[var(--tv-text-muted)]">{desc}</div>
                        </div>
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => void updateDrawing(d.id, { locked: !d.locked })}
                          className={`p-1 rounded hover:bg-[var(--tv-bg)] cursor-pointer ${
                            d.locked ? "text-[#f59e0b]" : "text-[var(--tv-text-muted)]"
                          }`}
                          title={d.locked ? "解锁" : "锁定"}
                        >
                          {d.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                        </button>
                        <button
                          onClick={() => void updateDrawing(d.id, { visible: !d.visible })}
                          className="p-1 rounded hover:bg-[var(--tv-bg)] text-[var(--tv-text-muted)] cursor-pointer"
                          title={d.visible ? "隐藏" : "显示"}
                        >
                          {d.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                        </button>
                        <button
                          onClick={() => void deleteDrawing(d.id)}
                          className="p-1 rounded hover:bg-[var(--tv-bg)] text-[var(--tv-text-muted)] hover:text-[#ef5350] cursor-pointer"
                          title="删除"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <div className="px-1 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--tv-text-muted)]">
              技术指标 ({indicators.length})
            </div>
            <div className="space-y-1">
              {indicators.map((ind) => (
                <div
                  key={ind.id}
                  className="px-2 py-1.5 rounded flex items-center justify-between text-xs hover:bg-[var(--tv-panel-hover)]"
                >
                  <span
                    className={`truncate ${
                      ind.visible ? "text-[var(--tv-text)]" : "text-[var(--tv-text-muted)] line-through"
                    }`}
                  >
                    {ind.name}
                  </span>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      onClick={() => toggleIndicator(ind.id)}
                      className="p-1 rounded hover:bg-[var(--tv-bg)] text-[var(--tv-text-muted)] cursor-pointer"
                      title={ind.visible ? "隐藏" : "显示"}
                    >
                      {ind.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                    </button>
                    <button
                      onClick={() => removeIndicator(ind.id)}
                      className="p-1 rounded hover:bg-[var(--tv-bg)] text-[var(--tv-text-muted)] hover:text-[#ef5350] cursor-pointer"
                      title="删除指标"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      );
    }

    // 默认：多分组 + 四色旗标自选列表
    const selectedCustomGroup = watchlistGroups.find(
      (g) => g.id === activeWatchlistGroupId && g.id !== "default"
    );

    return (
      <div className="flex-1 flex flex-col min-h-0">
        {/* 自选分组切换栏（支持鼠标滚轮横滚、按住左右拖拽与左右箭头翻页） */}
        <div className="px-2 py-1.5 border-b border-[var(--tv-border)]/70 space-y-1.5 shrink-0 text-[11px]">
          <div className="flex items-center gap-1">
            {(groupScrollState.left || groupScrollState.right) && (
              <button
                type="button"
                disabled={!groupScrollState.left}
                onClick={() => groupTabsRef.current?.scrollBy({ left: -160, behavior: "smooth" })}
                className="p-0.5 rounded border border-[var(--tv-border)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] disabled:opacity-30 disabled:cursor-default shrink-0 cursor-pointer"
                title="向左滑动分组"
                aria-label="向左滚动自选分组"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
            )}
            <div
              ref={groupTabsRef}
              data-testid="watchlist-group-tabs"
              onPointerDown={(e) => {
                if (e.pointerType !== "mouse" || e.button !== 0) return;
                const el = groupTabsRef.current;
                if (!el) return;
                groupDragRef.current = {
                  active: true,
                  startX: e.clientX,
                  startScrollLeft: el.scrollLeft,
                  dragged: false,
                };
              }}
              onClickCapture={(e) => {
                if (suppressGroupClickRef.current) {
                  e.preventDefault();
                  e.stopPropagation();
                }
              }}
              className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto no-scrollbar select-none cursor-grab active:cursor-grabbing"
            >
              <button
                onClick={() => setActiveWatchlistGroupId("all")}
                className={`px-2 py-0.5 rounded shrink-0 cursor-pointer transition ${
                  activeWatchlistGroupId === "all"
                    ? "bg-[var(--tv-accent)] text-white font-medium"
                    : "text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] bg-[var(--tv-bg)]/60"
                }`}
              >
                全部 ({watchlist.length})
              </button>
              {watchlistGroups.map((g) => (
                <button
                  key={g.id}
                  onClick={() => setActiveWatchlistGroupId(g.id)}
                  className={`px-2 py-0.5 rounded shrink-0 cursor-pointer transition ${
                    activeWatchlistGroupId === g.id
                      ? "bg-[var(--tv-accent)] text-white font-medium"
                      : "text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] bg-[var(--tv-bg)]/60"
                  }`}
                >
                  {g.name} ({groupCounts.get(g.id) ?? 0})
                </button>
              ))}
            </div>
            {(groupScrollState.left || groupScrollState.right) && (
              <button
                type="button"
                disabled={!groupScrollState.right}
                onClick={() => groupTabsRef.current?.scrollBy({ left: 160, behavior: "smooth" })}
                className="p-0.5 rounded border border-[var(--tv-border)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] disabled:opacity-30 disabled:cursor-default shrink-0 cursor-pointer"
                title="向右滑动分组"
                aria-label="向右滚动自选分组"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              onClick={() => {
                setRenamingGroupId(null);
                setCreatingGroup((v) => !v);
                setGroupDraftName("");
              }}
              className="p-1 rounded border border-[var(--tv-border)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] shrink-0 cursor-pointer"
              title="新建自选分组"
              aria-label="新建自选分组"
            >
              <FolderPlus className="w-3 h-3" />
            </button>
          </div>

          {selectedCustomGroup && !renamingGroupId && (
            <div className="flex items-center justify-between text-[10px] text-[var(--tv-text-muted)] px-0.5">
              <span>当前分组：{selectedCustomGroup.name}</span>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => {
                    setCreatingGroup(false);
                    setRenamingGroupId(selectedCustomGroup.id);
                    setGroupDraftName(selectedCustomGroup.name);
                  }}
                  className="hover:text-[var(--tv-text)] flex items-center gap-0.5 cursor-pointer"
                >
                  <Edit2 className="w-2.5 h-2.5" /> 重命名
                </button>
                <button
                  onClick={() => void deleteWatchlistGroup(selectedCustomGroup.id)}
                  className="hover:text-[#ef5350] flex items-center gap-0.5 cursor-pointer"
                >
                  <Trash2 className="w-2.5 h-2.5" /> 删除分组
                </button>
              </div>
            </div>
          )}

          {(creatingGroup || renamingGroupId) && (
            <div className="flex items-center gap-1">
              <input
                value={groupDraftName}
                onChange={(e) => setGroupDraftName(e.target.value)}
                placeholder={renamingGroupId ? "新分组名称..." : "新建分组名称（如 AI核心）..."}
                className="flex-1 px-2 py-1 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)] text-[var(--tv-text)] outline-none focus:border-[var(--tv-accent)]"
              />
              <button
                onClick={() => {
                  const clean = groupDraftName.trim();
                  if (!clean) return;
                  if (renamingGroupId) {
                    void renameWatchlistGroup(renamingGroupId, clean);
                    setRenamingGroupId(null);
                  } else {
                    void createWatchlistGroup(clean);
                    setCreatingGroup(false);
                  }
                  setGroupDraftName("");
                }}
                className="p-1 rounded bg-[var(--tv-accent)] text-white cursor-pointer"
                title="确认"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => {
                  setCreatingGroup(false);
                  setRenamingGroupId(null);
                }}
                className="p-1 rounded border border-[var(--tv-border)] text-[var(--tv-text-muted)] cursor-pointer"
                title="取消"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* 四色旗标筛选 + 手动排序开关 */}
          <div className="flex items-center justify-between gap-1 pt-0.5">
            <div className="flex items-center gap-1">
              <span className="flex items-center gap-1 text-[10px] text-[var(--tv-text-muted)]">
                <Flag className="w-3 h-3" /> 旗标:
              </span>
              <button
                onClick={() => setActiveFlagFilter("all")}
                className={`px-1.5 py-0.5 rounded text-[10px] cursor-pointer ${
                  activeFlagFilter === "all"
                    ? "bg-[var(--tv-panel-hover)] text-[var(--tv-text)] font-semibold"
                    : "text-[var(--tv-text-muted)]"
                }`}
              >
                全色
              </button>
              {(["red", "orange", "green", "blue"] as const).map((fc) => (
                <button
                  key={fc}
                  onClick={() => setActiveFlagFilter(activeFlagFilter === fc ? "all" : fc)}
                  title={`筛选${FLAG_META[fc].label}旗标的`}
                  aria-label={`筛选${FLAG_META[fc].label}旗标`}
                  className={`w-4 h-4 rounded-full flex items-center justify-center cursor-pointer transition ${
                    activeFlagFilter === fc ? "ring-2 ring-white scale-110" : "opacity-75 hover:opacity-100"
                  }`}
                >
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: FLAG_META[fc].color }} />
                </button>
              ))}
            </div>

            <div className="relative shrink-0" ref={sortMenuRef}>
              <button
                type="button"
                data-testid="watchlist-sort-mode-btn"
                onClick={() => {
                  if (sortMode) {
                    setSortMode(false);
                    setDraggingSymbol(null);
                    setDropTarget(null);
                    return;
                  }
                  setSortMenuOpen((v) => !v);
                }}
                title={
                  sortMode
                    ? "完成手动调序并返回正常浏览"
                    : "选择排序方式（涨幅 / 上涨数值 / 手动顺序）"
                }
                className={`flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] cursor-pointer transition shrink-0 ${
                  sortMode
                    ? "bg-[var(--tv-accent)] border-[var(--tv-accent)] text-white font-semibold"
                    : sortKey !== "manual"
                      ? "bg-[#2962ff24] border-[var(--tv-accent)] text-[var(--tv-accent)] font-medium"
                      : "border-[var(--tv-border)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] hover:bg-[var(--tv-panel-hover)]"
                }`}
              >
                <ArrowUpDown className="w-2.5 h-2.5" />
                <span>
                  {sortMode
                    ? "完成"
                    : (SORT_OPTIONS.find((o) => o.key === sortKey)?.shortLabel ?? "排序")}
                </span>
              </button>

              {sortMenuOpen && !sortMode && (
                <div
                  data-testid="watchlist-sort-menu"
                  className="absolute right-0 top-full mt-1 w-44 rounded-md border border-[var(--tv-border)] bg-[var(--tv-panel)] shadow-xl py-1 z-40"
                >
                  {SORT_OPTIONS.map((opt) => {
                    const active = sortKey === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        data-testid={`watchlist-sort-opt-${opt.key}`}
                        onClick={() => {
                          setSortKey(opt.key);
                          setSortMenuOpen(false);
                        }}
                        className={`w-full px-2.5 py-1.5 text-left text-[11px] flex items-center justify-between gap-2 cursor-pointer transition ${
                          active
                            ? "bg-[#2962ff24] text-[var(--tv-accent)] font-medium"
                            : "text-[var(--tv-text)] hover:bg-[var(--tv-panel-hover)]"
                        }`}
                      >
                        <span className="truncate">{opt.label}</span>
                        {active && <Check className="w-3 h-3 shrink-0" />}
                      </button>
                    );
                  })}
                  <div className="my-1 border-t border-[var(--tv-border)]/70" />
                  <button
                    type="button"
                    data-testid="watchlist-sort-opt-reorder"
                    onClick={() => {
                      setSortKey("manual");
                      setSortMenuOpen(false);
                      setSortMode(true);
                      setDraggingSymbol(null);
                      setDropTarget(null);
                    }}
                    className="w-full px-2.5 py-1.5 text-left text-[11px] text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] hover:bg-[var(--tv-panel-hover)] cursor-pointer"
                  >
                    手动调整顺序（置顶/上移/下移）
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 自选列表主体 */}
        <div className="flex-1 overflow-y-auto divide-y divide-[var(--tv-border)]/40">
          {grouped.length === 0 ? (
            <div className="p-5 text-center text-[11px] text-[var(--tv-text-muted)]">
              当前分组或旗标筛选下暂无自选标的
            </div>
          ) : (
            grouped.map(([category, items]) => {
              const sectionSymbols = items.map((it) => it.symbol);
              const isManualSort = sortKey === "manual";
              const isChangeAmountSort = sortKey === "change_desc" || sortKey === "change_asc";
              return (
                <div key={category} className="py-1">
                  <div className="px-3 py-1 flex items-center justify-between text-[10px] font-semibold tracking-wider text-[var(--tv-text-muted)]">
                    <span className="truncate">{category}</span>
                    {sortMode ? (
                      <span className="text-[9px] font-normal text-[var(--tv-accent)]">
                        拖动或点右侧箭头调序
                      </span>
                    ) : (
                      !isManualSort && (
                        <button
                          type="button"
                          onClick={() => setSortKey("manual")}
                          className="text-[9px] font-normal text-[var(--tv-accent)] hover:underline cursor-pointer shrink-0"
                        >
                          恢复手动顺序
                        </button>
                      )
                    )}
                  </div>
                  {items.map((item, itemIdx) => {
                    const q = quotes[item.symbol];
                    const dirInfo = quoteDirections[item.symbol];
                    const isFlashing = Boolean(dirInfo && Date.now() - dirInfo.ts < 1200);
                    const flashClass = !isFlashing
                      ? ""
                      : dirInfo.dir === "up"
                        ? colorScheme === "intl"
                          ? "animate-flash-up"
                          : "animate-flash-down"
                        : colorScheme === "intl"
                          ? "animate-flash-down"
                          : "animate-flash-up";
                    const isSelected = item.symbol === symbol;
                    const pct = q?.change_percent ?? null;
                    const chg = q?.change ?? null;
                    const isUp = isChangeAmountSort ? (chg ?? 0) >= 0 : (pct ?? 0) >= 0;
                    const flagInfo = item.flag_color ? FLAG_META[item.flag_color] : null;
                    const isDragging = draggingSymbol === item.symbol;
                    const isDropBefore =
                      dropTarget?.symbol === item.symbol && dropTarget.position === "before";
                    const isDropAfter =
                      dropTarget?.symbol === item.symbol && dropTarget.position === "after";

                    return (
                      <div
                        key={item.symbol}
                        draggable={isManualSort}
                        data-testid={`watchlist-row-${item.symbol}`}
                        onDragStart={(e) => {
                          if (!isManualSort) return;
                          setDraggingSymbol(item.symbol);
                          e.dataTransfer.effectAllowed = "move";
                          e.dataTransfer.setData("text/plain", item.symbol);
                        }}
                        onDragOver={(e) => {
                          if (!isManualSort) return;
                          const src = draggingSymbol;
                          if (!src || src === item.symbol || !sectionSymbols.includes(src)) return;
                          e.preventDefault();
                          e.dataTransfer.dropEffect = "move";
                          const rect = e.currentTarget.getBoundingClientRect();
                          const position: "before" | "after" =
                            e.clientY - rect.top < rect.height / 2 ? "before" : "after";
                          setDropTarget((prev) =>
                            prev && prev.symbol === item.symbol && prev.position === position
                              ? prev
                              : { symbol: item.symbol, position }
                          );
                        }}
                        onDragLeave={() => {
                          if (!isManualSort) return;
                          setDropTarget((prev) => (prev?.symbol === item.symbol ? null : prev));
                        }}
                        onDrop={(e) => {
                          if (!isManualSort) return;
                          e.preventDefault();
                          const sourceSym = e.dataTransfer.getData("text/plain") || draggingSymbol;
                          if (sourceSym && sourceSym !== item.symbol && sectionSymbols.includes(sourceSym)) {
                            const rect = e.currentTarget.getBoundingClientRect();
                            const pos: "before" | "after" =
                              dropTarget?.symbol === item.symbol
                                ? dropTarget.position
                                : e.clientY - rect.top < rect.height / 2
                                  ? "before"
                                  : "after";
                            const nextList = moveSymbolRelative(
                              watchlist,
                              sectionSymbols,
                              sourceSym,
                              item.symbol,
                              pos
                            );
                            if (nextList !== watchlist) {
                              void reorderWatchlist(nextList);
                            }
                          }
                          setDraggingSymbol(null);
                          setDropTarget(null);
                        }}
                        onDragEnd={() => {
                          setDraggingSymbol(null);
                          setDropTarget(null);
                        }}
                        onClick={() => {
                          if (sortMode) return;
                          setSymbol(item.symbol);
                          onSelectSymbol?.();
                        }}
                        className={`group px-2 py-2 lg:py-1.5 flex items-center justify-between transition border-t-2 border-b-2 ${
                          isDropBefore
                            ? "border-t-[var(--tv-accent)] border-b-transparent"
                            : isDropAfter
                              ? "border-t-transparent border-b-[var(--tv-accent)]"
                              : "border-t-transparent border-b-transparent"
                        } ${isDragging ? "opacity-40" : ""} ${
                          sortMode ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"
                        } ${
                          isSelected
                            ? "bg-[#2962ff24] border-l-2 border-l-[var(--tv-accent)]"
                            : "hover:bg-[var(--tv-panel-hover)]"
                        }`}
                      >
                        <div className="min-w-0 flex items-center gap-1 pr-1.5">
                          {isManualSort && (
                            <span
                              title="按住上下拖动调整顺序"
                              className={`shrink-0 cursor-grab active:cursor-grabbing ${
                                sortMode
                                  ? "text-[var(--tv-accent)]"
                                  : "text-[var(--tv-text-muted)]/40 group-hover:text-[var(--tv-text-muted)]"
                              }`}
                            >
                              <GripVertical className="w-3 h-3" />
                            </span>
                          )}

                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleCycleFlag(item.symbol, item.flag_color);
                            }}
                            aria-label={`切换 ${item.symbol} 旗标颜色`}
                            title="点击循环切换红/橙/绿/蓝旗标"
                            className="w-4 h-4 rounded flex items-center justify-center shrink-0 hover:bg-[var(--tv-bg)] cursor-pointer"
                          >
                            <span
                              className={`w-2.5 h-2.5 rounded-full border ${
                                flagInfo ? "border-transparent" : "border-[var(--tv-text-muted)]/40"
                              }`}
                              style={{ backgroundColor: flagInfo ? flagInfo.color : "transparent" }}
                            />
                          </button>

                          <div className="min-w-0">
                            <div className="flex items-center gap-1">
                              <span className="text-xs font-semibold text-[var(--tv-text)] truncate">{item.symbol}</span>
                              {q?.session_label && (
                                <span className="text-[9px] px-1 rounded bg-[var(--tv-bg)] text-[var(--tv-text-muted)] border border-[var(--tv-border)]">
                                  {q.session_label}
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-[var(--tv-text-muted)] truncate">{item.name}</div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {!sortMode && watchlistGroups.length > 1 && (
                            <select
                              value={item.group_id || "default"}
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) => {
                                e.stopPropagation();
                                void patchWatchlistItem(item.symbol, { group_id: e.target.value });
                              }}
                              aria-label={`更改 ${item.symbol} 所属分组`}
                              title="移动至分组"
                              className="hidden group-hover:block max-w-[66px] px-1 py-0.5 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)] text-[9px] text-[var(--tv-text-muted)] cursor-pointer"
                            >
                              {watchlistGroups.map((g) => (
                                <option key={g.id} value={g.id}>
                                  {g.name}
                                </option>
                              ))}
                            </select>
                          )}

                          <div className="text-right">
                            <div
                              key={`${item.symbol}-${q?.price ?? "na"}`}
                              className={`text-xs font-mono text-[var(--tv-text)] px-1 -mx-1 rounded ${flashClass}`}
                            >
                              {formatPrice(q?.price)}
                            </div>
                            <div
                              className={`text-[10px] font-mono ${
                                (isChangeAmountSort ? chg : pct) === null
                                  ? "text-[var(--tv-text-muted)]"
                                  : isUp
                                    ? upColor
                                    : downColor
                              }`}
                            >
                              {isChangeAmountSort
                                ? chg === null
                                  ? "--"
                                  : pct === null
                                    ? formatChangeAmount(chg)
                                    : `${formatChangeAmount(chg)} (${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%)`
                                : pct === null
                                  ? "--"
                                  : `${isUp ? "+" : ""}${pct.toFixed(2)}%`}
                            </div>
                          </div>

                          {sortMode ? (
                            <div className="flex items-center gap-0.5 pl-0.5">
                              <button
                                type="button"
                                disabled={itemIdx === 0}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const nextList = moveSymbolByStep(
                                    watchlist,
                                    sectionSymbols,
                                    item.symbol,
                                    "top"
                                  );
                                  if (nextList !== watchlist) void reorderWatchlist(nextList);
                                }}
                                aria-label={`将 ${item.symbol} 置顶`}
                                title="置顶"
                                className="p-1 rounded hover:bg-[var(--tv-bg)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] disabled:opacity-25 disabled:cursor-not-allowed cursor-pointer"
                              >
                                <ArrowUpToLine className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={itemIdx === 0}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const nextList = moveSymbolByStep(
                                    watchlist,
                                    sectionSymbols,
                                    item.symbol,
                                    "up"
                                  );
                                  if (nextList !== watchlist) void reorderWatchlist(nextList);
                                }}
                                aria-label={`上移 ${item.symbol}`}
                                title="上移一位"
                                className="p-1 rounded hover:bg-[var(--tv-bg)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] disabled:opacity-25 disabled:cursor-not-allowed cursor-pointer"
                              >
                                <ArrowUp className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={itemIdx >= items.length - 1}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const nextList = moveSymbolByStep(
                                    watchlist,
                                    sectionSymbols,
                                    item.symbol,
                                    "down"
                                  );
                                  if (nextList !== watchlist) void reorderWatchlist(nextList);
                                }}
                                aria-label={`下移 ${item.symbol}`}
                                title="下移一位"
                                className="p-1 rounded hover:bg-[var(--tv-bg)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] disabled:opacity-25 disabled:cursor-not-allowed cursor-pointer"
                              >
                                <ArrowDown className="w-3 h-3" />
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                void removeFromWatchlist(item.symbol);
                              }}
                              aria-label={`将 ${item.symbol} 移出自选`}
                              className="opacity-100 lg:opacity-0 lg:group-hover:opacity-100 p-1 lg:p-0.5 rounded hover:bg-[var(--tv-bg)] text-[var(--tv-text-muted)] hover:text-[#ef5350] cursor-pointer transition"
                              title="移出自选"
                            >
                              <X className="w-3.5 h-3.5 lg:w-3 lg:h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  };

  if (embedded) {
    return (
      <div className="flex-1 min-h-0 w-full flex flex-col bg-[var(--tv-panel)] overflow-hidden">
        {rightPanelTab === "watchlist" && (
          <div className="px-3 py-1.5 border-b border-[var(--tv-border)] flex items-center justify-between text-xs shrink-0">
            <span className="text-[var(--tv-text-muted)]">自选分组与四色旗标</span>
            <button
              onClick={() => setSearchModalOpen(true)}
              className="flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--tv-accent)] text-white cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> 添加标的
            </button>
          </div>
        )}
        {renderDrawerBody()}
      </div>
    );
  }

  return (
    <div className="hidden lg:flex shrink-0 h-full overflow-hidden">
      {rightDrawerOpen && (
        <aside
          style={{ width: rightDrawerWidth }}
          className="relative flex flex-col border-l border-[var(--tv-border)] bg-[var(--tv-panel)] overflow-hidden"
          data-testid="right-drawer-panel"
        >
          {/* 左侧拖拽改宽手柄 */}
          <div
            onPointerDown={handleStartResize}
            title="左右拖拽调整右侧抽屉宽度"
            className="absolute left-0 top-0 bottom-0 w-1 cursor-col-resize hover:bg-[var(--tv-accent)]/60 z-30"
          />

          {/* 抽屉头部标题栏 */}
          <div className="h-9 px-2.5 flex items-center justify-between border-b border-[var(--tv-border)] shrink-0">
            <div className="flex items-center gap-1.5 min-w-0">
              {activeRailMeta && <activeRailMeta.icon className="w-3.5 h-3.5 text-[var(--tv-accent)] shrink-0" />}
              <span className="text-xs font-semibold text-[var(--tv-text)] truncate">
                {activeRailMeta?.label ?? "自选"}
                {rightPanelTab === "objects" ? ` (${drawings.length})` : ""}
              </span>
            </div>

            <div className="flex items-center gap-0.5 shrink-0">
              {rightPanelTab === "watchlist" && (
                <button
                  onClick={() => setSearchModalOpen(true)}
                  className="p-1 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] cursor-pointer"
                  title="添加新标的到自选列表"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              )}
              {rightPanelTab === "heatmap" && (
                <button
                  onClick={() => setHeatmapFullscreen(true)}
                  className="p-1 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] cursor-pointer"
                  title="全屏查看大盘云图"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                onClick={() => setRightDrawerOpen(false)}
                className="p-1 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] cursor-pointer"
                title="折叠右侧抽屉"
              >
                <PanelRightClose className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {renderDrawerBody()}

          {/* 自选 / 财报 / 对象页签保留底部标的概况摘要卡片 */}
          {(rightPanelTab === "watchlist" || rightPanelTab === "fundamentals" || rightPanelTab === "objects") && (
            <div className="border-t border-[var(--tv-border)] p-3 bg-[var(--tv-bg)]/40 shrink-0">
              <div className="flex items-center justify-between mb-1.5">
                <div className="flex items-center gap-1 text-xs font-semibold text-[var(--tv-text)]">
                  <Info className="w-3.5 h-3.5 text-[var(--tv-accent)]" />
                  <span>{summary?.symbol ?? symbol}</span>
                </div>
                <span className="text-[10px] text-[var(--tv-text-muted)]">{summary?.exchange || "--"}</span>
              </div>
              <div className="text-[11px] text-[var(--tv-text-muted)] truncate mb-1.5">
                {summary?.name || "加载概况中..."}
              </div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
                <div className="flex justify-between">
                  <span className="text-[var(--tv-text-muted)]">市值</span>
                  <span className="font-mono text-[var(--tv-text)]">{formatMarketCap(summary?.market_cap)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--tv-text-muted)]">PE</span>
                  <span className="font-mono text-[var(--tv-text)]">
                    {summary?.pe_ratio ? summary.pe_ratio.toFixed(2) : "--"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--tv-text-muted)]">52W高</span>
                  <span className="font-mono text-[var(--tv-text)]">{formatPrice(summary?.year_high)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--tv-text-muted)]">52W低</span>
                  <span className="font-mono text-[var(--tv-text)]">{formatPrice(summary?.year_low)}</span>
                </div>
                <div className="flex justify-between col-span-2">
                  <span className="text-[var(--tv-text-muted)]">日均成交量</span>
                  <span className="font-mono text-[var(--tv-text)]">{formatVolume(summary?.avg_volume)}</span>
                </div>
              </div>
            </div>
          )}
        </aside>
      )}

      {/* 右侧常驻 42px 细图标栏 */}
      <RightIconRail />
    </div>
  );
}
