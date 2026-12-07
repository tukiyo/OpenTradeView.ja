import { RotateCcw, Settings } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { DEFAULT_CANDLE_DOWN_COLOR, DEFAULT_CANDLE_UP_COLOR } from "../store/storage";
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

  const defaultUp = colorScheme === "intl" ? DEFAULT_CANDLE_UP_COLOR : DEFAULT_CANDLE_DOWN_COLOR;
  const defaultDown = colorScheme === "intl" ? DEFAULT_CANDLE_DOWN_COLOR : DEFAULT_CANDLE_UP_COLOR;
  const btn = (active: boolean) => `py-2 rounded border cursor-pointer transition ${active ? "bg-[var(--tv-accent)] text-white border-[var(--tv-accent)] font-medium" : "border-[var(--tv-border)] bg-[var(--tv-bg)] text-[var(--tv-text)]"}`;

  return (
    <ModalShell
      onClose={() => setChartSettingsModalOpen(false)}
      maxWidth="max-w-md"
      title={<><Settings className="w-4 h-4 text-[var(--tv-accent)]" /><span>チャート詳細設定</span></>}
      footer={
        <div className="flex items-center justify-between text-xs">
          <button type="button" onClick={resetChartSettings} className="flex items-center gap-1 px-2.5 py-1.5 rounded border border-[var(--tv-border)] hover:bg-[var(--tv-panel-hover)] cursor-pointer"><RotateCcw className="w-3.5 h-3.5" /><span>デフォルトに戻す</span></button>
          <button type="button" onClick={() => setChartSettingsModalOpen(false)} className="px-4 py-1.5 rounded bg-[var(--tv-accent)] text-white font-medium cursor-pointer">完了</button>
        </div>
      }
    >
      <div className="p-4 space-y-4 text-xs">
        <div className="space-y-2">
          <div className="font-semibold text-[11px] text-[var(--tv-text-muted)]">価格スケール</div>
          <div className="grid grid-cols-3 gap-1.5">
            {([["normal", "通常スケール"], ["logarithmic", "対数スケール"], ["percentage", "パーセント %"]] as const).map(([m, lbl]) => (
              <button key={m} type="button" onClick={() => updateChartSettings({ priceScaleMode: m })} className={btn(chartSettings.priceScaleMode === m)}>{lbl}</button>
            ))}
          </div>
          <label className="flex items-center justify-between px-3 py-2 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)] cursor-pointer">
            <span>価格スケールを反転 (Invert Scale)</span>
            <input type="checkbox" checked={chartSettings.invertScale} onChange={(e) => updateChartSettings({ invertScale: e.target.checked })} className="accent-[var(--tv-accent)]" />
          </label>
        </div>

        <div className="space-y-2">
          <div className="font-semibold text-[11px] text-[var(--tv-text-muted)]">チャート表示・トレード補助</div>
          {([["showBarCountdown", "バーの確定カウントダウンを表示 (mm:ss)"], ["showQuickOrderBar", "左上にクイック売買パネルを表示（ペーパートレード）"]] as const).map(([k, lbl]) => (
            <label key={k} className="flex items-center justify-between px-3 py-2 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)] cursor-pointer">
              <span>{lbl}</span>
              <input type="checkbox" checked={chartSettings[k]} onChange={(e) => updateChartSettings({ [k]: e.target.checked })} className="accent-[var(--tv-accent)]" />
            </label>
          ))}
        </div>

        <div className="space-y-2">
          <div className="font-semibold text-[11px] text-[var(--tv-text-muted)]">グリッド線・クロスヘア</div>
          <div className="grid grid-cols-3 gap-1.5">
            {([["both", "縦横グリッド"], ["horz", "水平線のみ"], ["none", "非表示"]] as const).map(([m, lbl]) => (
              <button key={m} type="button" onClick={() => updateChartSettings({ gridMode: m })} className={btn(chartSettings.gridMode === m)}>{lbl}</button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {([["dashed", "クロスヘア：破線"], ["solid", "クロスヘア：実線"]] as const).map(([st, lbl]) => (
              <button key={st} type="button" onClick={() => updateChartSettings({ crosshairStyle: st })} className={btn(chartSettings.crosshairStyle === st)}>{lbl}</button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <div className="font-semibold text-[11px] text-[var(--tv-text-muted)]">ローソク足（実体・ヒゲ）の配色</div>
          <div className="grid grid-cols-2 gap-2">
            {([["陽線カラー", "customUpColor", defaultUp], ["陰線カラー", "customDownColor", defaultDown]] as const).map(([lbl, key, def]) => (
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
