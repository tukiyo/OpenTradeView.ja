import { ArrowDown, ArrowUp, RefreshCw, Search } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { api } from "../services/api";
import { useAppStore } from "../store/useAppStore";
import type { ScreenerRow } from "../types/market";
import { formatPrice } from "../utils/time";

const fmtCap = (v: number | null) => (!v ? "--" : v >= 1e12 ? `${(v / 1e12).toFixed(2)}T` : v >= 1e9 ? `${(v / 1e9).toFixed(1)}B` : `${(v / 1e6).toFixed(0)}M`);
const isJpySymbol = (sym: string) => !sym.endsWith("=X") && (sym.endsWith(".T") || sym === "^N225" || sym === "^TOPX");
const formatScreenerPrice = (price: number | null, sym: string) => {
  if (price === null || Number.isNaN(price)) return "--";
  if (isJpySymbol(sym)) {
    const num = Math.abs(price) >= 100
      ? price.toLocaleString("ja-JP", { maximumFractionDigits: 1 })
      : price.toLocaleString("ja-JP", { minimumFractionDigits: 1, maximumFractionDigits: 2 });
    return sym.startsWith("^") ? num : `¥${num}`;
  }
  return formatPrice(price);
};

export function MarketScreenerPanel({ onSelectSymbol }: { onSelectSymbol?: () => void } = {}) {
  const { colorScheme, setSymbol } = useAppStore(useShallow((s) => ({ colorScheme: s.colorScheme, setSymbol: s.setSymbol })));
  const [pool, setPool] = useState<"jp_core" | "sp_core" | "watchlist" | "all">("jp_core");
  const [sort, setSort] = useState("change_percent");
  const [order, setOrder] = useState<"desc" | "asc">("desc");
  const [rsiFilter, setRsiFilter] = useState<"all" | "overbought" | "oversold">("all");
  const [sector, setSector] = useState("all");
  const [keyword, setKeyword] = useState("");
  const [items, setItems] = useState<ScreenerRow[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try { setItems((await api.getMarketScreener({ pool, sort, order, q: keyword.trim(), sector, rsi_filter: rsiFilter })).items); }
    catch { setItems([]); }
    finally { setLoading(false); }
  }, [pool, sort, order, keyword, sector, rsiFilter]);

  useEffect(() => { void load(); }, [load]);
  const sectors = useMemo(() => ["all", ...Array.from(new Set(items.map((i) => i.sector).filter(Boolean)))], [items]);
  const upCls = colorScheme === "intl" ? "text-[#26a69a]" : "text-[#ef5350]";
  const downCls = colorScheme === "intl" ? "text-[#ef5350]" : "text-[#26a69a]";

  return (
    <div className="flex-1 flex flex-col min-h-0 text-xs" data-testid="market-screener-panel">
      <div className="p-2 border-b border-[var(--tv-border)] space-y-1.5 shrink-0">
        <div className="flex items-center justify-between gap-1">
          <div className="flex flex-wrap rounded border border-[var(--tv-border)] overflow-hidden text-[10px]">
            {([["jp_core", "日本株コア"], ["sp_core", "S&P コア"], ["watchlist", "ウォッチリスト"], ["all", "全市場"]] as const).map(([id, lbl]) => (
              <button key={id} onClick={() => { setSector("all"); setPool(id); }} className={`px-1.5 py-1 whitespace-nowrap cursor-pointer ${pool === id ? "bg-[var(--tv-accent)] text-white font-medium" : "text-[var(--tv-text-muted)] hover:text-[var(--tv-text)]"}`}>{lbl}</button>
            ))}
          </div>
          <button onClick={() => void load()} className="p-1 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] cursor-pointer shrink-0" title="スクリーナーを更新"><RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-[var(--tv-accent)]" : ""}`} /></button>
        </div>

        <div className="flex items-center gap-1">
          <div className="relative flex-1">
            <Search className="w-3 h-3 absolute left-2 top-1/2 -translate-y-1/2 text-[var(--tv-text-muted)]" />
            <input value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="コード・銘柄名で絞り込み..." className="w-full pl-6 pr-2 py-1 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)] text-[11px] text-[var(--tv-text)] outline-none focus:border-[var(--tv-accent)]" />
          </div>
          <select value={sector} onChange={(e) => setSector(e.target.value)} className="px-1.5 py-1 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)] text-[11px] text-[var(--tv-text)]">
            {sectors.map((s) => <option key={s} value={s}>{s === "all" ? "全セクター" : s}</option>)}
          </select>
        </div>

        <div className="flex items-center justify-between gap-1 text-[11px]">
          <div className="flex items-center gap-1">
            <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="スクリーナー並び替え項目" className="px-1.5 py-0.5 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)] text-[var(--tv-text)]">
              <option value="change_percent">騰落率</option><option value="amplitude_pct">値幅率</option><option value="market_cap">時価総額</option>
              <option value="dollar_volume">売買代金</option><option value="pe_ratio">PER</option><option value="rsi14">RSI(14)</option>
            </select>
            <button onClick={() => setOrder((o) => (o === "desc" ? "asc" : "desc"))} className="p-1 rounded border border-[var(--tv-border)] hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text)] cursor-pointer" title={order === "desc" ? "降順" : "昇順"}>
              {order === "desc" ? <ArrowDown className="w-3 h-3" /> : <ArrowUp className="w-3 h-3" />}
            </button>
          </div>
          <select value={rsiFilter} onChange={(e) => setRsiFilter(e.target.value as "all" | "overbought" | "oversold")} aria-label="RSI フィルター" className="px-1.5 py-0.5 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)] text-[var(--tv-text)]">
            <option value="all">RSI すべて</option><option value="overbought">買われ過ぎ (≥70)</option><option value="oversold">売られ過ぎ (≤30)</option>
          </select>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-[var(--tv-border)]/40">
        {loading && !items.length ? <div className="p-4 text-center text-[11px] text-[var(--tv-text-muted)]">マーケットデータをスキャン中...</div>
          : !items.length ? <div className="p-4 text-center text-[11px] text-[var(--tv-text-muted)]">条件に一致する銘柄はありません</div>
          : items.map((row) => {
            const pct = row.change_percent ?? null, isUp = (pct ?? 0) >= 0;
            return (
              <button key={row.symbol} onClick={() => { setSymbol(row.symbol); onSelectSymbol?.(); }} className="w-full text-left px-2.5 py-2 hover:bg-[var(--tv-panel-hover)] cursor-pointer transition flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5"><span className="font-semibold text-[var(--tv-text)]">{row.symbol}</span><span className="text-[9px] px-1 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] text-[var(--tv-text-muted)]">{row.sector}</span></div>
                  <div className="text-[10px] text-[var(--tv-text-muted)] truncate">時価総額 {fmtCap(row.market_cap)}{row.pe_ratio ? ` · PER ${row.pe_ratio.toFixed(1)}` : ""}{row.rsi14 !== null ? ` · RSI ${row.rsi14.toFixed(1)}` : ""}</div>
                </div>
                <div className="text-right shrink-0 font-mono">
                  <div className="text-[var(--tv-text)]">{formatScreenerPrice(row.price, row.symbol)}</div>
                  <div className={`text-[10px] ${pct === null ? "text-[var(--tv-text-muted)]" : isUp ? upCls : downCls}`}>{pct === null ? "--" : `${isUp ? "+" : ""}${pct.toFixed(2)}%`}</div>
                </div>
              </button>
            );
          })}
      </div>
    </div>
  );
}
