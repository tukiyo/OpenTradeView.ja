import { Plus, X, Info } from "lucide-react";
import { useMemo } from "react";
import { useAppStore } from "../store/useAppStore";
import { formatPrice, formatVolume } from "../utils/time";

export function RightWatchlistPanel() {
  const {
    symbol,
    watchlist,
    quotes,
    summary,
    colorScheme,
    setSymbol,
    setSearchModalOpen,
    removeFromWatchlist,
  } = useAppStore();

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

  return (
    <aside className="w-64 shrink-0 flex flex-col border-l border-[var(--tv-border)] bg-[var(--tv-panel)] overflow-hidden">
      {/* 自选列表头部 */}
      <div className="h-9 px-3 flex items-center justify-between border-b border-[var(--tv-border)] shrink-0">
        <span className="text-xs font-semibold text-[var(--tv-text)]">自选观察列表</span>
        <button
          onClick={() => setSearchModalOpen(true)}
          className="p-1 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] cursor-pointer"
          title="添加新标的到自选列表"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* 自选标的分栏 */}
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
                  onClick={() => setSymbol(item.symbol)}
                  className={`group px-3 py-1.5 flex items-center justify-between cursor-pointer transition ${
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
                      <div className="text-xs font-mono text-[var(--tv-text)]">
                        {formatPrice(q?.price)}
                      </div>
                      <div className={`text-[10px] font-mono ${pct === null ? "text-[var(--tv-text-muted)]" : isUp ? upColor : downColor}`}>
                        {pct === null ? "--" : `${isUp ? "+" : ""}${pct.toFixed(2)}%`}
                      </div>
                    </div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        void removeFromWatchlist(item.symbol);
                      }}
                      className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-[var(--tv-bg)] text-[var(--tv-text-muted)] hover:text-[#ef5350] cursor-pointer transition"
                      title="移出自选"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>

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
    </aside>
  );
}
