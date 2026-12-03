import { Edit3, Plus, Save, Search, StickyNote, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api } from "../services/api";
import { useActivePane, useAppStore } from "../store/useAppStore";
import type { SymbolNote } from "../types/market";
import { formatUnixTime } from "../utils/time";

export function SymbolNotesPanel({ onSelectSymbol }: { onSelectSymbol?: () => void } = {}) {
  const pane = useActivePane();
  const { timezone, setSymbol, showToast } = useAppStore();

  const [scope, setScope] = useState<"symbol" | "all">("symbol");
  const [query, setQuery] = useState("");
  const [notes, setNotes] = useState<SymbolNote[]>([]);
  const [loading, setLoading] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const [draftContent, setDraftContent] = useState("");
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await api.listNotes(scope === "symbol" ? pane.symbol : undefined, query.trim() || undefined);
      setNotes(list);
    } catch {
      setNotes([]);
    } finally {
      setLoading(false);
    }
  }, [scope, pane.symbol, query]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSaveNew = async () => {
    if (!draftTitle.trim()) {
      showToast("请输入笔记标题");
      return;
    }
    const created = await api.createNote(pane.symbol, draftTitle.trim(), draftContent);
    setNotes((prev) => [created, ...prev]);
    setCreating(false);
    setDraftTitle("");
    setDraftContent("");
    showToast(`已保存 ${pane.symbol} 交易笔记`);
  };

  const handleSaveEdit = async (id: string) => {
    if (!draftTitle.trim()) return;
    const updated = await api.updateNote(id, { title: draftTitle.trim(), content: draftContent });
    setNotes((prev) => prev.map((n) => (n.id === id ? updated : n)));
    setEditingId(null);
    showToast("已更新笔记");
  };

  const handleDelete = async (id: string) => {
    await api.deleteNote(id);
    setNotes((prev) => prev.filter((n) => n.id !== id));
    showToast("已删除笔记");
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 text-xs" data-testid="symbol-notes-panel">
      <div className="p-2 border-b border-[var(--tv-border)] space-y-1.5 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex rounded border border-[var(--tv-border)] overflow-hidden text-[11px]">
            <button
              onClick={() => setScope("symbol")}
              className={`px-2 py-1 cursor-pointer ${
                scope === "symbol"
                  ? "bg-[var(--tv-accent)] text-white font-medium"
                  : "text-[var(--tv-text-muted)] hover:text-[var(--tv-text)]"
              }`}
            >
              {pane.symbol} 笔记
            </button>
            <button
              onClick={() => setScope("all")}
              className={`px-2 py-1 cursor-pointer ${
                scope === "all"
                  ? "bg-[var(--tv-accent)] text-white font-medium"
                  : "text-[var(--tv-text-muted)] hover:text-[var(--tv-text)]"
              }`}
            >
              全部复盘
            </button>
          </div>

          <button
            onClick={() => {
              setEditingId(null);
              setCreating((c) => !c);
              setDraftTitle("");
              setDraftContent("");
            }}
            className="flex items-center gap-1 px-2 py-1 rounded bg-[var(--tv-accent)] text-white font-medium cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>新建</span>
          </button>
        </div>

        <div className="relative">
          <Search className="w-3 h-3 absolute left-2 top-1/2 -translate-y-1/2 text-[var(--tv-text-muted)]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索复盘笔记标题或正文..."
            className="w-full pl-6 pr-2 py-1 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)] text-[11px] text-[var(--tv-text)] outline-none focus:border-[var(--tv-accent)]"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-2">
        {creating && (
          <div className="p-2.5 rounded border border-[var(--tv-accent)] bg-[var(--tv-bg)] space-y-2">
            <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--tv-accent)]">
              <span>新建 {pane.symbol} 复盘计划</span>
              <button onClick={() => setCreating(false)} className="text-[var(--tv-text-muted)] cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <input
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              placeholder="输入标题，如：放量突破日内计划"
              className="w-full px-2 py-1 rounded border border-[var(--tv-border)] bg-[var(--tv-panel)] text-[var(--tv-text)] outline-none"
            />
            <textarea
              rows={4}
              value={draftContent}
              onChange={(e) => setDraftContent(e.target.value)}
              placeholder="记录入场逻辑、止损参考、关键支撑位与复盘总结..."
              className="w-full px-2 py-1 rounded border border-[var(--tv-border)] bg-[var(--tv-panel)] text-[var(--tv-text)] outline-none resize-y"
            />
            <button
              onClick={() => void handleSaveNew()}
              className="w-full py-1.5 rounded bg-[var(--tv-accent)] text-white font-medium flex items-center justify-center gap-1 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>保存笔记</span>
            </button>
          </div>
        )}

        {loading && notes.length === 0 ? (
          <div className="p-4 text-center text-[11px] text-[var(--tv-text-muted)]">加载复盘笔记...</div>
        ) : notes.length === 0 && !creating ? (
          <div className="p-5 text-center text-[11px] text-[var(--tv-text-muted)] border border-dashed border-[var(--tv-border)] rounded space-y-1">
            <StickyNote className="w-5 h-5 mx-auto opacity-50" />
            <div>暂无复盘交易笔记，点击右上角「新建」记录交易思路</div>
          </div>
        ) : (
          notes.map((n) => {
            const isEditing = editingId === n.id;
            return (
              <div key={n.id} className="p-2.5 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)]/50 space-y-1.5">
                {isEditing ? (
                  <>
                    <input
                      value={draftTitle}
                      onChange={(e) => setDraftTitle(e.target.value)}
                      className="w-full px-2 py-1 rounded border border-[var(--tv-border)] bg-[var(--tv-panel)] text-[var(--tv-text)] outline-none"
                    />
                    <textarea
                      rows={4}
                      value={draftContent}
                      onChange={(e) => setDraftContent(e.target.value)}
                      className="w-full px-2 py-1 rounded border border-[var(--tv-border)] bg-[var(--tv-panel)] text-[var(--tv-text)] outline-none"
                    />
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        onClick={() => setEditingId(null)}
                        className="px-2 py-1 rounded border border-[var(--tv-border)] text-[var(--tv-text-muted)] cursor-pointer"
                      >
                        取消
                      </button>
                      <button
                        onClick={() => void handleSaveEdit(n.id)}
                        className="px-2 py-1 rounded bg-[var(--tv-accent)] text-white cursor-pointer"
                      >
                        保存
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => {
                              setSymbol(n.symbol);
                              onSelectSymbol?.();
                            }}
                            className="px-1.5 py-0.5 rounded bg-[var(--tv-panel)] border border-[var(--tv-border)] text-[10px] font-semibold text-[var(--tv-accent)] cursor-pointer"
                          >
                            {n.symbol}
                          </button>
                          <span className="font-semibold text-[var(--tv-text)] truncate">{n.title}</span>
                        </div>
                        <div className="text-[10px] text-[var(--tv-text-muted)] font-mono mt-0.5">
                          {formatUnixTime(n.updated_at, timezone, true)}
                        </div>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          onClick={() => {
                            setCreating(false);
                            setEditingId(n.id);
                            setDraftTitle(n.title);
                            setDraftContent(n.content);
                          }}
                          className="p-1 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] cursor-pointer"
                          title="编辑"
                        >
                          <Edit3 className="w-3 h-3" />
                        </button>
                        <button
                          onClick={() => void handleDelete(n.id)}
                          className="p-1 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] hover:text-[#ef5350] cursor-pointer"
                          title="删除"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    {n.content && (
                      <div className="text-[11px] text-[var(--tv-text-muted)] whitespace-pre-wrap break-words leading-relaxed">
                        {n.content}
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
