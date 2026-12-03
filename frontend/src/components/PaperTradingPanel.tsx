import { RotateCcw, TrendingDown, TrendingUp, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useActivePane, useAppStore } from "../store/useAppStore";
import { formatPrice, formatUnixTime } from "../utils/time";

export function PaperTradingPanel() {
  const pane = useActivePane();
  const {
    paperSnapshot,
    paperLoading,
    quotes,
    timezone,
    colorScheme,
    loadPaperAccount,
    placePaperOrder,
    cancelPaperOrder,
    closePaperPosition,
    updatePaperPositionSlTp,
    resetPaperAccount,
    setSymbol,
  } = useAppStore();

  const [tab, setTab] = useState<"positions" | "orders" | "history">("positions");
  const [orderType, setOrderType] = useState<"market" | "limit">("market");
  const [qtyInput, setQtyInput] = useState("10");
  const [limitInput, setLimitInput] = useState("");
  const [slInput, setSlInput] = useState("");
  const [tpInput, setTpInput] = useState("");
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [editingSlTp, setEditingSlTp] = useState<Record<string, { sl: string; tp: string }>>({});

  useEffect(() => {
    if (!paperSnapshot) {
      void loadPaperAccount();
    }
  }, [paperSnapshot, loadPaperAccount]);

  const currentBarPrice = pane.bars.length > 0 ? pane.bars[pane.bars.length - 1].close : null;
  const activeQuotePrice = quotes[pane.symbol]?.price ?? currentBarPrice;

  const summary = useMemo(() => {
    const acc = paperSnapshot?.account;
    const positions = paperSnapshot?.positions ?? [];
    const orders = paperSnapshot?.orders ?? [];
    if (!acc) {
      return { cash: 100000, equity: 100000, unrealized: 0, realized: 0, totalPct: 0 };
    }

    let marketVal = 0;
    let unrealized = 0;
    for (const pos of positions) {
      const mark = quotes[pos.symbol]?.price ?? (pos.symbol === pane.symbol ? currentBarPrice : null) ?? pos.avg_price;
      const signedQty = pos.side === "long" ? pos.qty : -pos.qty;
      marketVal += signedQty * mark;
      unrealized += (mark - pos.avg_price) * signedQty;
    }

    let realized = 0;
    for (const ord of orders) {
      if (ord.status === "filled" && typeof ord.realized_pnl === "number") {
        realized += ord.realized_pnl;
      }
    }

    const equity = acc.cash + marketVal;
    const totalPct = acc.initial_cash > 0 ? ((equity - acc.initial_cash) / acc.initial_cash) * 100 : 0;
    return { cash: acc.cash, equity, unrealized, realized, totalPct };
  }, [paperSnapshot, quotes, pane.symbol, currentBarPrice]);

  const positions = paperSnapshot?.positions ?? [];
  const pendingOrders = (paperSnapshot?.orders ?? []).filter((o) => o.status === "pending");
  const filledHistory = (paperSnapshot?.orders ?? []).filter((o) => o.status !== "pending");

  const upCls = colorScheme === "intl" ? "text-[#26a69a]" : "text-[#ef5350]";
  const downCls = colorScheme === "intl" ? "text-[#ef5350]" : "text-[#26a69a]";

  const submitOrder = async (side: "buy" | "sell") => {
    setErrMsg(null);
    const qty = Number(qtyInput);
    if (!Number.isFinite(qty) || qty <= 0) {
      setErrMsg("请输入有效的下单数量");
      return;
    }
    const limitPrice = orderType === "limit" ? Number(limitInput) : undefined;
    if (orderType === "limit" && (!limitPrice || !Number.isFinite(limitPrice) || limitPrice <= 0)) {
      setErrMsg("限价单必须输入有效的限价价格");
      return;
    }
    const sl = slInput.trim() ? Number(slInput) : undefined;
    const tp = tpInput.trim() ? Number(tpInput) : undefined;

    try {
      await placePaperOrder({
        symbol: pane.symbol,
        side,
        order_type: orderType,
        qty,
        limit_price: limitPrice,
        stop_loss: sl && Number.isFinite(sl) && sl > 0 ? sl : undefined,
        take_profit: tp && Number.isFinite(tp) && tp > 0 ? tp : undefined,
        reference_price: orderType === "market" && activeQuotePrice ? activeQuotePrice : undefined,
      });
      setSlInput("");
      setTpInput("");
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "下单失败");
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-2.5 text-xs overflow-hidden">
      {/* 左侧下单工作台 */}
      <div className="lg:w-72 shrink-0 border border-[var(--tv-border)] rounded bg-[var(--tv-panel)] p-2.5 flex flex-col gap-2 overflow-y-auto">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-[var(--tv-text)]">实时纸面交易 · {pane.symbol}</span>
          <span className="font-mono text-[11px] text-[var(--tv-accent)]">
            {activeQuotePrice !== null ? `$${formatPrice(activeQuotePrice)}` : "--"}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1 p-0.5 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)]">
          <button
            type="button"
            onClick={() => setOrderType("market")}
            className={`py-1 rounded text-[11px] cursor-pointer ${
              orderType === "market" ? "bg-[var(--tv-accent)] text-white font-medium" : "text-[var(--tv-text-muted)]"
            }`}
          >
            市价单 (Market)
          </button>
          <button
            type="button"
            onClick={() => {
              setOrderType("limit");
              if (!limitInput && activeQuotePrice) setLimitInput(activeQuotePrice.toFixed(2));
            }}
            className={`py-1 rounded text-[11px] cursor-pointer ${
              orderType === "limit" ? "bg-[var(--tv-accent)] text-white font-medium" : "text-[var(--tv-text-muted)]"
            }`}
          >
            限价单 (Limit)
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-[10px] text-[var(--tv-text-muted)]">数量 (股/份)</label>
            <input
              type="number"
              min="0.01"
              step="any"
              value={qtyInput}
              onChange={(e) => setQtyInput(e.target.value)}
              className="mt-0.5 w-full px-2 py-1.5 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] text-base sm:text-xs font-mono outline-none focus:border-[var(--tv-accent)]"
            />
          </div>
          <div>
            <label className="text-[10px] text-[var(--tv-text-muted)]">
              {orderType === "limit" ? "限价" : "成交参考价"}
            </label>
            <input
              type="number"
              step="any"
              disabled={orderType === "market"}
              value={orderType === "limit" ? limitInput : activeQuotePrice ? activeQuotePrice.toFixed(2) : ""}
              onChange={(e) => setLimitInput(e.target.value)}
              placeholder="市价自动"
              className="mt-0.5 w-full px-2 py-1.5 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] text-base sm:text-xs font-mono outline-none disabled:opacity-60 focus:border-[var(--tv-accent)]"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-[10px] text-[var(--tv-text-muted)]">止损价 SL (可选)</label>
            <input
              type="number"
              step="any"
              value={slInput}
              onChange={(e) => setSlInput(e.target.value)}
              placeholder="如 180.00"
              className="mt-0.5 w-full px-2 py-1.5 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] text-base sm:text-xs font-mono outline-none focus:border-[var(--tv-accent)]"
            />
          </div>
          <div>
            <label className="text-[10px] text-[var(--tv-text-muted)]">止盈价 TP (可选)</label>
            <input
              type="number"
              step="any"
              value={tpInput}
              onChange={(e) => setTpInput(e.target.value)}
              placeholder="如 210.00"
              className="mt-0.5 w-full px-2 py-1.5 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] text-base sm:text-xs font-mono outline-none focus:border-[var(--tv-accent)]"
            />
          </div>
        </div>

        {errMsg && <div className="p-1.5 rounded bg-[#ef5350]/15 text-[#ef5350] text-[11px]">{errMsg}</div>}

        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            disabled={paperLoading}
            onClick={() => void submitOrder("buy")}
            className="flex items-center justify-center gap-1 py-2 rounded bg-[#2962ff] text-white font-medium hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>买入 / 做多</span>
          </button>
          <button
            type="button"
            disabled={paperLoading}
            onClick={() => void submitOrder("sell")}
            className="flex items-center justify-center gap-1 py-2 rounded bg-[#ef5350] text-white font-medium hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            <TrendingDown className="w-3.5 h-3.5" />
            <span>卖出 / 做空</span>
          </button>
        </div>
      </div>

      {/* 右侧账户净值概览与持仓/挂单/成交列表 */}
      <div className="flex-1 min-w-0 min-h-0 border border-[var(--tv-border)] rounded bg-[var(--tv-panel)] flex flex-col overflow-hidden">
        <div className="px-3 py-2 border-b border-[var(--tv-border)] flex flex-wrap items-center justify-between gap-2 bg-[var(--tv-bg)]/40">
          <div className="flex flex-wrap items-center gap-4 text-[11px]">
            <div>
              <span className="text-[var(--tv-text-muted)] mr-1">总权益:</span>
              <span className="font-mono font-semibold text-[var(--tv-text)]">${formatPrice(summary.equity)}</span>
              <span className={`ml-1 font-mono ${summary.totalPct >= 0 ? upCls : downCls}`}>
                ({summary.totalPct >= 0 ? "+" : ""}
                {summary.totalPct.toFixed(2)}%)
              </span>
            </div>
            <div>
              <span className="text-[var(--tv-text-muted)] mr-1">可用现金:</span>
              <span className="font-mono">${formatPrice(summary.cash)}</span>
            </div>
            <div>
              <span className="text-[var(--tv-text-muted)] mr-1">浮盈:</span>
              <span className={`font-mono ${summary.unrealized >= 0 ? upCls : downCls}`}>
                {summary.unrealized >= 0 ? "+" : ""}
                ${formatPrice(summary.unrealized)}
              </span>
            </div>
            <div>
              <span className="text-[var(--tv-text-muted)] mr-1">已实现:</span>
              <span className={`font-mono ${summary.realized >= 0 ? upCls : downCls}`}>
                {summary.realized >= 0 ? "+" : ""}
                ${formatPrice(summary.realized)}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              if (window.confirm("确定重置纸面模拟账户为 $100,000 并清空持仓与订单？")) {
                void resetPaperAccount(100000);
              }
            }}
            className="flex items-center gap-1 px-2 py-1 rounded border border-[var(--tv-border)] hover:border-[#ef5350] hover:text-[#ef5350] text-[11px] cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>重置账户</span>
          </button>
        </div>

        <div className="px-2.5 pt-1.5 border-b border-[var(--tv-border)] flex items-center gap-1 text-[11px]">
          {(
            [
              ["positions", `当前持仓 (${positions.length})`],
              ["orders", `限价挂单 (${pendingOrders.length})`],
              ["history", `成交流水 (${filledHistory.length})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-2.5 py-1.5 rounded-t cursor-pointer transition ${
                tab === id
                  ? "bg-[var(--tv-bg)] text-[var(--tv-accent)] font-medium border border-b-0 border-[var(--tv-border)]"
                  : "text-[var(--tv-text-muted)] hover:text-[var(--tv-text)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-auto p-2">
          {tab === "positions" && (
            positions.length === 0 ? (
              <div className="h-full flex items-center justify-center text-[var(--tv-text-muted)]">
                暂无模拟持仓。可通过左侧下单表单或主图左上角快捷买卖条一键开仓。
              </div>
            ) : (
              <div className="space-y-1.5">
                {positions.map((pos) => {
                  const mark =
                    quotes[pos.symbol]?.price ??
                    (pos.symbol === pane.symbol ? currentBarPrice : null) ??
                    pos.avg_price;
                  const signedQty = pos.side === "long" ? pos.qty : -pos.qty;
                  const pnl = (mark - pos.avg_price) * signedQty;
                  const pnlPct = pos.avg_price > 0 ? (pnl / (pos.avg_price * pos.qty)) * 100 : 0;
                  const editState = editingSlTp[pos.symbol] ?? {
                    sl: pos.stop_loss ? String(pos.stop_loss) : "",
                    tp: pos.take_profit ? String(pos.take_profit) : "",
                  };

                  return (
                    <div
                      key={pos.id}
                      className="flex flex-wrap items-center justify-between gap-2 p-2 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)] text-[11px]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <button
                          type="button"
                          onClick={() => setSymbol(pos.symbol)}
                          className="font-bold text-[var(--tv-accent)] hover:underline cursor-pointer"
                        >
                          {pos.symbol}
                        </button>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                            pos.side === "long" ? "bg-[#26a69a]/20 text-[#26a69a]" : "bg-[#ef5350]/20 text-[#ef5350]"
                          }`}
                        >
                          {pos.side === "long" ? "多" : "空"} {pos.qty}
                        </span>
                        <span className="font-mono text-[var(--tv-text-muted)]">
                          均价 ${formatPrice(pos.avg_price)} → 现价 ${formatPrice(mark)}
                        </span>
                        <span className={`font-mono font-semibold ${pnl >= 0 ? upCls : downCls}`}>
                          {pnl >= 0 ? "+" : ""}
                          ${formatPrice(pnl)} ({pnlPct >= 0 ? "+" : ""}
                          {pnlPct.toFixed(2)}%)
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] text-[var(--tv-text-muted)]">SL</span>
                        <input
                          type="number"
                          step="any"
                          value={editState.sl}
                          onChange={(e) =>
                            setEditingSlTp((prev) => ({
                              ...prev,
                              [pos.symbol]: { ...editState, sl: e.target.value },
                            }))
                          }
                          placeholder="-"
                          className="w-16 px-1.5 py-0.5 rounded bg-[var(--tv-panel)] border border-[var(--tv-border)] font-mono outline-none"
                        />
                        <span className="text-[10px] text-[var(--tv-text-muted)]">TP</span>
                        <input
                          type="number"
                          step="any"
                          value={editState.tp}
                          onChange={(e) =>
                            setEditingSlTp((prev) => ({
                              ...prev,
                              [pos.symbol]: { ...editState, tp: e.target.value },
                            }))
                          }
                          placeholder="-"
                          className="w-16 px-1.5 py-0.5 rounded bg-[var(--tv-panel)] border border-[var(--tv-border)] font-mono outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const slVal = editState.sl.trim() ? Number(editState.sl) : null;
                            const tpVal = editState.tp.trim() ? Number(editState.tp) : null;
                            void updatePaperPositionSlTp(pos.symbol, {
                              stop_loss: slVal,
                              take_profit: tpVal,
                              clear_stop_loss: slVal === null,
                              clear_take_profit: tpVal === null,
                            });
                          }}
                          className="px-2 py-0.5 rounded border border-[var(--tv-border)] hover:border-[var(--tv-accent)] text-[var(--tv-accent)] cursor-pointer"
                        >
                          保存SL/TP
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void closePaperPosition(
                              pos.symbol,
                              quotes[pos.symbol]?.price ?? (pos.symbol === pane.symbol && currentBarPrice ? currentBarPrice : undefined)
                            )
                          }
                          className="px-2 py-0.5 rounded bg-[#ef5350]/20 text-[#ef5350] hover:bg-[#ef5350] hover:text-white cursor-pointer"
                        >
                          平仓
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          )}

          {tab === "orders" && (
            pendingOrders.length === 0 ? (
              <div className="h-full flex items-center justify-center text-[var(--tv-text-muted)]">暂无待成交限价委托</div>
            ) : (
              <div className="space-y-1">
                {pendingOrders.map((ord) => (
                  <div
                    key={ord.id}
                    className="flex items-center justify-between px-2.5 py-1.5 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)] text-[11px]"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-bold">{ord.symbol}</span>
                      <span className={ord.side === "buy" ? upCls : downCls}>
                        限价{ord.side === "buy" ? "买" : "卖"} {ord.qty}
                      </span>
                      <span className="font-mono">@ ${formatPrice(ord.limit_price)}</span>
                      {ord.stop_loss && <span className="text-[10px] text-[#ef5350]">SL {ord.stop_loss}</span>}
                      {ord.take_profit && <span className="text-[10px] text-[#26a69a]">TP {ord.take_profit}</span>}
                    </div>
                    <button
                      type="button"
                      onClick={() => void cancelPaperOrder(ord.id)}
                      className="flex items-center gap-0.5 px-2 py-0.5 rounded border border-[var(--tv-border)] hover:text-[#ef5350] cursor-pointer"
                    >
                      <X className="w-3 h-3" /> 撤单
                    </button>
                  </div>
                ))}
              </div>
            )
          )}

          {tab === "history" && (
            filledHistory.length === 0 ? (
              <div className="h-full flex items-center justify-center text-[var(--tv-text-muted)]">暂无成交历史记录</div>
            ) : (
              <div className="space-y-1">
                {filledHistory.map((ord) => (
                  <div
                    key={ord.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)] text-[11px]"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-[var(--tv-text-muted)] font-mono">
                        {formatUnixTime(ord.filled_at ?? ord.created_at, timezone)}
                      </span>
                      <span className="font-bold">{ord.symbol}</span>
                      <span className={ord.side === "buy" ? upCls : downCls}>
                        {ord.order_type === "limit" ? "限价" : "市价"}
                        {ord.side === "buy" ? "买" : "卖"} {ord.qty}
                      </span>
                      <span className="font-mono">
                        {ord.status === "cancelled" ? "已撤单" : `成交 $${formatPrice(ord.filled_price)}`}
                      </span>
                    </div>
                    {typeof ord.realized_pnl === "number" && (
                      <span className={`font-mono font-semibold ${ord.realized_pnl >= 0 ? upCls : downCls}`}>
                        平仓盈亏 {ord.realized_pnl >= 0 ? "+" : ""}${formatPrice(ord.realized_pnl)}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
}
