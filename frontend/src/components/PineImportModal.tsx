import { FileCode2, Link2, Upload, X } from "lucide-react";
import { useRef, useState } from "react";
import { api } from "../services/api";
import { useAppStore } from "../store/useAppStore";

export function PineImportModal() {
  const {
    pineImportModalOpen,
    setPineImportModalOpen,
    createScript,
    mountScript,
    setActiveScriptId,
    importPineFromFile,
  } = useAppStore();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [urlInput, setUrlInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [preview, setPreview] = useState<{
    name: string;
    source_url: string;
    raw_url: string;
    code: string;
    line_count: number;
  } | null>(null);

  if (!pineImportModalOpen) return null;

  const closeModal = () => {
    setPineImportModalOpen(false);
    setErrorMsg(null);
  };

  const handleFetchUrl = async () => {
    const cleanUrl = urlInput.trim();
    if (!cleanUrl) return;
    setLoading(true);
    setErrorMsg(null);
    setPreview(null);
    try {
      const res = await api.importScriptFromUrl(cleanUrl);
      setPreview(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "从链接拉取脚本失败");
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmUrlImport = async () => {
    if (!preview) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const created = await createScript(preview.name, "pine", preview.code, {
        source_url: preview.source_url,
        mounted: true,
      });
      setActiveScriptId(created.id);
      await mountScript(created.id, { code: created.code, name: created.name, persist: false });
      setPreview(null);
      setUrlInput("");
      closeModal();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "脚本编译或挂载失败");
    } finally {
      setLoading(false);
    }
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const created = await importPineFromFile(file);
      setActiveScriptId(created.id);
      closeModal();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "导入本地脚本失败");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 sm:p-4"
      onClick={closeModal}
    >
      <div
        className="w-full sm:max-w-lg max-h-[88dvh] rounded-t-xl sm:rounded-lg border border-[var(--tv-border)] bg-[var(--tv-panel)] shadow-2xl flex flex-col overflow-hidden safe-pb"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-[var(--tv-border)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileCode2 className="w-4 h-4 text-[var(--tv-accent)]" />
            <span className="font-semibold text-sm">导入 .pine 脚本（本地文件 / GitHub 链接）</span>
          </div>
          <button
            type="button"
            onClick={closeModal}
            className="p-1 text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          {errorMsg && (
            <div className="p-2.5 rounded bg-[#ef5350]/15 text-[#ef5350] text-[11px] whitespace-pre-wrap break-all">
              {errorMsg}
            </div>
          )}

          {/* 方式 1：GitHub / 公网 URL 导入 */}
          <div className="space-y-2">
            <label className="flex items-center gap-1.5 font-semibold text-[11px] text-[var(--tv-text-muted)]">
              <Link2 className="w-3.5 h-3.5" />
              <span>方式一：粘贴 GitHub 文件链接或 Raw 地址</span>
            </label>
            <div className="flex gap-2">
              <input
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleFetchUrl();
                }}
                placeholder="https://github.com/owner/repo/blob/main/src/script.pine"
                className="flex-1 px-2.5 py-2 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] text-base sm:text-xs text-[var(--tv-text)] outline-none focus:border-[var(--tv-accent)]"
              />
              <button
                type="button"
                disabled={loading || !urlInput.trim()}
                onClick={() => void handleFetchUrl()}
                className="px-3 py-2 rounded bg-[var(--tv-accent)] text-white font-medium hover:opacity-90 disabled:opacity-50 cursor-pointer shrink-0"
              >
                {loading && !preview ? "拉取中..." : "拉取预览"}
              </button>
            </div>
            <div className="text-[11px] text-[var(--tv-text-muted)]">
              支持自动将 GitHub `/blob/` 链接转为 `raw.githubusercontent.com` 直链，绕过浏览器 CORS。
            </div>
          </div>

          {preview && (
            <div className="p-3 rounded border border-[var(--tv-accent)]/50 bg-[var(--tv-bg)] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[var(--tv-text)] truncate">{preview.name}</span>
                <span className="px-1.5 py-0.5 rounded bg-[#26a69a]/20 text-[#26a69a] text-[10px] shrink-0">
                  {preview.line_count} 行 Pine 源码
                </span>
              </div>
              <div className="text-[10px] text-[var(--tv-text-muted)] break-all">
                Raw：{preview.raw_url}
              </div>
              <pre className="p-2 rounded bg-[var(--tv-panel)] border border-[var(--tv-border)] text-[10px] font-mono max-h-32 overflow-y-auto text-[var(--tv-text-muted)]">
                {preview.code.split("\n").slice(0, 14).join("\n")}
              </pre>
              <button
                type="button"
                disabled={loading}
                onClick={() => void handleConfirmUrlImport()}
                className="w-full py-2 rounded bg-[#26a69a] text-white font-medium hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {loading ? "正在解析并挂载到图表..." : "导入并挂载到主图"}
              </button>
            </div>
          )}

          {/* 方式 2：本地 .pine / .txt 文件上传 */}
          <div className="space-y-2 pt-2 border-t border-[var(--tv-border)]">
            <div className="flex items-center gap-1.5 font-semibold text-[11px] text-[var(--tv-text-muted)]">
              <Upload className="w-3.5 h-3.5" />
              <span>方式二：选择或拖拽本地 .pine / .txt 文件</span>
            </div>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                void handleFile(e.dataTransfer.files?.[0]);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-lg p-6 text-center cursor-pointer transition ${
                dragOver
                  ? "border-[var(--tv-accent)] bg-[#2962ff18]"
                  : "border-[var(--tv-border)] hover:border-[var(--tv-accent)] bg-[var(--tv-bg)]/50"
              }`}
            >
              <Upload className="w-6 h-6 mx-auto mb-2 text-[var(--tv-accent)]" />
              <div className="text-[var(--tv-text)] font-medium">
                点击选择文件，或将 `.pine` 文件拖放到此处
              </div>
              <div className="text-[11px] text-[var(--tv-text-muted)] mt-1">
                支持 `.pine` / `.txt` / `.pinescript`（UTF-8）
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pine,.txt,.pinescript"
                className="hidden"
                onChange={(e) => {
                  void handleFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
