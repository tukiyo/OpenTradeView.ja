import { Eye, EyeOff, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import { useActivePane, useAppStore } from "../store/useAppStore";
import type { IndicatorKind } from "../types/market";

const ALL_INDICATORS: Array<{ kind: IndicatorKind; title: string; desc: string; group: string }> = [
  { kind: "MA", title: "移动平均线 MA", desc: "主图多周期简单均线 (5/10/20/60)", group: "主图叠加" },
  { kind: "EMA", title: "指数移动平均 EMA", desc: "主图指数加权均线 (12/26/200)", group: "主图叠加" },
  { kind: "BOLL", title: "布林带 BOLL", desc: "上中下轨波动率通道 (20, 2)", group: "主图叠加" },
  { kind: "VWAP", title: "成交量加权均价 VWAP", desc: "按交易日重置的机构成本线", group: "主图叠加" },
  { kind: "VOL", title: "成交量 Volume", desc: "独立副图成交量红绿柱", group: "副图震荡/量能" },
  { kind: "MACD", title: "MACD 指数平滑异同", desc: "DIF / DEA 与动能柱 (12,26,9)", group: "副图震荡/量能" },
  { kind: "RSI", title: "相对强弱指标 RSI", desc: "超买超卖震荡指标 (14)", group: "副图震荡/量能" },
  { kind: "KDJ", title: "随机指标 KDJ", desc: "K/D/J 三线随机摆动 (9,3,3)", group: "副图震荡/量能" },
  { kind: "ATR", title: "平均真实波幅 ATR", desc: "波动率度量指标 (14)", group: "副图震荡/量能" },
];

export function IndicatorModal() {
  const pane = useActivePane();
  const {
    indicatorModalOpen,
    setIndicatorModalOpen,
    addIndicator,
    toggleIndicator,
    updateIndicatorParams,
    removeIndicator,
  } = useAppStore();
  const indicators = pane.indicators;
  const [mobileTab, setMobileTab] = useState<"library" | "active">("library");

  if (!indicatorModalOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/60"
      onClick={() => setIndicatorModalOpen(false)}
    >
      <div
        className="w-full max-w-2xl max-h-[85dvh] flex flex-col rounded-lg border border-[var(--tv-border)] bg-[var(--tv-panel)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--tv-border)] shrink-0">
          <span className="text-sm font-semibold text-[var(--tv-text)]">技术指标库与参数设置</span>
          <button
            onClick={() => setIndicatorModalOpen(false)}
            aria-label="关闭指标弹窗"
            className="p-1.5 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 手机端页签切换 */}
        <div className="flex md:hidden items-center gap-1 p-2 border-b border-[var(--tv-border)] bg-[var(--tv-bg)]/40 text-xs shrink-0">
          <button
            onClick={() => setMobileTab("library")}
            className={`flex-1 py-1.5 rounded cursor-pointer ${
              mobileTab === "library"
                ? "bg-[var(--tv-accent)] text-white font-medium"
                : "text-[var(--tv-text-muted)]"
            }`}
          >
            添加指标
          </button>
          <button
            onClick={() => setMobileTab("active")}
            className={`flex-1 py-1.5 rounded cursor-pointer ${
              mobileTab === "active"
                ? "bg-[var(--tv-accent)] text-white font-medium"
                : "text-[var(--tv-text-muted)]"
            }`}
          >
            已启用 ({indicators.length})
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[var(--tv-border)] flex-1 min-h-0 overflow-y-auto">
          {/* 左栏：内置指标库 */}
          <div className={`${mobileTab === "library" ? "block" : "hidden"} md:block p-3 space-y-1.5`}>
            <div className="text-[11px] font-semibold text-[var(--tv-text-muted)] mb-2">点击添加到图表</div>
            {ALL_INDICATORS.map((item) => (
              <button
                key={item.kind}
                onClick={() => addIndicator(item.kind)}
                className="w-full text-left p-2 rounded hover:bg-[var(--tv-panel-hover)] flex items-center justify-between cursor-pointer transition"
              >
                <div>
                  <div className="text-xs font-medium text-[var(--tv-text)]">{item.title}</div>
                  <div className="text-[11px] text-[var(--tv-text-muted)]">{item.desc}</div>
                </div>
                <Plus className="w-4 h-4 text-[var(--tv-accent)] shrink-0" />
              </button>
            ))}
          </div>

          {/* 右栏：已启用指标参数调整 */}
          <div className={`${mobileTab === "active" ? "block" : "hidden"} md:block p-3 space-y-2.5`}>
            <div className="text-[11px] font-semibold text-[var(--tv-text-muted)]">当前图表面板指标</div>
            {indicators.length === 0 && (
              <div className="text-xs text-[var(--tv-text-muted)] py-8 text-center">暂未启用任何技术指标</div>
            )}
            {indicators.map((ind) => (
              <div key={ind.id} className="p-2.5 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)]/50 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--tv-text)]">{ind.name}</span>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => toggleIndicator(ind.id)}
                      className="p-1 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] cursor-pointer"
                      title={ind.visible ? "隐藏" : "显示"}
                    >
                      {ind.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      onClick={() => removeIndicator(ind.id)}
                      className="p-1 rounded hover:bg-[var(--tv-panel-hover)] text-[#ef5350] cursor-pointer"
                      title="移除指标"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {Object.keys(ind.params).length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(ind.params).map(([key, val]) => (
                      <label key={key} className="flex items-center gap-1 text-[11px] text-[var(--tv-text-muted)]">
                        <span>{key}:</span>
                        <input
                          type="number"
                          min={1}
                          max={500}
                          value={val}
                          onChange={(e) => {
                            const num = Number(e.target.value);
                            if (Number.isFinite(num) && num >= 1) {
                              updateIndicatorParams(ind.id, { [key]: num });
                            }
                          }}
                          className="w-14 px-1.5 py-0.5 rounded bg-[var(--tv-panel)] border border-[var(--tv-border)] text-[var(--tv-text)] outline-none"
                        />
                      </label>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
