import { Eye, EyeOff, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { useActivePane, useAppStore } from "../store/useAppStore";
import type { IndicatorKind } from "../types/market";
import { ModalShell } from "./ui/Primitives";

const ALL_INDICATORS: Array<{ kind: IndicatorKind; title: string; desc: string }> = [
  { kind: "MA", title: "移动平均线 MA", desc: "主图多周期简单均线 (5/10/20/60)" },
  { kind: "EMA", title: "指数移动平均 EMA", desc: "主图指数加权均线 (12/26/200)" },
  { kind: "BOLL", title: "布林带 BOLL", desc: "上中下轨波动率通道 (20, 2)" },
  { kind: "VWAP", title: "成交量加权均价 VWAP", desc: "按交易日重置的机构成本线" },
  { kind: "VOL", title: "成交量 Volume", desc: "独立副图成交量红绿柱" },
  { kind: "MACD", title: "MACD 指数平滑异同", desc: "DIF / DEA 与动能柱 (12,26,9)" },
  { kind: "RSI", title: "相对强弱指标 RSI", desc: "超买超卖震荡指标 (14)" },
  { kind: "KDJ", title: "随机指标 KDJ", desc: "K/D/J 三线随机摆动 (9,3,3)" },
  { kind: "ATR", title: "平均真实波幅 ATR", desc: "波动率度量指标 (14)" },
];

export function IndicatorModal() {
  const pane = useActivePane();
  const { indicatorModalOpen, setIndicatorModalOpen, addIndicator, toggleIndicator, updateIndicatorParams, removeIndicator } = useAppStore(
    useShallow((s) => ({
      indicatorModalOpen: s.indicatorModalOpen, setIndicatorModalOpen: s.setIndicatorModalOpen,
      addIndicator: s.addIndicator, toggleIndicator: s.toggleIndicator,
      updateIndicatorParams: s.updateIndicatorParams, removeIndicator: s.removeIndicator,
    }))
  );
  const [mobileTab, setMobileTab] = useState<"library" | "active">("library");
  if (!indicatorModalOpen) return null;

  return (
    <ModalShell onClose={() => setIndicatorModalOpen(false)} maxWidth="max-w-2xl" title="技术指标库与参数设置">
      <div className="flex md:hidden items-center gap-1 p-2 border-b border-[var(--tv-border)] bg-[var(--tv-bg)]/40 text-xs">
        {([["library", "添加指标"], ["active", `已启用 (${pane.indicators.length})`]] as const).map(([id, lbl]) => (
          <button key={id} onClick={() => setMobileTab(id)} className={`flex-1 py-1.5 rounded cursor-pointer ${mobileTab === id ? "bg-[var(--tv-accent)] text-white font-medium" : "text-[var(--tv-text-muted)]"}`}>{lbl}</button>
        ))}
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[var(--tv-border)]">
        <div className={`${mobileTab === "library" ? "block" : "hidden"} md:block p-3 space-y-1.5`}>
          <div className="text-[11px] font-semibold text-[var(--tv-text-muted)] mb-2">点击添加到图表</div>
          {ALL_INDICATORS.map((it) => (
            <button key={it.kind} onClick={() => addIndicator(it.kind)} className="w-full text-left p-2 rounded hover:bg-[var(--tv-panel-hover)] flex items-center justify-between cursor-pointer transition">
              <div><div className="text-xs font-medium text-[var(--tv-text)]">{it.title}</div><div className="text-[11px] text-[var(--tv-text-muted)]">{it.desc}</div></div>
              <Plus className="w-4 h-4 text-[var(--tv-accent)] shrink-0" />
            </button>
          ))}
        </div>
        <div className={`${mobileTab === "active" ? "block" : "hidden"} md:block p-3 space-y-2.5`}>
          <div className="text-[11px] font-semibold text-[var(--tv-text-muted)]">当前图表面板指标</div>
          {!pane.indicators.length && <div className="text-xs text-[var(--tv-text-muted)] py-8 text-center">暂未启用任何技术指标</div>}
          {pane.indicators.map((ind) => (
            <div key={ind.id} className="p-2.5 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)]/50 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--tv-text)]">{ind.name}</span>
                <div className="flex items-center gap-1">
                  <button onClick={() => toggleIndicator(ind.id)} className="p-1 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] cursor-pointer" title={ind.visible ? "隐藏" : "显示"}>{ind.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}</button>
                  <button onClick={() => removeIndicator(ind.id)} className="p-1 rounded hover:bg-[var(--tv-panel-hover)] text-[#ef5350] cursor-pointer" title="移除指标"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              </div>
              {Object.keys(ind.params).length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {Object.entries(ind.params).map(([k, v]) => (
                    <label key={k} className="flex items-center gap-1 text-[11px] text-[var(--tv-text-muted)]">
                      <span>{k}:</span>
                      <input type="number" min={1} max={500} value={v} onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n) && n >= 1) updateIndicatorParams(ind.id, { [k]: n }); }} className="w-14 px-1.5 py-0.5 rounded bg-[var(--tv-panel)] border border-[var(--tv-border)] text-[var(--tv-text)] outline-none" />
                    </label>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </ModalShell>
  );
}
