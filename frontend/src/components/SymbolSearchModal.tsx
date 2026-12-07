import { Plus, Search, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { api } from "../services/api";
import { useAppStore } from "../store/useAppStore";
import type { SearchResult } from "../types/market";

const MARKET_FILTERS = [
  { id: "all", label: "すべて" }, { id: "jp_equity", label: "日本株 / ETF" }, { id: "us_equity", label: "米国株 / ETF" },
  { id: "futures", label: "先物 / 貴金属" }, { id: "forex", label: "為替 (FX)" }, { id: "crypto", label: "暗号資産" },
];

const QUICK_SYMBOLS = [
  { symbol: "^N225", label: "日経225" },
  { symbol: "7203.T", label: "トヨタ" },
  { symbol: "USDJPY=X", label: "ドル円" },
  { symbol: "NVDA", label: "NVDA" },
  { symbol: "AAPL", label: "AAPL" },
  { symbol: "GC=F", label: "金先物" },
  { symbol: "BTC-USDT-SWAP", label: "BTC永続" },
];

export function SymbolSearchModal() {
  const { searchModalOpen, setSearchModalOpen, setSymbol, addToWatchlist } = useAppStore(
    useShallow((s) => ({
      searchModalOpen: s.searchModalOpen, setSearchModalOpen: s.setSearchModalOpen,
      setSymbol: s.setSymbol, addToWatchlist: s.addToWatchlist,
    }))
  );
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!searchModalOpen) return;
    let active = true;
    const t = window.setTimeout(async () => {
      setLoading(true);
      try { const r = await api.searchSymbols(query); if (active) setResults(r); }
      catch { if (active) setResults([]); }
      finally { if (active) setLoading(false); }
    }, 180);
    return () => { active = false; window.clearTimeout(t); };
  }, [query, searchModalOpen]);

  if (!searchModalOpen) return null;
  const filtered = filter === "all" ? results : results.filter((r) => r.market_type === filter);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-2 pt-4 sm:p-4 sm:pt-20 bg-black/60 backdrop-blur-[1px]" onClick={() => setSearchModalOpen(false)}>
      <div className="w-full max-w-xl max-h-[85dvh] flex flex-col rounded-lg border border-[var(--tv-border)] bg-[var(--tv-panel)] shadow-2xl overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center px-3 py-2.5 border-b border-[var(--tv-border)] gap-2 shrink-0">
          <Search className="w-4 h-4 text-[var(--tv-text-muted)] shrink-0" />
          <input
            autoFocus value={query} onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Escape") setSearchModalOpen(false); if (e.key === "Enter" && filtered.length) { setSymbol(filtered[0].symbol); setSearchModalOpen(false); } }}
            placeholder="日本株(7203.T, ^N225)・米国株(AAPL)・為替(USDJPY=X)・先物(GC=F)・OKX(BTC-USDT-SWAP)を検索..."
            className="flex-1 min-w-0 bg-transparent text-base sm:text-sm text-[var(--tv-text)] outline-none placeholder:text-[var(--tv-text-muted)]"
          />
          <button onClick={() => setSearchModalOpen(false)} aria-label="検索を閉じる" className="p-1.5 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] cursor-pointer shrink-0"><X className="w-4 h-4" /></button>
        </div>
        <div className="flex items-center gap-1 px-3 py-1.5 border-b border-[var(--tv-border)] text-xs overflow-x-auto no-scrollbar whitespace-nowrap shrink-0">
          {MARKET_FILTERS.map((f) => (
            <button key={f.id} onClick={() => setFilter(f.id)} className={`px-2.5 py-1 rounded shrink-0 cursor-pointer transition ${filter === f.id ? "bg-[var(--tv-accent)] text-white" : "text-[var(--tv-text-muted)] hover:bg-[var(--tv-panel-hover)]"}`}>{f.label}</button>
          ))}
        </div>
        <div className="flex items-center gap-1.5 px-3 py-1.5 border-b border-[var(--tv-border)]/70 bg-[var(--tv-bg)]/40 text-[11px] overflow-x-auto no-scrollbar whitespace-nowrap shrink-0">
          <span className="text-[10px] text-[var(--tv-text-muted)] shrink-0">注目銘柄:</span>
          {QUICK_SYMBOLS.map((q) => (
            <button
              key={q.symbol}
              type="button"
              onClick={() => { setSymbol(q.symbol); setSearchModalOpen(false); }}
              className="px-2 py-0.5 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)] hover:border-[var(--tv-accent)] text-[var(--tv-text)] cursor-pointer shrink-0 transition"
            >
              <span className="font-medium">{q.symbol}</span>
              <span className="ml-1 text-[10px] text-[var(--tv-text-muted)]">{q.label}</span>
            </button>
          ))}
        </div>
        <div className="flex-1 min-h-0 max-h-[60dvh] sm:max-h-80 overflow-y-auto divide-y divide-[var(--tv-border)]/40">
          {loading && <div className="p-4 text-xs text-center text-[var(--tv-text-muted)]">Yahoo / OKX 銘柄データを検索中...</div>}
          {!loading && !filtered.length && <div className="p-6 text-xs text-center text-[var(--tv-text-muted)]">一致する銘柄が見つかりません</div>}
          {filtered.map((item) => (
            <div key={item.symbol} onClick={() => { setSymbol(item.symbol); setSearchModalOpen(false); }} className="px-3 py-2 flex items-center justify-between hover:bg-[var(--tv-panel-hover)] cursor-pointer">
              <div className="min-w-0"><div className="text-xs font-semibold text-[var(--tv-text)]">{item.symbol}</div><div className="text-[11px] text-[var(--tv-text-muted)] truncate">{item.name}</div></div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--tv-bg)] text-[var(--tv-text-muted)] border border-[var(--tv-border)]">
                  {item.exchange === "OKX" ? (item.quote_type === "SWAP" ? "OKX 無期限先物" : "OKX 現物") : (item.exchange || item.quote_type || item.market_type)}
                </span>
                <button onClick={(e) => { e.stopPropagation(); void addToWatchlist(item.symbol, item.name); }} className="p-1 rounded hover:bg-[var(--tv-accent)] hover:text-white text-[var(--tv-text-muted)] cursor-pointer" title="ウォッチリストに追加"><Plus className="w-3.5 h-3.5" /></button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
