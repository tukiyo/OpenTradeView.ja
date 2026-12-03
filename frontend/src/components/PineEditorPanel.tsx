import { Eye, EyeOff, Play, Plus, Save, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useActivePane, useAppStore } from "../store/useAppStore";
import { runPineScript } from "../utils/pineRunner";

const DEFAULT_PINE_CODE = `//@version=5
indicator("自定义双均线指标", overlay=true)
fast = ta.ema(close, 12)
slow = ta.ema(close, 26)
plot(fast, title="EMA 12", color=color.orange)
plot(slow, title="EMA 26", color=color.blue)
`;

export function PineEditorPanel() {
  const pane = useActivePane();
  const {
    scripts,
    activeScriptId,
    scriptOverlay,
    loadScripts,
    createScript,
    saveScript,
    deleteScript,
    setActiveScriptId,
    setScriptOverlay,
    toggleScriptOverlayVisible,
  } = useAppStore();

  const pineScripts = scripts.filter((s) => s.engine === "pine");
  const selected = pineScripts.find((s) => s.id === activeScriptId) ?? pineScripts[0] ?? null;

  const [name, setName] = useState("");
  const [code, setCode] = useState(DEFAULT_PINE_CODE);
  const [running, setRunning] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [plotSummary, setPlotSummary] = useState<Array<{ title: string; count: number; lastVal: number | null }>>([]);
  const [mobileSection, setMobileSection] = useState<"editor" | "library" | "console">("editor");

  useEffect(() => {
    if (scripts.length === 0) {
      void loadScripts();
    }
  }, [scripts.length, loadScripts]);

  useEffect(() => {
    if (selected) {
      setName(selected.name);
      setCode(selected.code);
    }
  }, [selected?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleRun = async () => {
    setRunning(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await runPineScript(code, pane.bars, pane.symbol, pane.interval);
      setScriptOverlay({
        name: res.title || name || "Pine 脚本",
        visible: true,
        plots: res.plots,
        markers: res.markers,
      });
      setPlotSummary(
        res.plots.map((p) => ({
          title: p.title,
          count: p.data.length,
          lastVal: p.data.length > 0 ? p.data[p.data.length - 1].value : null,
        }))
      );
      setStatusMsg(
        `运行成功：生成 ${res.plots.length} 条曲线、${res.markers.length} 个信号点` +
          (res.metrics ? ` · 净收益 ${res.metrics.total_return_pct}%` : "")
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Pine 脚本编译或运行失败");
    } finally {
      setRunning(false);
    }
  };

  const handleSave = async () => {
    setErrorMsg(null);
    const cleanName = name.trim() || "未命名 Pine 脚本";
    if (selected && selected.engine === "pine") {
      await saveScript(selected.id, { name: cleanName, code });
      setStatusMsg(`已保存「${cleanName}」`);
    } else {
      await createScript(cleanName, "pine", code);
      setStatusMsg(`已新建并保存「${cleanName}」`);
    }
  };

  const handleNew = async () => {
    const idx = pineScripts.length + 1;
    const created = await createScript(`Pine 脚本 ${idx}`, "pine", DEFAULT_PINE_CODE);
    setActiveScriptId(created.id);
    setName(created.name);
    setCode(created.code);
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-2 text-xs overflow-hidden">
      {/* 手机端分栏切换条 */}
      <div className="flex lg:hidden items-center gap-1 shrink-0 bg-[var(--tv-panel)] p-1 rounded border border-[var(--tv-border)]">
        {(
          [
            ["editor", "代码编辑"],
            ["library", `脚本库 (${pineScripts.length})`],
            ["console", "控制台"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setMobileSection(id)}
            className={`flex-1 py-1.5 rounded text-[11px] cursor-pointer transition ${
              mobileSection === id
                ? "bg-[var(--tv-accent)] text-white font-medium"
                : "text-[var(--tv-text-muted)]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* 左侧脚本清单 */}
      <div
        className={`${
          mobileSection === "library" ? "flex flex-1" : "hidden"
        } lg:flex lg:flex-none lg:w-52 shrink-0 border border-[var(--tv-border)] rounded bg-[var(--tv-panel)] flex-col overflow-hidden`}
      >
        <div className="px-2.5 py-1.5 border-b border-[var(--tv-border)] flex items-center justify-between">
          <span className="font-semibold text-[11px]">Pine 脚本库</span>
          <button
            onClick={() => void handleNew()}
            className="flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[var(--tv-accent)] text-white text-[10px] cursor-pointer"
          >
            <Plus className="w-3 h-3" /> 新建
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-1 space-y-0.5">
          {pineScripts.map((sc) => (
            <div
              key={sc.id}
              onClick={() => {
                setActiveScriptId(sc.id);
                setName(sc.name);
                setCode(sc.code);
                setMobileSection("editor");
              }}
              className={`group flex items-center justify-between px-2 py-2 lg:py-1.5 rounded cursor-pointer ${
                selected?.id === sc.id
                  ? "bg-[#2962ff24] text-[var(--tv-accent)] font-medium"
                  : "hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text)]"
              }`}
            >
              <span className="truncate">{sc.name}</span>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  void deleteScript(sc.id);
                }}
                aria-label={`删除脚本 ${sc.name}`}
                className="opacity-100 lg:opacity-0 lg:group-hover:opacity-100 p-1 lg:p-0.5 hover:text-[#ef5350] cursor-pointer"
                title="删除脚本"
              >
                <Trash2 className="w-3.5 h-3.5 lg:w-3 lg:h-3" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* 中间代码编辑区 */}
      <div
        className={`${
          mobileSection === "editor" ? "flex" : "hidden"
        } lg:flex flex-1 min-w-0 min-h-0 flex-col border border-[var(--tv-border)] rounded bg-[var(--tv-panel)] overflow-hidden`}
      >
        <div className="px-2.5 py-1.5 border-b border-[var(--tv-border)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="脚本名称"
              className="w-36 sm:w-48 px-2 py-1 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] text-base sm:text-xs text-[var(--tv-text)] outline-none focus:border-[var(--tv-accent)]"
            />
            <span className="hidden sm:inline text-[11px] text-[var(--tv-text-muted)]">
              引擎：LuxAlgo/PineTS (v5/v6) · 标的 {pane.symbol} ({pane.bars.length} 根)
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {scriptOverlay && (
              <>
                <button
                  onClick={toggleScriptOverlayVisible}
                  className="flex items-center gap-1 px-2 py-1 rounded border border-[var(--tv-border)] hover:bg-[var(--tv-panel-hover)] cursor-pointer"
                  title="显示/隐藏图表上的脚本叠加层"
                >
                  {scriptOverlay.visible ? <Eye className="w-3.5 h-3.5 text-[#26a69a]" /> : <EyeOff className="w-3.5 h-3.5" />}
                  <span>{scriptOverlay.visible ? "已叠加" : "已隐藏"}</span>
                </button>
                <button
                  onClick={() => setScriptOverlay(null)}
                  className="px-2 py-1 rounded border border-[var(--tv-border)] hover:text-[#ef5350] cursor-pointer"
                >
                  清除叠加
                </button>
              </>
            )}

            <button
              onClick={() => void handleSave()}
              className="flex items-center gap-1 px-2.5 py-1 rounded border border-[var(--tv-border)] hover:bg-[var(--tv-panel-hover)] cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>保存</span>
            </button>

            <button
              onClick={() => void handleRun()}
              disabled={running}
              className="flex items-center gap-1 px-3 py-1 rounded bg-[var(--tv-accent)] text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{running ? "执行中..." : "运行并添加到图表"}</span>
            </button>
          </div>
        </div>

        <textarea
          value={code}
          onChange={(e) => setCode(e.target.value)}
          spellCheck={false}
          className="flex-1 w-full p-2.5 bg-[var(--tv-bg)] text-[var(--tv-text)] font-mono text-xs leading-relaxed outline-none resize-none"
        />
      </div>

      {/* 右侧执行日志与输出曲线摘要 */}
      <div
        className={`${
          mobileSection === "console" ? "flex flex-1" : "hidden"
        } lg:flex lg:flex-none lg:w-60 shrink-0 border border-[var(--tv-border)] rounded bg-[var(--tv-panel)] p-2.5 flex-col gap-2 overflow-y-auto`}
      >
        <div className="font-semibold text-[11px]">控制台与输出序列</div>
        {errorMsg && <div className="p-2 rounded bg-[#ef5350]/15 text-[#ef5350] text-[11px] break-all">{errorMsg}</div>}
        {statusMsg && <div className="p-2 rounded bg-[#26a69a]/15 text-[#26a69a] text-[11px]">{statusMsg}</div>}
        {plotSummary.length === 0 ? (
          <div className="text-[11px] text-[var(--tv-text-muted)]">
            支持 Pine v5/v6：`ta.sma`、`ta.ema`、`ta.rsi`、`ta.crossover`、`plot()`、`strategy.entry()`。点击运行即可在主图渲染曲线与买卖点。
          </div>
        ) : (
          <div className="space-y-1">
            {plotSummary.map((p) => (
              <div
                key={p.title}
                className="flex items-center justify-between px-2 py-1 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)]/60 text-[11px]"
              >
                <span className="truncate">{p.title}</span>
                <span className="font-mono text-[var(--tv-accent)]">
                  {p.lastVal !== null ? p.lastVal.toFixed(2) : "--"}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
