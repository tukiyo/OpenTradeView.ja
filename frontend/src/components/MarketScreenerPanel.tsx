import { ArrowDown, ArrowUp, RefreshCw, Search } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../services/api";
import { useAppStore } from "../store/useAppStore";
import type { ScreenerRow } from "../types/market";
import { formatPrice } from "../utils/time";

export function MarketScreenerPanel({ onSelectSymbol }: { onSelectSymbol?: () => void } = {}) {
  const { colorScheme, setSymbol } = useAppStore();
  const [pool, setPool] = useState<"sp_core" | "watchlist" | "all">("sp_core");
  const [sort, setSort] = useState<string>("change_percent");
  const [order, setOrder] = useState<"desc" | "asc">("desc");
  const [rsiFilter, setRsiFilter] = useState<"all" | "overbought" | "oversold">("all");
  const [sector, setSector] = useState<string>("all");
  const [keyword, setKeyword] = useState("");
  const [items, setItems] = useState<ScreenerRow[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getMarketScreener({
        pool,
        sort,
        order,
        q: keyword.trim(),
        sector,
        rsi_filter: rsiFilter,
      });
      setItems(res.items);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [pool, sort, order, keyword, sector, rsiFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const sectors = useMemo(() => {
    const set = new Set(items.map((i) => i.sector).filter(Boolean));
    return ["all", ...Array.from(set)];
  }, [items]);

  const upCls = colorScheme === "intl" ? "text-[#26a69a]" : "text-[#ef5350]";
  const downCls = colorScheme === "intl" ? "text-[#ef5350]" : "text-[#26a69a]";

  const formatCap = (v: number | null) => {
    if (!v) return "--";
    if (v >= 1e12) return `${(v / 1e12).toFixed(2)}T`;
    if (v >= 1e9) return `${(v / 1e9).toFixed(1)}B`;
    return `${(v / 1e6).toFixed(0)}M`;
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 text-xs" data-testid="market-screener-panel">
      <div className="p-2 border-b border-[var(--tv-border)] space-y-1.5 shrink-0">
        <div className="flex items-center justify-between gap-1">
          <div className="flex rounded border border-[var(--tv-border)] overflow-hidden text-[11px]">
            {[
              { id: "sp_core" as const, label: "核心池" },
              { id: "watchlist" as const, label: "自选池" },
              { id: "all" as const, label: "全市场" },
            ].map((p) => (
              <button
                key={p.id}
                onClick={() => {
                  setSector("all");
                  setPool(p.id);
                }}
                className={`px-2 py-1 cursor-pointer ${
                  pool === p.id
                    ? "bg-[var(--tv-accent)] text-white font-medium"
                    : "text-[var(--tv-text-muted)] hover:text-[var(--tv-text)]"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <button
            onClick={() => void load()}
            className="p-1 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] cursor-pointer"
            title="刷新筛选器数据"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-[var(--tv-accent)]" : ""}`} />
          </button>
        </div>

        <div className="flex items-center gap-1">
          <div className="relative flex-1">
            <Search className="w-3 h-3 absolute left-2 top-1/2 -translate-y-1/2 text-[var(--tv-text-muted)]" />
            <input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="筛选代码/名称..."
              className="w-full pl-6 pr-2 py-1 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)] text-[11px] text-[var(--tv-text)] outline-none focus:border-[var(--tv-accent)]"
            />
          </div>
          <select
            value={sector}
            onChange={(e) => setSector(e.target.value)}
            className="px-1.5 py-1 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)] text-[11px] text-[var(--tv-text)]"
          >
            {sectors.map((s) => (
              <option key={s} value={s}>
                {s === "all" ? "全板块" : s}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center justify-between gap-1 text-[11px]">
          <div className="flex items-center gap-1">
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              aria-label="筛选器排序字段"
              className="px-1.5 py-0.5 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)] text-[var(--tv-text)]"
            >
              <option value="change_percent">涨跌幅</option>
              <option value="amplitude_pct">振幅</option>
              <option value="market_cap">总市值</option>
              <option value="dollar_volume">成交额</option>
              <option value="pe_ratio">市盈率 PE</option>
              <option value="rsi14">RSI(14)</option>
            </select>
            <button
              onClick={() => setOrder((o) => (o === "desc" ? "asc" : "desc"))}
              className="p-1 rounded border border-[var(--tv-border)] hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text)] cursor-pointer"
              title={order === "desc" ? "降序" : "升序"}
            >
              {order === "desc" ? <ArrowDown className="w-3 h-3" /> : <ArrowUp className="w-3 h-3" />}
            </button>
          </div>

          <select
            value={rsiFilter}
            onChange={(e) => setRsiFilter(e.target.value as "all" | "overbought" | "oversold")}
            aria-label="RSI 筛选"
            className="px-1.5 py-0.5 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)] text-[var(--tv-text)]"
          >
            <option value="all">RSI 全部</option>
            <option value="overbought">超买 (≥70)</option>
            <option value="oversold">超卖 (≤30)</option>
          </select>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-[var(--tv-border)]/40">
        {loading && items.length === 0 ? (
          <div className="p-4 text-center text-[11px] text-[var(--tv-text-muted)]">正在扫描全市场行情...</div>
        ) : items.length === 0 ? (
          <div className="p-4 text-center text-[11px] text-[var(--tv-text-muted)]">暂无符合条件的标的</div>
        ) : (
          items.map((row) => {
            const pct = row.change_percent ?? null;
            const isUp = (pct ?? 0) >= 0;
            return (
              <button
                key={row.symbol}
                onClick={() => {
                  setSymbol(row.symbol);
                  onSelectSymbol?.();
                }}
                className="w-full text-left px-2.5 py-2 hover:bg-[var(--tv-panel-hover)] cursor-pointer transition flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-[var(--tv-text)]">{row.symbol}</span>
                    <span className="text-[9px] px-1 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] text-[var(--tv-text-muted)]">
                      {row.sector}
                    </span>
                  </div>
                  <div className="text-[10px] text-[var(--tv-text-muted)] truncate">
                    市值 {formatCap(row.market_cap)}
                    {row.pe_ratio ? ` · PE ${row.pe_ratio.toFixed(1)}` : ""}
                    {row.rsi14 !== null ? ` · RSI ${row.rsi14.toFixed(1)}` : ""}
                  </div>
                </div>

                <div className="text-right shrink-0 font-mono">
                  <div className="text-[var(--tv-text)]">{formatPrice(row.price)}</div>
                  <div className={`text-[10px] ${pct === null ? "text-[var(--tv-text-muted)]" : isUp ? upCls : downCls}`}>
                    {pct === null ? "--" : `${isUp ? "+" : ""}${pct.toFixed(2)}%`}
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
