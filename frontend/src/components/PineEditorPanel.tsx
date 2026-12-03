import {
  Check,
  Copy,
  Eye,
  EyeOff,
  FileUp,
  Layers,
  Play,
  Plus,
  Save,
  Settings,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useActivePane, useAppStore } from "../store/useAppStore";
import type { MountedScriptOverlay } from "../types/market";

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
    mountedScripts,
    loadScripts,
    createScript,
    saveScript,
    deleteScript,
    setActiveScriptId,
    setPineImportModalOpen,
    setEditingInputsScriptId,
    mountScript,
    unmountScript,
    toggleMountedScriptVisible,
    importPineFromFile,
  } = useAppStore();

  const pineScripts = scripts.filter((s) => s.engine === "pine");
  const selected = pineScripts.find((s) => s.id === activeScriptId) ?? pineScripts[0] ?? null;
  const selectedMounted = selected
    ? mountedScripts.find((m) => m.id === selected.id || m.scriptId === selected.id) ?? null
    : null;

  const [name, setName] = useState("");
  const [code, setCode] = useState(DEFAULT_PINE_CODE);
  const [running, setRunning] = useState(false);
  const [copied, setCopied] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<MountedScriptOverlay | null>(null);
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
  }, [selected?.id, selected?.code, selected?.name]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeResult = selectedMounted ?? lastResult;

  const handleRunAndMount = async () => {
    setRunning(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const cleanName = name.trim() || "未命名 Pine 脚本";
      let targetId = selected?.id;
      if (selected && selected.engine === "pine") {
        await saveScript(selected.id, { name: cleanName, code });
      } else {
        const created = await createScript(cleanName, "pine", code);
        targetId = created.id;
        setActiveScriptId(created.id);
      }
      if (!targetId) return;
      const mounted = await mountScript(targetId, {
        code,
        name: cleanName,
        inputs: selected?.inputs ?? {},
      });
      if (mounted) {
        setLastResult(mounted);
        const visiblePlots = mounted.plots.filter((p) => p.display !== "data_window" && p.display !== "none");
        setStatusMsg(
          `已挂载「${mounted.shortTitle || mounted.name}」：${visiblePlots.length} 条曲线 · ${mounted.fills.length} 填充 · ${mounted.shapes.length + mounted.markers.length} 信号 · ${mounted.labels.length} 标签 · ${mounted.tables.length} 仪表盘`
        );
      }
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

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setErrorMsg("剪贴板复制失败，请手动全选复制");
    }
  };

  const consolePlots = activeResult?.plots ?? [];

  return (
    <div
      className="relative flex-1 min-h-0 flex flex-col lg:flex-row gap-2 text-xs overflow-hidden"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDragActive(true);
        }
      }}
      onDragLeave={() => setDragActive(false)}
      onDrop={(e) => {
        setDragActive(false);
        const file = e.dataTransfer.files?.[0];
        if (file && /\.(pine|txt|pinescript)$/i.test(file.name)) {
          e.preventDefault();
          void importPineFromFile(file).then((created) => {
            setActiveScriptId(created.id);
            setStatusMsg(`已导入并挂载「${created.name}」`);
          });
        }
      }}
    >
      {dragActive && (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center rounded border-2 border-dashed border-[var(--tv-accent)] bg-[#2962ff1a] text-sm font-medium">
          松开文件以导入 .pine 脚本并叠加到图表
        </div>
      )}

      {/* 手机端分栏切换条 */}
      <div className="flex lg:hidden items-center gap-1 shrink-0 bg-[var(--tv-panel)] p-1 rounded border border-[var(--tv-border)]">
        {(
          [
            ["editor", "代码编辑"],
            ["library", `脚本库 (${pineScripts.length})`],
            ["console", `已挂载 (${mountedScripts.length})`],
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
        } lg:flex lg:flex-none lg:w-56 shrink-0 border border-[var(--tv-border)] rounded bg-[var(--tv-panel)] flex-col overflow-hidden`}
      >
        <div className="px-2.5 py-1.5 border-b border-[var(--tv-border)] flex items-center justify-between gap-1">
          <span className="font-semibold text-[11px]">Pine 脚本库</span>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setPineImportModalOpen(true)}
              className="flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-[var(--tv-border)] hover:bg-[var(--tv-panel-hover)] text-[10px] cursor-pointer"
              title="从本地或 GitHub 导入 .pine"
            >
              <FileUp className="w-3 h-3 text-[#26a69a]" /> 导入
            </button>
            <button
              onClick={() => void handleNew()}
              className="flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[var(--tv-accent)] text-white text-[10px] cursor-pointer"
            >
              <Plus className="w-3 h-3" /> 新建
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-1 space-y-0.5">
          {pineScripts.map((sc) => {
            const isMounted = mountedScripts.some((m) => m.id === sc.id || m.scriptId === sc.id);
            return (
              <div
                key={sc.id}
                onClick={() => {
                  setActiveScriptId(sc.id);
                  setName(sc.name);
                  setCode(sc.code);
                  setMobileSection("editor");
                }}
                className={`group flex items-center justify-between gap-1 px-2 py-2 lg:py-1.5 rounded cursor-pointer ${
                  selected?.id === sc.id
                    ? "bg-[#2962ff24] text-[var(--tv-accent)] font-medium"
                    : "hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text)]"
                }`}
              >
                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                  {isMounted && <span className="w-1.5 h-1.5 rounded-full bg-[#26a69a] shrink-0" title="已挂载到主图" />}
                  <span className="truncate">{sc.name}</span>
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      if (isMounted) void unmountScript(sc.id);
                      else void mountScript(sc.id);
                    }}
                    title={isMounted ? "从图表卸载" : "挂载到图表"}
                    className={`p-1 lg:p-0.5 rounded cursor-pointer ${
                      isMounted
                        ? "text-[#26a69a]"
                        : "opacity-100 lg:opacity-0 lg:group-hover:opacity-100 text-[var(--tv-text-muted)] hover:text-[var(--tv-text)]"
                    }`}
                  >
                    <Layers className="w-3 h-3" />
                  </button>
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
              </div>
            );
          })}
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
              className="w-36 sm:w-44 px-2 py-1 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] text-base sm:text-xs text-[var(--tv-text)] outline-none focus:border-[var(--tv-accent)]"
            />
            <span className="hidden xl:inline text-[11px] text-[var(--tv-text-muted)]">
              LuxAlgo/PineTS (v5/v6) · {pane.symbol} ({pane.bars.length} 根)
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => setPineImportModalOpen(true)}
              className="flex items-center gap-1 px-2 py-1 rounded border border-[var(--tv-border)] hover:bg-[var(--tv-panel-hover)] cursor-pointer"
              title="导入本地 .pine 或 GitHub 链接"
            >
              <FileUp className="w-3.5 h-3.5 text-[#26a69a]" />
              <span>导入 .pine</span>
            </button>

            {selected && (
              <button
                onClick={() => setEditingInputsScriptId(selected.id)}
                className="flex items-center gap-1 px-2 py-1 rounded border border-[var(--tv-border)] hover:bg-[var(--tv-panel-hover)] cursor-pointer"
                title="配置脚本 input 参数"
              >
                <Settings className="w-3.5 h-3.5" />
                <span>参数</span>
              </button>
            )}

            <button
              onClick={() => void handleCopyCode()}
              className="flex items-center gap-1 px-2 py-1 rounded border border-[var(--tv-border)] hover:bg-[var(--tv-panel-hover)] cursor-pointer"
              title="复制源码到剪贴板"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[#26a69a]" /> : <Copy className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{copied ? "已复制" : "复制"}</span>
            </button>

            <button
              onClick={() => void handleSave()}
              className="flex items-center gap-1 px-2.5 py-1 rounded border border-[var(--tv-border)] hover:bg-[var(--tv-panel-hover)] cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>保存</span>
            </button>

            <button
              onClick={() => void handleRunAndMount()}
              disabled={running}
              className="flex items-center gap-1 px-3 py-1 rounded bg-[var(--tv-accent)] text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{running ? "执行中..." : selectedMounted ? "更新图表叠加" : "运行并添加到图表"}</span>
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

      {/* 右侧已挂载脚本栈与输出序列 */}
      <div
        className={`${
          mobileSection === "console" ? "flex flex-1" : "hidden"
        } lg:flex lg:flex-none lg:w-64 shrink-0 border border-[var(--tv-border)] rounded bg-[var(--tv-panel)] p-2.5 flex-col gap-2 overflow-y-auto`}
      >
        <div className="flex items-center justify-between">
          <span className="font-semibold text-[11px]">图表挂载栈 ({mountedScripts.length})</span>
          <span className="text-[10px] text-[var(--tv-text-muted)]">支持多脚本同图叠加</span>
        </div>

        {mountedScripts.length > 0 && (
          <div className="space-y-1">
            {mountedScripts.map((ms) => (
              <div
                key={ms.id}
                className="flex items-center justify-between gap-1 px-2 py-1 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)]/70 text-[11px]"
              >
                <span className="truncate flex-1">{ms.shortTitle || ms.name}</span>
                <div className="flex items-center gap-0.5 shrink-0">
                  {ms.inputMetas.length > 0 && (
                    <button
                      onClick={() => setEditingInputsScriptId(ms.id)}
                      className="p-0.5 text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] cursor-pointer"
                      title="参数设置"
                    >
                      <Settings className="w-3 h-3" />
                    </button>
                  )}
                  <button
                    onClick={() => toggleMountedScriptVisible(ms.id)}
                    className="p-0.5 text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] cursor-pointer"
                    title="显示/隐藏"
                  >
                    {ms.visible ? <Eye className="w-3 h-3 text-[#26a69a]" /> : <EyeOff className="w-3 h-3" />}
                  </button>
                  <button
                    onClick={() => void unmountScript(ms.id)}
                    className="p-0.5 text-[var(--tv-text-muted)] hover:text-[#ef5350] cursor-pointer"
                    title="移除"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {(errorMsg || activeResult?.error) && (
          <div className="p-2 rounded bg-[#ef5350]/15 text-[#ef5350] text-[11px] whitespace-pre-wrap break-all">
            {errorMsg || activeResult?.error}
          </div>
        )}
        {statusMsg && (
          <div className="p-2 rounded bg-[#26a69a]/15 text-[#26a69a] text-[11px]">{statusMsg}</div>
        )}

        <div className="font-semibold text-[11px] pt-1 border-t border-[var(--tv-border)]/60">
          输出序列与数据窗口
        </div>
        {consolePlots.length === 0 ? (
          <div className="text-[11px] text-[var(--tv-text-muted)]">
            支持 Pine v5/v6：`input.*`、`request.security`、`plot`、`fill`、`bgcolor`、`barcolor`、`plotshape`、`line`/`label`/`box`/`table`。支持拖放 `.pine` 文件直接导入。
          </div>
        ) : (
          <div className="space-y-1">
            {consolePlots.map((p) => {
              let lastVal: number | null = null;
              for (let i = p.data.length - 1; i >= 0; i--) {
                if (p.data[i].value !== null) {
                  lastVal = p.data[i].value;
                  break;
                }
              }
              return (
                <div
                  key={`${p.title}-${p.display ?? "all"}`}
                  className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)]/60 text-[11px]"
                >
                  <span className="truncate">{p.title}</span>
                  <span className="font-mono text-[var(--tv-accent)] shrink-0">
                    {lastVal !== null ? lastVal.toFixed(2) : "--"}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
