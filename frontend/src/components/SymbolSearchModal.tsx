import { Plus, Search, X } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../services/api";
import { useAppStore } from "../store/useAppStore";
import type { SearchResult } from "../types/market";

const MARKET_FILTERS = [
  { id: "all", label: "全部" },
  { id: "us_equity", label: "美股 / ETF" },
  { id: "futures", label: "期货 / 贵金属" },
  { id: "forex", label: "外汇" },
  { id: "crypto", label: "加密货币" },
];

export function SymbolSearchModal() {
  const { searchModalOpen, setSearchModalOpen, setSymbol, addToWatchlist } = useAppStore();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!searchModalOpen) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await api.searchSymbols(query);
        if (active) setResults(res);
      } catch {
        if (active) setResults([]);
      } finally {
        if (active) setLoading(false);
      }
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [query, searchModalOpen]);

  if (!searchModalOpen) return null;

  const filtered = filter === "all" ? results : results.filter((r) => r.market_type === filter);

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center p-2 pt-4 sm:p-4 sm:pt-20 bg-black/60 backdrop-blur-[1px]"
      onClick={() => setSearchModalOpen(false)}
    >
      <div
        className="w-full max-w-xl max-h-[85dvh] flex flex-col rounded-lg border border-[var(--tv-border)] bg-[var(--tv-panel)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center px-3 py-2.5 border-b border-[var(--tv-border)] gap-2 shrink-0">
          <Search className="w-4 h-4 text-[var(--tv-text-muted)] shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setSearchModalOpen(false);
              if (e.key === "Enter" && filtered.length > 0) {
                setSymbol(filtered[0].symbol);
                setSearchModalOpen(false);
              }
            }}
            placeholder="输入美股、期货(GC=F)、外汇(EURUSD=X)或加密货币(BTC-USD)代码..."
            className="flex-1 min-w-0 bg-transparent text-base sm:text-sm text-[var(--tv-text)] outline-none placeholder:text-[var(--tv-text-muted)]"
          />
          <button
            onClick={() => setSearchModalOpen(false)}
            aria-label="关闭搜索"
            className="p-1.5 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-1 px-3 py-1.5 border-b border-[var(--tv-border)] text-xs overflow-x-auto no-scrollbar whitespace-nowrap shrink-0">
          {MARKET_FILTERS.map((f) => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              className={`px-2.5 py-1 rounded shrink-0 cursor-pointer transition ${
                filter === f.id
                  ? "bg-[var(--tv-accent)] text-white"
                  : "text-[var(--tv-text-muted)] hover:bg-[var(--tv-panel-hover)]"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex-1 min-h-0 max-h-[60dvh] sm:max-h-80 overflow-y-auto divide-y divide-[var(--tv-border)]/40">
          {loading && <div className="p-4 text-xs text-center text-[var(--tv-text-muted)]">正在检索 Yahoo 行情库...</div>}
          {!loading && filtered.length === 0 && (
            <div className="p-6 text-xs text-center text-[var(--tv-text-muted)]">未找到匹配标的</div>
          )}
          {filtered.map((item) => (
            <div
              key={item.symbol}
              onClick={() => {
                setSymbol(item.symbol);
                setSearchModalOpen(false);
              }}
              className="px-3 py-2 flex items-center justify-between hover:bg-[var(--tv-panel-hover)] cursor-pointer"
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--tv-text)]">{item.symbol}</div>
                <div className="text-[11px] text-[var(--tv-text-muted)] truncate">{item.name}</div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--tv-bg)] text-[var(--tv-text-muted)] border border-[var(--tv-border)]">
                  {item.exchange || item.quote_type || item.market_type}
                </span>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    void addToWatchlist(item.symbol, item.name);
                  }}
                  className="p-1 rounded hover:bg-[var(--tv-accent)] hover:text-white text-[var(--tv-text-muted)] cursor-pointer"
                  title="加入右侧自选列表"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
