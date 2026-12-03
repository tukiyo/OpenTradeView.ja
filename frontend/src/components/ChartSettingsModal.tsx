import { RotateCcw, Settings, X } from "lucide-react";
import { useAppStore } from "../store/useAppStore";

export function ChartSettingsModal() {
  const {
    chartSettingsModalOpen,
    chartSettings,
    colorScheme,
    setChartSettingsModalOpen,
    updateChartSettings,
    resetChartSettings,
  } = useAppStore();

  if (!chartSettingsModalOpen) return null;

  const defaultUp = colorScheme === "intl" ? "#26a69a" : "#ef5350";
  const defaultDown = colorScheme === "intl" ? "#ef5350" : "#26a69a";

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 sm:p-4"
      onClick={() => setChartSettingsModalOpen(false)}
    >
      <div
        className="w-full sm:max-w-md max-h-[86dvh] rounded-t-xl sm:rounded-lg border border-[var(--tv-border)] bg-[var(--tv-panel)] shadow-2xl flex flex-col overflow-hidden safe-pb"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-[var(--tv-border)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Settings className="w-4 h-4 text-[var(--tv-accent)]" />
            <span className="font-semibold text-sm">图表高级设置</span>
          </div>
          <button
            type="button"
            onClick={() => setChartSettingsModalOpen(false)}
            className="p-1 text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          {/* 坐标轴模式 */}
          <div className="space-y-2">
            <div className="font-semibold text-[11px] text-[var(--tv-text-muted)]">价格坐标轴</div>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  ["normal", "普通价格"],
                  ["logarithmic", "对数坐标"],
                  ["percentage", "百分比 %"],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => updateChartSettings({ priceScaleMode: mode })}
                  className={`py-2 rounded border cursor-pointer transition ${
                    chartSettings.priceScaleMode === mode
                      ? "bg-[var(--tv-accent)] text-white border-[var(--tv-accent)] font-medium"
                      : "border-[var(--tv-border)] bg-[var(--tv-bg)] text-[var(--tv-text)]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <label className="flex items-center justify-between px-3 py-2 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)] cursor-pointer">
              <span>反转价格坐标轴 (Invert Scale)</span>
              <input
                type="checkbox"
                checked={chartSettings.invertScale}
                onChange={(e) => updateChartSettings({ invertScale: e.target.checked })}
                className="accent-[var(--tv-accent)]"
              />
            </label>
          </div>

          {/* 看盘辅助与快捷下单 */}
          <div className="space-y-2">
            <div className="font-semibold text-[11px] text-[var(--tv-text-muted)]">盘面信息与交易辅助</div>
            <label className="flex items-center justify-between px-3 py-2 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)] cursor-pointer">
              <span>显示 K 线收盘倒计时 (mm:ss)</span>
              <input
                type="checkbox"
                checked={chartSettings.showBarCountdown}
                onChange={(e) => updateChartSettings({ showBarCountdown: e.target.checked })}
                className="accent-[var(--tv-accent)]"
              />
            </label>
            <label className="flex items-center justify-between px-3 py-2 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)] cursor-pointer">
              <span>显示左上角快捷买卖条（纸面交易）</span>
              <input
                type="checkbox"
                checked={chartSettings.showQuickOrderBar}
                onChange={(e) => updateChartSettings({ showQuickOrderBar: e.target.checked })}
                className="accent-[var(--tv-accent)]"
              />
            </label>
          </div>

          {/* 网格与十字线 */}
          <div className="space-y-2">
            <div className="font-semibold text-[11px] text-[var(--tv-text-muted)]">网格线与十字光标</div>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  ["both", "纵横网格"],
                  ["horz", "仅水平线"],
                  ["none", "隐藏网格"],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => updateChartSettings({ gridMode: mode })}
                  className={`py-2 rounded border cursor-pointer transition ${
                    chartSettings.gridMode === mode
                      ? "bg-[var(--tv-accent)] text-white border-[var(--tv-accent)] font-medium"
                      : "border-[var(--tv-border)] bg-[var(--tv-bg)] text-[var(--tv-text)]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  ["dashed", "十字线：虚线"],
                  ["solid", "十字线：实线"],
                ] as const
              ).map(([st, label]) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => updateChartSettings({ crosshairStyle: st })}
                  className={`py-2 rounded border cursor-pointer transition ${
                    chartSettings.crosshairStyle === st
                      ? "bg-[var(--tv-accent)] text-white border-[var(--tv-accent)] font-medium"
                      : "border-[var(--tv-border)] bg-[var(--tv-bg)] text-[var(--tv-text)]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* K 线自定义配色 */}
          <div className="space-y-2">
            <div className="font-semibold text-[11px] text-[var(--tv-text-muted)]">K 线实体与影线配色</div>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex items-center justify-between px-3 py-2 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)]">
                <span>阳线颜色</span>
                <input
                  type="color"
                  value={chartSettings.customUpColor || defaultUp}
                  onChange={(e) => updateChartSettings({ customUpColor: e.target.value })}
                  className="w-8 h-6 bg-transparent cursor-pointer"
                />
              </label>
              <label className="flex items-center justify-between px-3 py-2 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)]">
                <span>阴线颜色</span>
                <input
                  type="color"
                  value={chartSettings.customDownColor || defaultDown}
                  onChange={(e) => updateChartSettings({ customDownColor: e.target.value })}
                  className="w-8 h-6 bg-transparent cursor-pointer"
                />
              </label>
            </div>
          </div>
        </div>

        <div className="px-4 py-3 border-t border-[var(--tv-border)] flex items-center justify-between bg-[var(--tv-bg)]/40">
          <button
            type="button"
            onClick={resetChartSettings}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded border border-[var(--tv-border)] hover:bg-[var(--tv-panel-hover)] text-xs cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>恢复默认</span>
          </button>
          <button
            type="button"
            onClick={() => setChartSettingsModalOpen(false)}
            className="px-4 py-1.5 rounded bg-[var(--tv-accent)] text-white text-xs font-medium cursor-pointer"
          >
            完成
          </button>
        </div>
      </div>
    </div>
  );
}
