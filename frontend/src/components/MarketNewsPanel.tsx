import { ExternalLink, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api } from "../services/api";
import { useActivePane, useAppStore } from "../store/useAppStore";
import type { AggregatedNewsItem } from "../types/market";
import { formatUnixTime } from "../utils/time";

export function MarketNewsPanel({ onSelectSymbol }: { onSelectSymbol?: () => void } = {}) {
  const pane = useActivePane();
  const { timezone, setSymbol } = useAppStore();
  const [scope, setScope] = useState<"watchlist" | "symbol">("watchlist");
  const [items, setItems] = useState<AggregatedNewsItem[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getMarketNews(scope, pane.symbol);
      setItems(res.items);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [scope, pane.symbol]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="flex-1 flex flex-col min-h-0 text-xs">
      <div className="p-2 border-b border-[var(--tv-border)] flex items-center justify-between gap-2 shrink-0">
        <div className="flex rounded border border-[var(--tv-border)] overflow-hidden">
          <button
            onClick={() => setScope("watchlist")}
            className={`px-2 py-1 text-[11px] cursor-pointer ${
              scope === "watchlist"
                ? "bg-[var(--tv-accent)] text-white font-medium"
                : "text-[var(--tv-text-muted)] hover:text-[var(--tv-text)]"
            }`}
          >
            全自选聚合
          </button>
          <button
            onClick={() => setScope("symbol")}
            className={`px-2 py-1 text-[11px] cursor-pointer ${
              scope === "symbol"
                ? "bg-[var(--tv-accent)] text-white font-medium"
                : "text-[var(--tv-text-muted)] hover:text-[var(--tv-text)]"
            }`}
          >
            {pane.symbol} 资讯
          </button>
        </div>

        <button
          onClick={() => void load()}
          className="p-1 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] cursor-pointer"
          title="刷新新闻流"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-[var(--tv-accent)]" : ""}`} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-[var(--tv-border)]/50">
        {loading && items.length === 0 ? (
          <div className="p-4 text-center text-[11px] text-[var(--tv-text-muted)]">正在聚合市场新闻...</div>
        ) : items.length === 0 ? (
          <div className="p-4 text-center text-[11px] text-[var(--tv-text-muted)]">暂无最新相关新闻</div>
        ) : (
          items.map((item, idx) => (
            <div key={`${item.symbol}-${idx}`} className="p-2.5 hover:bg-[var(--tv-panel-hover)]/60 space-y-1">
              <div className="flex items-center justify-between gap-2 text-[10px]">
                <button
                  onClick={() => {
                    setSymbol(item.symbol);
                    onSelectSymbol?.();
                  }}
                  className="px-1.5 py-0.5 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] font-semibold text-[var(--tv-accent)] cursor-pointer"
                >
                  {item.symbol}
                </button>
                <span className="text-[var(--tv-text-muted)] truncate">
                  {item.publisher || "Yahoo Finance"} ·{" "}
                  {item.published_at ? formatUnixTime(item.published_at, timezone, true) : "--"}
                </span>
              </div>
              <a
                href={item.link || "#"}
                target="_blank"
                rel="noreferrer"
                className="block font-medium text-[var(--tv-text)] hover:text-[var(--tv-accent)] leading-snug"
              >
                <span>{item.title}</span>
                {item.link && <ExternalLink className="inline w-3 h-3 ml-1 opacity-60" />}
              </a>
              {item.summary && (
                <p className="text-[11px] text-[var(--tv-text-muted)] line-clamp-2">{item.summary}</p>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
