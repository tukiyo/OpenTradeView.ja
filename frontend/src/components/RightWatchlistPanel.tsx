import { BarChart3, Eye, EyeOff, Info, Layers, List, Lock, Plus, Trash2, Unlock, X } from "lucide-react";
import { useMemo } from "react";
import { useActivePane, useAppStore } from "../store/useAppStore";
import { DRAWING_TOOL_LABELS } from "../utils/drawingMath";
import { formatPrice, formatVolume } from "../utils/time";
import { FundamentalsPanel } from "./FundamentalsPanel";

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
    quotes,
    summary,
    colorScheme,
    rightPanelTab,
    selectedDrawingId,
    setRightPanelTab,
    setSymbol,
    setSearchModalOpen,
    removeFromWatchlist,
    setSelectedDrawingId,
    updateDrawing,
    deleteDrawing,
    clearPaneDrawings,
    toggleIndicator,
    removeIndicator,
  } = useAppStore();

  const { symbol, drawings, indicators } = pane;
  const upColor = colorScheme === "intl" ? "text-[#26a69a]" : "text-[#ef5350]";
  const downColor = colorScheme === "intl" ? "text-[#ef5350]" : "text-[#26a69a]";

  const grouped = useMemo(() => {
    const map = new Map<string, typeof watchlist>();
    for (const item of watchlist) {
      const group = map.get(item.category) ?? [];
      group.push(item);
      map.set(item.category, group);
    }
    return Array.from(map.entries());
  }, [watchlist]);

  const formatMarketCap = (val: number | null | undefined) => {
    if (!val) return "--";
    if (val >= 1e12) return `${(val / 1e12).toFixed(2)}T`;
    if (val >= 1e9) return `${(val / 1e9).toFixed(2)}B`;
    if (val >= 1e6) return `${(val / 1e6).toFixed(2)}M`;
    return String(val);
  };

  const WrapperTag = embedded ? "div" : "aside";
  const wrapperClass = embedded
    ? "flex-1 min-h-0 w-full flex flex-col bg-[var(--tv-panel)] overflow-hidden"
    : "hidden lg:flex w-72 shrink-0 flex-col border-l border-[var(--tv-border)] bg-[var(--tv-panel)] overflow-hidden";

  return (
    <WrapperTag className={wrapperClass}>
      {/* 顶部三页签：自选列表 | 财务事件 | 对象树 */}
      <div className="h-9 px-2 flex items-center justify-between border-b border-[var(--tv-border)] shrink-0">
        <div className="flex items-center gap-0.5">
          <button
            onClick={() => setRightPanelTab("watchlist")}
            className={`flex items-center gap-1 px-1.5 py-1 rounded text-xs cursor-pointer transition ${
              rightPanelTab === "watchlist"
                ? "bg-[var(--tv-panel-hover)] text-[var(--tv-text)] font-semibold"
                : "text-[var(--tv-text-muted)] hover:text-[var(--tv-text)]"
            }`}
          >
            <List className="w-3.5 h-3.5" />
            <span>自选</span>
          </button>
          <button
            onClick={() => setRightPanelTab("fundamentals")}
            className={`flex items-center gap-1 px-1.5 py-1 rounded text-xs cursor-pointer transition ${
              rightPanelTab === "fundamentals"
                ? "bg-[var(--tv-panel-hover)] text-[var(--tv-text)] font-semibold"
                : "text-[var(--tv-text-muted)] hover:text-[var(--tv-text)]"
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>财报</span>
          </button>
          <button
            onClick={() => setRightPanelTab("objects")}
            className={`flex items-center gap-1 px-1.5 py-1 rounded text-xs cursor-pointer transition ${
              rightPanelTab === "objects"
                ? "bg-[var(--tv-panel-hover)] text-[var(--tv-text)] font-semibold"
                : "text-[var(--tv-text-muted)] hover:text-[var(--tv-text)]"
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>对象 ({drawings.length})</span>
          </button>
        </div>

        {rightPanelTab === "watchlist" && (
          <button
            onClick={() => setSearchModalOpen(true)}
            className="p-1 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] cursor-pointer"
            title="添加新标的到自选列表"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {rightPanelTab === "watchlist" ? (
        <div className="flex-1 overflow-y-auto divide-y divide-[var(--tv-border)]/40">
          {grouped.map(([category, items]) => (
            <div key={category} className="py-1">
              <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--tv-text-muted)]">
                {category}
              </div>
              {items.map((item) => {
                const q = quotes[item.symbol];
                const isSelected = item.symbol === symbol;
                const pct = q?.change_percent ?? null;
                const isUp = (pct ?? 0) >= 0;

                return (
                  <div
                    key={item.symbol}
                    onClick={() => {
                      setSymbol(item.symbol);
                      onSelectSymbol?.();
                    }}
                    className={`group px-3 py-2 lg:py-1.5 flex items-center justify-between cursor-pointer transition ${
                      isSelected
                        ? "bg-[#2962ff24] border-l-2 border-[var(--tv-accent)]"
                        : "hover:bg-[var(--tv-panel-hover)]"
                    }`}
                  >
                    <div className="min-w-0 pr-2">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold text-[var(--tv-text)] truncate">{item.symbol}</span>
                        {q?.session_label && (
                          <span className="text-[9px] px-1 rounded bg-[var(--tv-bg)] text-[var(--tv-text-muted)] border border-[var(--tv-border)]">
                            {q.session_label}
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-[var(--tv-text-muted)] truncate">{item.name}</div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <div className="text-right">
                        <div className="text-xs font-mono text-[var(--tv-text)]">{formatPrice(q?.price)}</div>
                        <div
                          className={`text-[10px] font-mono ${
                            pct === null ? "text-[var(--tv-text-muted)]" : isUp ? upColor : downColor
                          }`}
                        >
                          {pct === null ? "--" : `${isUp ? "+" : ""}${pct.toFixed(2)}%`}
                        </div>
                      </div>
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
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      ) : rightPanelTab === "fundamentals" ? (
        <FundamentalsPanel />
      ) : (
        <div className="flex-1 overflow-y-auto p-2 space-y-3">
          {/* 画线对象分组 */}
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

          {/* 当前分屏指标分组 */}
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
                  <span className={`truncate ${ind.visible ? "text-[var(--tv-text)]" : "text-[var(--tv-text-muted)] line-through"}`}>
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
      )}

      {/* 底部标的基本面摘要卡片 */}
      <div className="border-t border-[var(--tv-border)] p-3 bg-[var(--tv-bg)]/40 shrink-0">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-1 text-xs font-semibold text-[var(--tv-text)]">
            <Info className="w-3.5 h-3.5 text-[var(--tv-accent)]" />
            <span>{summary?.symbol ?? symbol}</span>
          </div>
          <span className="text-[10px] text-[var(--tv-text-muted)]">{summary?.exchange || "--"}</span>
        </div>
        <div className="text-[11px] text-[var(--tv-text-muted)] truncate mb-2">{summary?.name || "加载概况中..."}</div>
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
    </WrapperTag>
  );
}
