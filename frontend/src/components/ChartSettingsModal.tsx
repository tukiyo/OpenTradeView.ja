import { RotateCcw, Settings } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { useAppStore } from "../store/useAppStore";
import { ModalShell } from "./ui/Primitives";

export function ChartSettingsModal() {
  const { chartSettingsModalOpen, chartSettings, colorScheme, setChartSettingsModalOpen, updateChartSettings, resetChartSettings } = useAppStore(
    useShallow((s) => ({
      chartSettingsModalOpen: s.chartSettingsModalOpen, chartSettings: s.chartSettings, colorScheme: s.colorScheme,
      setChartSettingsModalOpen: s.setChartSettingsModalOpen, updateChartSettings: s.updateChartSettings, resetChartSettings: s.resetChartSettings,
    }))
  );
  if (!chartSettingsModalOpen) return null;

  const defaultUp = colorScheme === "intl" ? "#26a69a" : "#ef5350";
  const defaultDown = colorScheme === "intl" ? "#ef5350" : "#26a69a";
  const btn = (active: boolean) => `py-2 rounded border cursor-pointer transition ${active ? "bg-[var(--tv-accent)] text-white border-[var(--tv-accent)] font-medium" : "border-[var(--tv-border)] bg-[var(--tv-bg)] text-[var(--tv-text)]"}`;

  return (
    <ModalShell
      onClose={() => setChartSettingsModalOpen(false)}
      maxWidth="max-w-md"
      title={<><Settings className="w-4 h-4 text-[var(--tv-accent)]" /><span>图表高级设置</span></>}
      footer={
        <div className="flex items-center justify-between text-xs">
          <button type="button" onClick={resetChartSettings} className="flex items-center gap-1 px-2.5 py-1.5 rounded border border-[var(--tv-border)] hover:bg-[var(--tv-panel-hover)] cursor-pointer"><RotateCcw className="w-3.5 h-3.5" /><span>恢复默认</span></button>
          <button type="button" onClick={() => setChartSettingsModalOpen(false)} className="px-4 py-1.5 rounded bg-[var(--tv-accent)] text-white font-medium cursor-pointer">完成</button>
        </div>
      }
    >
      <div className="p-4 space-y-4 text-xs">
        <div className="space-y-2">
          <div className="font-semibold text-[11px] text-[var(--tv-text-muted)]">价格坐标轴</div>
          <div className="grid grid-cols-3 gap-1.5">
            {([["normal", "普通价格"], ["logarithmic", "对数坐标"], ["percentage", "百分比 %"]] as const).map(([m, lbl]) => (
              <button key={m} type="button" onClick={() => updateChartSettings({ priceScaleMode: m })} className={btn(chartSettings.priceScaleMode === m)}>{lbl}</button>
            ))}
          </div>
          <label className="flex items-center justify-between px-3 py-2 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)] cursor-pointer">
            <span>反转价格坐标轴 (Invert Scale)</span>
            <input type="checkbox" checked={chartSettings.invertScale} onChange={(e) => updateChartSettings({ invertScale: e.target.checked })} className="accent-[var(--tv-accent)]" />
          </label>
        </div>

        <div className="space-y-2">
          <div className="font-semibold text-[11px] text-[var(--tv-text-muted)]">盘面信息与交易辅助</div>
          {([["showBarCountdown", "显示 K 线收盘倒计时 (mm:ss)"], ["showQuickOrderBar", "显示左上角快捷买卖条（纸面交易）"]] as const).map(([k, lbl]) => (
            <label key={k} className="flex items-center justify-between px-3 py-2 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)] cursor-pointer">
              <span>{lbl}</span>
              <input type="checkbox" checked={chartSettings[k]} onChange={(e) => updateChartSettings({ [k]: e.target.checked })} className="accent-[var(--tv-accent)]" />
            </label>
          ))}
        </div>

        <div className="space-y-2">
          <div className="font-semibold text-[11px] text-[var(--tv-text-muted)]">网格线与十字光标</div>
          <div className="grid grid-cols-3 gap-1.5">
            {([["both", "纵横网格"], ["horz", "仅水平线"], ["none", "隐藏网格"]] as const).map(([m, lbl]) => (
              <button key={m} type="button" onClick={() => updateChartSettings({ gridMode: m })} className={btn(chartSettings.gridMode === m)}>{lbl}</button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {([["dashed", "十字线：虚线"], ["solid", "十字线：实线"]] as const).map(([st, lbl]) => (
              <button key={st} type="button" onClick={() => updateChartSettings({ crosshairStyle: st })} className={btn(chartSettings.crosshairStyle === st)}>{lbl}</button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <div className="font-semibold text-[11px] text-[var(--tv-text-muted)]">K 线实体与影线配色</div>
          <div className="grid grid-cols-2 gap-2">
            {([["阳线颜色", "customUpColor", defaultUp], ["阴线颜色", "customDownColor", defaultDown]] as const).map(([lbl, key, def]) => (
              <label key={key} className="flex items-center justify-between px-3 py-2 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)]">
                <span>{lbl}</span>
                <input type="color" value={chartSettings[key] || def} onChange={(e) => updateChartSettings({ [key]: e.target.value })} className="w-8 h-6 bg-transparent cursor-pointer" />
              </label>
            ))}
          </div>
        </div>
      </div>
    </ModalShell>
  );
}
