import { RotateCcw, TrendingDown, TrendingUp, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { useActivePane, useAppStore } from "../store/useAppStore";
import { formatPrice, formatUnixTime } from "../utils/time";

export function PaperTradingPanel() {
  const pane = useActivePane();
  const {
    paperSnapshot, paperLoading, quotes, timezone, colorScheme,
    loadPaperAccount, placePaperOrder, cancelPaperOrder, closePaperPosition,
    updatePaperPositionSlTp, resetPaperAccount, setSymbol,
  } = useAppStore(
    useShallow((s) => ({
      paperSnapshot: s.paperSnapshot, paperLoading: s.paperLoading, quotes: s.quotes,
      timezone: s.timezone, colorScheme: s.colorScheme, loadPaperAccount: s.loadPaperAccount,
      placePaperOrder: s.placePaperOrder, cancelPaperOrder: s.cancelPaperOrder,
      closePaperPosition: s.closePaperPosition, updatePaperPositionSlTp: s.updatePaperPositionSlTp,
      resetPaperAccount: s.resetPaperAccount, setSymbol: s.setSymbol,
    }))
  );

  const [tab, setTab] = useState<"positions" | "orders" | "history">("positions");
  const [orderType, setOrderType] = useState<"market" | "limit">("market");
  const [qtyInput, setQtyInput] = useState("10");
  const [limitInput, setLimitInput] = useState("");
  const [slInput, setSlInput] = useState("");
  const [tpInput, setTpInput] = useState("");
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [editSlTp, setEditSlTp] = useState<Record<string, { sl: string; tp: string }>>({});

  useEffect(() => { if (!paperSnapshot) void loadPaperAccount(); }, [paperSnapshot, loadPaperAccount]);

  const currentBarPrice = pane.bars[pane.bars.length - 1]?.close ?? null;
  const activeQuotePrice = quotes[pane.symbol]?.price ?? currentBarPrice;

  const summary = useMemo(() => {
    const acc = paperSnapshot?.account, positions = paperSnapshot?.positions ?? [], orders = paperSnapshot?.orders ?? [];
    if (!acc) return { cash: 100000, equity: 100000, unrealized: 0, realized: 0, totalPct: 0 };
    let marketVal = 0, unrealized = 0, realized = 0;
    for (const p of positions) {
      const mark = quotes[p.symbol]?.price ?? (p.symbol === pane.symbol ? currentBarPrice : null) ?? p.avg_price;
      const sq = p.side === "long" ? p.qty : -p.qty;
      marketVal += sq * mark;
      unrealized += (mark - p.avg_price) * sq;
    }
    for (const o of orders) if (o.status === "filled" && typeof o.realized_pnl === "number") realized += o.realized_pnl;
    const equity = acc.cash + marketVal;
    return { cash: acc.cash, equity, unrealized, realized, totalPct: acc.initial_cash > 0 ? ((equity - acc.initial_cash) / acc.initial_cash) * 100 : 0 };
  }, [paperSnapshot, quotes, pane.symbol, currentBarPrice]);

  const positions = paperSnapshot?.positions ?? [];
  const pendingOrders = (paperSnapshot?.orders ?? []).filter((o) => o.status === "pending");
  const filledHistory = (paperSnapshot?.orders ?? []).filter((o) => o.status !== "pending");
  const upCls = colorScheme === "intl" ? "text-[#26a69a]" : "text-[#ef5350]";
  const downCls = colorScheme === "intl" ? "text-[#ef5350]" : "text-[#26a69a]";

  const submitOrder = async (side: "buy" | "sell") => {
    setErrMsg(null);
    const qty = Number(qtyInput);
    if (!Number.isFinite(qty) || qty <= 0) { setErrMsg("有効な注文数量を入力してください"); return; }
    const limitPrice = orderType === "limit" ? Number(limitInput) : undefined;
    if (orderType === "limit" && (!limitPrice || !Number.isFinite(limitPrice) || limitPrice <= 0)) { setErrMsg("指値注文では有効な指値価格を入力してください"); return; }
    const sl = slInput.trim() ? Number(slInput) : undefined, tp = tpInput.trim() ? Number(tpInput) : undefined;
    try {
      await placePaperOrder({
        symbol: pane.symbol, side, order_type: orderType, qty, limit_price: limitPrice,
        stop_loss: sl && Number.isFinite(sl) && sl > 0 ? sl : undefined,
        take_profit: tp && Number.isFinite(tp) && tp > 0 ? tp : undefined,
        reference_price: orderType === "market" && activeQuotePrice ? activeQuotePrice : undefined,
      });
      setSlInput(""); setTpInput("");
    } catch (e) { setErrMsg(e instanceof Error ? e.message : "注文の発注に失敗しました"); }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-2.5 text-xs overflow-hidden">
      <div className="lg:w-72 shrink-0 border border-[var(--tv-border)] rounded bg-[var(--tv-panel)] p-2.5 flex flex-col gap-2 overflow-y-auto">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-[var(--tv-text)]">ペーパートレード · {pane.symbol}</span>
          <span className="font-mono text-[11px] text-[var(--tv-accent)]">{activeQuotePrice !== null ? `$${formatPrice(activeQuotePrice)}` : "--"}</span>
        </div>
        <div className="grid grid-cols-2 gap-1 p-0.5 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)]">
          <button type="button" onClick={() => setOrderType("market")} className={`py-1 rounded text-[11px] cursor-pointer ${orderType === "market" ? "bg-[var(--tv-accent)] text-white font-medium" : "text-[var(--tv-text-muted)]"}`}>成行 (Market)</button>
          <button type="button" onClick={() => { setOrderType("limit"); if (!limitInput && activeQuotePrice) setLimitInput(activeQuotePrice.toFixed(2)); }} className={`py-1 rounded text-[11px] cursor-pointer ${orderType === "limit" ? "bg-[var(--tv-accent)] text-white font-medium" : "text-[var(--tv-text-muted)]"}`}>指値 (Limit)</button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-[10px] text-[var(--tv-text-muted)]">数量 (株/単位)</label>
            <input type="number" min="0.01" step="any" value={qtyInput} onChange={(e) => setQtyInput(e.target.value)} className="mt-0.5 w-full px-2 py-1.5 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] text-base sm:text-xs font-mono outline-none focus:border-[var(--tv-accent)]" />
          </div>
          <div>
            <label className="text-[10px] text-[var(--tv-text-muted)]">{orderType === "limit" ? "指値価格" : "参考約定価格"}</label>
            <input type="number" step="any" disabled={orderType === "market"} value={orderType === "limit" ? limitInput : activeQuotePrice ? activeQuotePrice.toFixed(2) : ""} onChange={(e) => setLimitInput(e.target.value)} placeholder="成行自動" className="mt-0.5 w-full px-2 py-1.5 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] text-base sm:text-xs font-mono outline-none disabled:opacity-60 focus:border-[var(--tv-accent)]" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {[["損切価格 SL (任意)", slInput, setSlInput, "例: 180.00"], ["利確価格 TP (任意)", tpInput, setTpInput, "例: 210.00"]].map(([lbl, v, setV, ph]) => (
            <div key={lbl as string}>
              <label className="text-[10px] text-[var(--tv-text-muted)]">{lbl as string}</label>
              <input type="number" step="any" value={v as string} onChange={(e) => (setV as (x: string) => void)(e.target.value)} placeholder={ph as string} className="mt-0.5 w-full px-2 py-1.5 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] text-base sm:text-xs font-mono outline-none focus:border-[var(--tv-accent)]" />
            </div>
          ))}
        </div>
        {errMsg && <div className="p-1.5 rounded bg-[#ef5350]/15 text-[#ef5350] text-[11px]">{errMsg}</div>}
        <div className="grid grid-cols-2 gap-2 pt-1">
          <button type="button" disabled={paperLoading} onClick={() => void submitOrder("buy")} className="flex items-center justify-center gap-1 py-2 rounded bg-[#2962ff] text-white font-medium hover:opacity-90 disabled:opacity-50 cursor-pointer"><TrendingUp className="w-3.5 h-3.5" /><span>買い / ロング</span></button>
          <button type="button" disabled={paperLoading} onClick={() => void submitOrder("sell")} className="flex items-center justify-center gap-1 py-2 rounded bg-[#ef5350] text-white font-medium hover:opacity-90 disabled:opacity-50 cursor-pointer"><TrendingDown className="w-3.5 h-3.5" /><span>売り / ショート</span></button>
        </div>
      </div>

      <div className="flex-1 min-w-0 min-h-0 border border-[var(--tv-border)] rounded bg-[var(--tv-panel)] flex flex-col overflow-hidden">
        <div className="px-3 py-2 border-b border-[var(--tv-border)] flex flex-wrap items-center justify-between gap-2 bg-[var(--tv-bg)]/40">
          <div className="flex flex-wrap items-center gap-4 text-[11px]">
            <div>
              <span className="text-[var(--tv-text-muted)] mr-1">総資産:</span>
              <span className="font-mono font-semibold text-[var(--tv-text)]">${formatPrice(summary.equity)}</span>
              <span className={`ml-1 font-mono ${summary.totalPct >= 0 ? upCls : downCls}`}>({summary.totalPct >= 0 ? "+" : ""}{summary.totalPct.toFixed(2)}%)</span>
            </div>
            <div><span className="text-[var(--tv-text-muted)] mr-1">買付余力:</span><span className="font-mono">${formatPrice(summary.cash)}</span></div>
            <div><span className="text-[var(--tv-text-muted)] mr-1">評価損益:</span><span className={`font-mono ${summary.unrealized >= 0 ? upCls : downCls}`}>{summary.unrealized >= 0 ? "+" : ""}${formatPrice(summary.unrealized)}</span></div>
            <div><span className="text-[var(--tv-text-muted)] mr-1">実現損益:</span><span className={`font-mono ${summary.realized >= 0 ? upCls : downCls}`}>{summary.realized >= 0 ? "+" : ""}${formatPrice(summary.realized)}</span></div>
          </div>
          <button type="button" onClick={() => { if (window.confirm("ペーパートレード口座を $100,000 にリセットし、すべての建玉と注文をクリアしますか？")) void resetPaperAccount(100000); }} className="flex items-center gap-1 px-2 py-1 rounded border border-[var(--tv-border)] hover:border-[#ef5350] hover:text-[#ef5350] text-[11px] cursor-pointer"><RotateCcw className="w-3 h-3" /><span>口座リセット</span></button>
        </div>

        <div className="px-2.5 pt-1.5 border-b border-[var(--tv-border)] flex items-center gap-1 text-[11px]">
          {([["positions", `保有建玉 (${positions.length})`], ["orders", `指値注文 (${pendingOrders.length})`], ["history", `約定履歴 (${filledHistory.length})`]] as const).map(([id, lbl]) => (
            <button key={id} type="button" onClick={() => setTab(id)} className={`px-2.5 py-1.5 rounded-t cursor-pointer transition ${tab === id ? "bg-[var(--tv-bg)] text-[var(--tv-accent)] font-medium border border-b-0 border-[var(--tv-border)]" : "text-[var(--tv-text-muted)] hover:text-[var(--tv-text)]"}`}>{lbl}</button>
          ))}
        </div>

        <div className="flex-1 overflow-auto p-2">
          {tab === "positions" && (!positions.length ? (
            <div className="h-full flex items-center justify-center text-[var(--tv-text-muted)]">現在保有中のポジションはありません。左側の注文パネルまたはチャート左上のクイック売買パネルから発注できます。</div>
          ) : (
            <div className="space-y-1.5">
              {positions.map((pos) => {
                const mark = quotes[pos.symbol]?.price ?? (pos.symbol === pane.symbol ? currentBarPrice : null) ?? pos.avg_price;
                const pnl = (mark - pos.avg_price) * (pos.side === "long" ? pos.qty : -pos.qty);
                const pnlPct = pos.avg_price > 0 ? (pnl / (pos.avg_price * pos.qty)) * 100 : 0;
                const ed = editSlTp[pos.symbol] ?? { sl: pos.stop_loss ? String(pos.stop_loss) : "", tp: pos.take_profit ? String(pos.take_profit) : "" };
                return (
                  <div key={pos.id} className="flex flex-wrap items-center justify-between gap-2 p-2 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)] text-[11px]">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <button type="button" onClick={() => setSymbol(pos.symbol)} className="font-bold text-[var(--tv-accent)] hover:underline cursor-pointer">{pos.symbol}</button>
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${pos.side === "long" ? "bg-[#26a69a]/20 text-[#26a69a]" : "bg-[#ef5350]/20 text-[#ef5350]"}`}>{pos.side === "long" ? "買" : "売"} {pos.qty}</span>
                      <span className="font-mono text-[var(--tv-text-muted)]">平均建値 ${formatPrice(pos.avg_price)} → 現在値 ${formatPrice(mark)}</span>
                      <span className={`font-mono font-semibold ${pnl >= 0 ? upCls : downCls}`}>{pnl >= 0 ? "+" : ""}${formatPrice(pnl)} ({pnlPct >= 0 ? "+" : ""}{pnlPct.toFixed(2)}%)</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(["sl", "tp"] as const).map((k) => (
                        <span key={k} className="inline-flex items-center gap-1">
                          <span className="text-[10px] text-[var(--tv-text-muted)]">{k.toUpperCase()}</span>
                          <input type="number" step="any" value={ed[k]} onChange={(e) => setEditSlTp((p) => ({ ...p, [pos.symbol]: { ...ed, [k]: e.target.value } }))} placeholder="-" className="w-16 px-1.5 py-0.5 rounded bg-[var(--tv-panel)] border border-[var(--tv-border)] font-mono outline-none" />
                        </span>
                      ))}
                      <button type="button" onClick={() => { const slV = ed.sl.trim() ? Number(ed.sl) : null, tpV = ed.tp.trim() ? Number(ed.tp) : null; void updatePaperPositionSlTp(pos.symbol, { stop_loss: slV, take_profit: tpV, clear_stop_loss: slV === null, clear_take_profit: tpV === null }); }} className="px-2 py-0.5 rounded border border-[var(--tv-border)] hover:border-[var(--tv-accent)] text-[var(--tv-accent)] cursor-pointer">SL/TP保存</button>
                      <button type="button" onClick={() => void closePaperPosition(pos.symbol, quotes[pos.symbol]?.price ?? (pos.symbol === pane.symbol && currentBarPrice ? currentBarPrice : undefined))} className="px-2 py-0.5 rounded bg-[#ef5350]/20 text-[#ef5350] hover:bg-[#ef5350] hover:text-white cursor-pointer">決済</button>
                    </div>
                  </div>
                );
              })}
            </div>
          ))}

          {tab === "orders" && (!pendingOrders.length ? (
            <div className="h-full flex items-center justify-center text-[var(--tv-text-muted)]">未約定の指値注文はありません</div>
          ) : (
            <div className="space-y-1">
              {pendingOrders.map((o) => (
                <div key={o.id} className="flex items-center justify-between px-2.5 py-1.5 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)] text-[11px]">
                  <div className="flex items-center gap-2">
                    <span className="font-bold">{o.symbol}</span>
                    <span className={o.side === "buy" ? upCls : downCls}>指値{o.side === "buy" ? "買" : "売"} {o.qty}</span>
                    <span className="font-mono">@ ${formatPrice(o.limit_price)}</span>
                    {o.stop_loss && <span className="text-[10px] text-[#ef5350]">SL {o.stop_loss}</span>}
                    {o.take_profit && <span className="text-[10px] text-[#26a69a]">TP {o.take_profit}</span>}
                  </div>
                  <button type="button" onClick={() => void cancelPaperOrder(o.id)} className="flex items-center gap-0.5 px-2 py-0.5 rounded border border-[var(--tv-border)] hover:text-[#ef5350] cursor-pointer"><X className="w-3 h-3" /> 取消</button>
                </div>
              ))}
            </div>
          ))}

          {tab === "history" && (!filledHistory.length ? (
            <div className="h-full flex items-center justify-center text-[var(--tv-text-muted)]">約定履歴はありません</div>
          ) : (
            <div className="space-y-1">
              {filledHistory.map((o) => (
                <div key={o.id} className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)] text-[11px]">
                  <div className="flex items-center gap-2">
                    <span className="text-[var(--tv-text-muted)] font-mono">{formatUnixTime(o.filled_at ?? o.created_at, timezone)}</span>
                    <span className="font-bold">{o.symbol}</span>
                    <span className={o.side === "buy" ? upCls : downCls}>{o.order_type === "limit" ? "指値" : "成行"}{o.side === "buy" ? "買" : "売"} {o.qty}</span>
                    <span className="font-mono">{o.status === "cancelled" ? "取消済" : `約定 $${formatPrice(o.filled_price)}`}</span>
                  </div>
                  {typeof o.realized_pnl === "number" && (
                    <span className={`font-mono font-semibold ${o.realized_pnl >= 0 ? upCls : downCls}`}>決済損益 {o.realized_pnl >= 0 ? "+" : ""}${formatPrice(o.realized_pnl)}</span>
                  )}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
