import { RotateCcw, Settings, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useAppStore } from "../store/useAppStore";
import type { PineInputMeta } from "../types/market";
import {
  localizePineGroup,
  localizePineInput,
  localizePineOption,
  localizePineScriptTitle,
} from "../utils/pineInputI18n";
import { extractPineInputs } from "../utils/pineRunner";

const COMMON_TIMEFRAMES = [
  { label: "跟随主图", value: "" },
  { label: "1 分", value: "1" },
  { label: "5 分", value: "5" },
  { label: "15 分", value: "15" },
  { label: "30 分", value: "30" },
  { label: "1 小时 (60)", value: "60" },
  { label: "4 小时 (240)", value: "240" },
  { label: "日线 (D)", value: "D" },
  { label: "周线 (W)", value: "W" },
];

export function PineInputsModal() {
  const {
    editingInputsScriptId,
    scripts,
    mountedScripts,
    setEditingInputsScriptId,
    updateScriptInputs,
    saveScript,
  } = useAppStore();

  const targetMounted = mountedScripts.find((m) => m.id === editingInputsScriptId) ?? null;
  const targetSaved = scripts.find((s) => s.id === editingInputsScriptId) ?? null;
  const scriptName = targetMounted?.name ?? targetSaved?.name ?? "Pine 脚本参数";

  const metas = useMemo<PineInputMeta[]>(() => {
    if (targetMounted && targetMounted.inputMetas.length > 0) return targetMounted.inputMetas;
    if (targetSaved) return extractPineInputs(targetSaved.code);
    return [];
  }, [targetMounted, targetSaved]);

  const [draftValues, setDraftValues] = useState<Record<string, unknown>>({});
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!editingInputsScriptId) return;
    const baseOverrides = targetMounted?.inputs ?? targetSaved?.inputs ?? {};
    const initial: Record<string, unknown> = {};
    for (const m of metas) {
      const key = m.title || m.name || m.id;
      if (key in baseOverrides) initial[key] = baseOverrides[key];
      else if (m.varId && m.varId in baseOverrides) initial[key] = baseOverrides[m.varId];
      else initial[key] = m.defval;
    }
    setDraftValues(initial);
    setErrorMsg(null);
  }, [editingInputsScriptId, metas, targetMounted?.inputs, targetSaved?.inputs]);

  if (!editingInputsScriptId) return null;

  const groups = new Map<string, PineInputMeta[]>();
  for (const m of metas) {
    const grp = m.group?.trim() || "基础参数";
    const list = groups.get(grp) ?? [];
    list.push(m);
    groups.set(grp, list);
  }

  const handleReset = () => {
    const defaults: Record<string, unknown> = {};
    for (const m of metas) {
      defaults[m.title || m.name || m.id] = m.defval;
    }
    setDraftValues(defaults);
  };

  const handleApply = async () => {
    setSaving(true);
    setErrorMsg(null);
    try {
      const payload: Record<string, unknown> = {};
      for (const m of metas) {
        const key = m.title || m.name || m.id;
        let val = draftValues[key];
        if (m.type === "int") {
          const parsed = parseInt(String(val), 10);
          val = Number.isFinite(parsed) ? parsed : m.defval;
        } else if (m.type === "float") {
          const parsed = parseFloat(String(val));
          val = Number.isFinite(parsed) ? parsed : m.defval;
        } else if (m.type === "bool") {
          val = Boolean(val);
        }
        payload[key] = val;
      }

      if (targetMounted) {
        await updateScriptInputs(editingInputsScriptId, payload);
      } else if (targetSaved) {
        await saveScript(targetSaved.id, { inputs: payload });
      }
      setEditingInputsScriptId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "应用参数失败");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 sm:p-4"
      onClick={() => setEditingInputsScriptId(null)}
    >
      <div
        className="w-full sm:max-w-xl max-h-[85dvh] rounded-t-xl sm:rounded-lg border border-[var(--tv-border)] bg-[var(--tv-panel)] shadow-2xl flex flex-col overflow-hidden safe-pb"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-[var(--tv-border)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Settings className="w-4 h-4 text-[var(--tv-accent)] shrink-0" />
            <span className="font-semibold text-sm truncate">
              {localizePineScriptTitle(scriptName)} — 参数设置
            </span>
          </div>
          <button
            type="button"
            onClick={() => setEditingInputsScriptId(null)}
            className="p-1 text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          {errorMsg && (
            <div className="p-2.5 rounded bg-[#ef5350]/15 text-[#ef5350] text-[11px]">{errorMsg}</div>
          )}

          {metas.length === 0 ? (
            <div className="py-8 text-center text-[var(--tv-text-muted)]">
              当前脚本未定义可配置的 `input.*` 参数。
            </div>
          ) : (
            Array.from(groups.entries()).map(([groupName, items]) => (
              <div key={groupName} className="space-y-2">
                <div className="text-[11px] font-semibold tracking-wide text-[var(--tv-accent)] border-b border-[var(--tv-border)]/60 pb-1">
                  {localizePineGroup(groupName)}
                </div>
                <div className="space-y-2">
                  {items.map((m) => {
                    const key = m.title || m.name || m.id;
                    const value = draftValues[key] ?? m.defval;
                    const hasOptions = Array.isArray(m.options) && m.options.length > 0;
                    const localized = localizePineInput(m);

                    return (
                      <div
                        key={`${groupName}-${m.id}-${key}`}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-4 py-1"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-[var(--tv-text)] font-medium">{localized.label}</div>
                          {localized.tooltip && (
                            <div className="text-[10px] text-[var(--tv-text-muted)] leading-snug mt-0.5">
                              {localized.tooltip}
                            </div>
                          )}
                        </div>

                        <div className="w-full sm:w-48 shrink-0 flex items-center justify-end">
                          {m.type === "bool" ? (
                            <label className="inline-flex items-center gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(value)}
                                onChange={(e) =>
                                  setDraftValues((prev) => ({ ...prev, [key]: e.target.checked }))
                                }
                                className="w-4 h-4 accent-[var(--tv-accent)]"
                              />
                              <span className="text-[11px] text-[var(--tv-text-muted)]">
                                {Boolean(value) ? "开启" : "关闭"}
                              </span>
                            </label>
                          ) : hasOptions ? (
                            <select
                              value={String(value ?? "")}
                              onChange={(e) =>
                                setDraftValues((prev) => ({ ...prev, [key]: e.target.value }))
                              }
                              className="w-full px-2.5 py-1.5 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] text-base sm:text-xs text-[var(--tv-text)] outline-none focus:border-[var(--tv-accent)]"
                            >
                              {m.options!.map((opt) => (
                                <option key={String(opt)} value={String(opt)}>
                                  {localizePineOption(opt)}
                                </option>
                              ))}
                            </select>
                          ) : m.type === "timeframe" ? (
                            <div className="flex gap-1 w-full">
                              <select
                                value={
                                  COMMON_TIMEFRAMES.some((t) => t.value === String(value ?? ""))
                                    ? String(value ?? "")
                                    : "__custom__"
                                }
                                onChange={(e) => {
                                  if (e.target.value !== "__custom__") {
                                    setDraftValues((prev) => ({ ...prev, [key]: e.target.value }));
                                  }
                                }}
                                className="flex-1 px-2 py-1.5 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] text-base sm:text-xs text-[var(--tv-text)] outline-none"
                              >
                                {COMMON_TIMEFRAMES.map((tf) => (
                                  <option key={tf.value} value={tf.value}>
                                    {tf.label}
                                  </option>
                                ))}
                                {!COMMON_TIMEFRAMES.some((t) => t.value === String(value ?? "")) && (
                                  <option value="__custom__">{String(value)}</option>
                                )}
                              </select>
                              <input
                                value={String(value ?? "")}
                                onChange={(e) =>
                                  setDraftValues((prev) => ({ ...prev, [key]: e.target.value }))
                                }
                                className="w-16 px-2 py-1.5 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] text-base sm:text-xs font-mono text-[var(--tv-text)] outline-none"
                                placeholder="240"
                              />
                            </div>
                          ) : m.type === "color" ? (
                            <input
                              type="color"
                              value={String(value || "#2962ff").slice(0, 7)}
                              onChange={(e) =>
                                setDraftValues((prev) => ({ ...prev, [key]: e.target.value }))
                              }
                              className="w-12 h-7 rounded bg-transparent border border-[var(--tv-border)] cursor-pointer"
                            />
                          ) : m.type === "int" || m.type === "float" ? (
                            <input
                              type="number"
                              min={m.minval}
                              max={m.maxval}
                              step={m.step ?? (m.type === "int" ? 1 : 0.1)}
                              value={String(value ?? "")}
                              onChange={(e) =>
                                setDraftValues((prev) => ({ ...prev, [key]: e.target.value }))
                              }
                              className="w-full px-2.5 py-1.5 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] text-base sm:text-xs font-mono text-[var(--tv-text)] outline-none focus:border-[var(--tv-accent)]"
                            />
                          ) : (
                            <input
                              value={String(value ?? "")}
                              onChange={(e) =>
                                setDraftValues((prev) => ({ ...prev, [key]: e.target.value }))
                              }
                              className="w-full px-2.5 py-1.5 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] text-base sm:text-xs text-[var(--tv-text)] outline-none focus:border-[var(--tv-accent)]"
                            />
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="px-4 py-3 border-t border-[var(--tv-border)] flex items-center justify-between gap-2 bg-[var(--tv-bg)]/50">
          <button
            type="button"
            onClick={handleReset}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded border border-[var(--tv-border)] hover:bg-[var(--tv-panel-hover)] text-xs cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>恢复默认</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setEditingInputsScriptId(null)}
              className="px-3 py-1.5 rounded border border-[var(--tv-border)] hover:bg-[var(--tv-panel-hover)] text-xs cursor-pointer"
            >
              取消
            </button>
            <button
              type="button"
              disabled={saving || metas.length === 0}
              onClick={() => void handleApply()}
              className="px-3.5 py-1.5 rounded bg-[var(--tv-accent)] text-white text-xs font-medium hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {saving ? "重算中..." : "应用并重算"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
