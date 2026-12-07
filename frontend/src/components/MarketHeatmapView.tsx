import { Edit2, Maximize2, Minimize2, Plus, RefreshCw, Search, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { api } from "../services/api";
import { useAppStore } from "../store/useAppStore";
import type { ColorScheme, HeatmapItem, HeatmapResponse, HeatmapWeightMode, SearchResult } from "../types/market";
import { formatPrice, formatVolume } from "../utils/time";
import { computeSectorTreemap } from "../utils/treemapLayout";
import { ModalShell } from "./ui/Primitives";

function getTileColor(pct: number, scheme: ColorScheme): string {
  const abs = Math.abs(pct);
  if (abs < 0.15) return "#363a45";
  const green = (scheme === "intl" && pct >= 0) || (scheme === "cn" && pct < 0);
  if (green) return abs >= 3 ? "#15803d" : abs >= 1.5 ? "#1b9b58" : abs >= 0.5 ? "#247e5a" : "#255849";
  return abs >= 3 ? "#b91c1c" : abs >= 1.5 ? "#dc2626" : abs >= 0.5 ? "#a83232" : "#713235";
}

const BUILTIN_PRESETS = [
  { id: "jp_core", label: "日本株コア (東証主力)" },
  { id: "sp_core", label: "S&P コア" },
  { id: "nasdaq_core", label: "Nasdaq テック" },
  { id: "watchlist", label: "ウォッチリスト" },
] as const;

const isJpySymbol = (sym?: string | null) =>
  Boolean(sym && !sym.endsWith("=X") && (sym.endsWith(".T") || sym === "^N225" || sym === "^TOPX"));

const formatCap = (v: number) => (!v || v <= 0 ? "--" : v >= 1e12 ? `${(v / 1e12).toFixed(2)}T` : v >= 1e9 ? `${(v / 1e9).toFixed(1)}B` : `${(v / 1e6).toFixed(0)}M`);

const formatTilePrice = (price: number | null | undefined, sym?: string | null) => {
  if (price === null || price === undefined || Number.isNaN(price)) return "--";
  if (isJpySymbol(sym)) {
    const num = Math.abs(price) >= 100
      ? price.toLocaleString("ja-JP", { maximumFractionDigits: 1 })
      : price.toLocaleString("ja-JP", { minimumFractionDigits: 1, maximumFractionDigits: 2 });
    return sym?.startsWith("^") ? num : `¥${num}`;
  }
  return formatPrice(price);
};

const formatTurnover = (v: number, sym?: string | null) => {
  if (!v || v <= 0) return "--";
  if (isJpySymbol(sym)) {
    return v >= 1e12 ? `¥${(v / 1e12).toFixed(2)}兆` : v >= 1e8 ? `¥${(v / 1e8).toFixed(1)}億` : v >= 1e4 ? `¥${(v / 1e4).toFixed(0)}万` : `¥${v.toFixed(0)}`;
  }
  return `$${formatVolume(v)}`;
};

export function MarketHeatmapView({ mode = "drawer", onSelectSymbol }: { mode?: "drawer" | "fullscreen" | "mobile"; onSelectSymbol?: () => void }) {
  const {
    colorScheme, watchlist, heatmapPresets, activeWatchlistGroupId,
    setSymbol, setHeatmapFullscreen, createHeatmapPreset, updateHeatmapPreset, deleteHeatmapPreset,
  } = useAppStore(
    useShallow((s) => ({
      colorScheme: s.colorScheme, watchlist: s.watchlist, heatmapPresets: s.heatmapPresets,
      activeWatchlistGroupId: s.activeWatchlistGroupId, setSymbol: s.setSymbol,
      setHeatmapFullscreen: s.setHeatmapFullscreen, createHeatmapPreset: s.createHeatmapPreset,
      updateHeatmapPreset: s.updateHeatmapPreset, deleteHeatmapPreset: s.deleteHeatmapPreset,
    }))
  );

  const [presetId, setPresetId] = useState("jp_core");
  const [weightMode, setWeightMode] = useState<HeatmapWeightMode>("market_cap");
  const [heatmap, setHeatmap] = useState<HeatmapResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [hovered, setHovered] = useState<HeatmapItem | null>(null);
  const [mobilePicked, setMobilePicked] = useState<HeatmapItem | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editorName, setEditorName] = useState("");
  const [editorSymbols, setEditorSymbols] = useState<string[]>([]);
  const [symQuery, setSymQuery] = useState("");
  const [symResults, setSymResults] = useState<SearchResult[]>([]);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const loadHeatmap = useCallback(async () => {
    setLoading(true);
    try { setHeatmap(await api.getMarketHeatmap(presetId, activeWatchlistGroupId)); }
    catch { setHeatmap(null); }
    finally { setLoading(false); }
  }, [presetId, activeWatchlistGroupId]);

  useEffect(() => { void loadHeatmap(); }, [loadHeatmap]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((es) => { const r = es[0]?.contentRect; if (r) setSize({ width: Math.floor(r.width), height: Math.floor(r.height) }); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!editorOpen) return;
    const t = window.setTimeout(() => { api.searchSymbols(symQuery).then(setSymResults).catch(() => setSymResults([])); }, 180);
    return () => window.clearTimeout(t);
  }, [editorOpen, symQuery]);

  const sectorLayouts = useMemo(() => {
    if (!heatmap || size.width <= 16 || size.height <= 16) return [];
    return computeSectorTreemap(heatmap.sectors, { x: 0, y: 0, width: size.width, height: size.height }, weightMode, mode === "fullscreen" ? 22 : 18, mode === "fullscreen" ? 3 : 2);
  }, [heatmap, size, weightMode, mode]);

  const isCustomPreset = heatmapPresets.some((p) => p.id === presetId);

  const openEditor = (cur?: typeof heatmapPresets[number]) => {
    setEditingId(cur?.id ?? null);
    setEditorName(cur?.name ?? "マイ注目銘柄ヒートマップ");
    setEditorSymbols(cur ? [...cur.symbols] : watchlist.slice(0, 8).map((w) => w.symbol));
    setSymQuery("");
    setEditorOpen(true);
  };

  const handleSaveEditor = async () => {
    const name = editorName.trim();
    if (!name || !editorSymbols.length) return;
    if (editingId) { await updateHeatmapPreset(editingId, { name, symbols: editorSymbols }); setPresetId(editingId); }
    else { setPresetId((await createHeatmapPreset(name, editorSymbols)).id); }
    setEditorOpen(false);
    void loadHeatmap();
  };

  const handleTileClick = (item: HeatmapItem) => {
    if (mode === "mobile") {
      if (mobilePicked?.symbol === item.symbol) { setSymbol(item.symbol); setHeatmapFullscreen(false); onSelectSymbol?.(); }
      else setMobilePicked(item);
      return;
    }
    setSymbol(item.symbol);
    if (mode === "fullscreen") setHeatmapFullscreen(false);
    onSelectSymbol?.();
  };

  return (
    <div className={mode === "fullscreen" ? "fixed inset-0 z-50 flex flex-col bg-[var(--tv-bg)] text-[var(--tv-text)]" : "flex-1 flex flex-col min-h-0 bg-[var(--tv-bg)] text-[var(--tv-text)]"} data-testid={`heatmap-view-${mode}`}>
      <div className="px-2.5 py-2 border-b border-[var(--tv-border)] bg-[var(--tv-panel)] flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {mode === "fullscreen" && <span className="font-bold text-sm text-[var(--tv-text)] mr-1">マーケットヒートマップ (Market Heatmap)</span>}
          <div className="flex flex-wrap rounded border border-[var(--tv-border)] overflow-hidden text-[11px]" role="group" aria-label="ヒートマップ銘柄プール選択">
            {BUILTIN_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                data-testid={`heatmap-preset-${p.id}`}
                onClick={() => setPresetId(p.id)}
                className={`px-2 py-1 cursor-pointer transition ${presetId === p.id ? "bg-[var(--tv-accent)] text-white font-medium" : "text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] hover:bg-[var(--tv-panel-hover)]"}`}
              >
                {p.label}
              </button>
            ))}
          </div>
          {heatmapPresets.length > 0 && (
            <select
              value={isCustomPreset ? presetId : ""}
              onChange={(e) => { if (e.target.value) setPresetId(e.target.value); }}
              aria-label="カスタムヒートマップを選択"
              className="px-2 py-1 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)] text-[11px] text-[var(--tv-text)]"
            >
              <option value="" disabled>カスタム一覧...</option>
              {heatmapPresets.map((p) => <option key={p.id} value={p.id}>カスタム: {p.name} ({p.symbols.length})</option>)}
            </select>
          )}
          <button onClick={() => openEditor()} className="flex items-center gap-0.5 px-2 py-1 rounded border border-[var(--tv-border)] hover:border-[var(--tv-accent)] text-[11px] cursor-pointer" title="カスタムヒートマップを作成"><Plus className="w-3 h-3" /><span>カスタム</span></button>
          {isCustomPreset && (
            <>
              <button onClick={() => openEditor(heatmapPresets.find((p) => p.id === presetId))} className="p-1 rounded border border-[var(--tv-border)] hover:bg-[var(--tv-panel-hover)] cursor-pointer" title="選択中のカスタムヒートマップを編集"><Edit2 className="w-3 h-3" /></button>
              <button onClick={() => { const id = presetId; setPresetId("jp_core"); void deleteHeatmapPreset(id); }} className="p-1 rounded border border-[var(--tv-border)] hover:text-[#ef5350] cursor-pointer" title="選択中のカスタムヒートマップを削除"><Trash2 className="w-3 h-3" /></button>
            </>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <div className="flex rounded border border-[var(--tv-border)] overflow-hidden text-[11px]">
            {([{ id: "market_cap", label: "時価総額" }, { id: "dollar_volume", label: "売買代金" }, { id: "equal", label: "均等" }] as const).map((w) => (
              <button key={w.id} onClick={() => setWeightMode(w.id)} className={`px-2 py-1 cursor-pointer ${weightMode === w.id ? "bg-[var(--tv-accent)] text-white font-medium" : "text-[var(--tv-text-muted)] hover:text-[var(--tv-text)]"}`}>{w.label}</button>
            ))}
          </div>
          <button onClick={() => void loadHeatmap()} className="p-1.5 rounded border border-[var(--tv-border)] hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] cursor-pointer" title="ヒートマップを更新"><RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-[var(--tv-accent)]" : ""}`} /></button>
          {mode !== "mobile" && (
            <button onClick={() => setHeatmapFullscreen(mode !== "fullscreen")} className="flex items-center gap-1 px-2 py-1 rounded border border-[var(--tv-border)] hover:border-[var(--tv-accent)] text-[11px] cursor-pointer" title={mode === "fullscreen" ? "全画面を終了 (Esc)" : "全画面ヒートマップ"}>
              {mode === "fullscreen" ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}<span>{mode === "fullscreen" ? "全画面終了" : "全画面"}</span>
            </button>
          )}
        </div>
      </div>

      <div className="px-2.5 py-1 border-b border-[var(--tv-border)]/70 bg-[var(--tv-panel)]/50 flex items-center justify-between text-[10px] text-[var(--tv-text-muted)] shrink-0">
        <span>{heatmap ? `${heatmap.preset_name} · ${heatmap.total_items} 銘柄 / ${heatmap.sectors.length} セクター` : "読み込み中..."}</span>
        <div className="flex items-center gap-1 font-mono">
          <span>-3%</span>
          {[-3.2, -1.6, -0.6, 0, 0.6, 1.6, 3.2].map((v) => <span key={v} className="w-3.5 h-2.5 rounded-[2px] border border-black/20" style={{ backgroundColor: getTileColor(v, colorScheme) }} />)}
          <span>+3%</span>
        </div>
      </div>

      <div ref={containerRef} className="relative flex-1 min-h-[260px] overflow-hidden select-none bg-[#0d1017]">
        {loading && !heatmap && <div className="absolute inset-0 flex items-center justify-center text-xs text-[var(--tv-text-muted)]">マーケットツリーマップを構築中...</div>}
        {sectorLayouts.map((sec) => (
          <div key={sec.sector.name} style={{ left: sec.rect.x, top: sec.rect.y, width: sec.rect.width, height: sec.rect.height }} className="absolute border border-[#0b0e14] bg-[#151924] overflow-hidden">
            {sec.headerHeight > 0 && (
              <div style={{ height: sec.headerHeight }} className="px-1.5 flex items-center justify-between text-[10px] font-semibold bg-[#1a1f2c] text-[#d1d4dc] border-b border-[#0b0e14] truncate">
                <span className="truncate">{sec.sector.name}</span>
                {sec.rect.width >= 110 && <span className="font-mono text-[9px] opacity-80 shrink-0 ml-1">{sec.sector.avg_change_percent >= 0 ? "+" : ""}{sec.sector.avg_change_percent.toFixed(2)}%</span>}
              </div>
            )}
            {sec.items.map((node) => {
              const it = node.data;
              const fs = node.width >= 120 && node.height >= 78 ? "text-sm" : node.width >= 64 ? "text-xs" : "text-[10px]";
              return (
                <button
                  key={it.symbol} type="button" onClick={() => handleTileClick(it)}
                  onMouseEnter={() => setHovered(it)} onMouseLeave={() => setHovered((c) => (c?.symbol === it.symbol ? null : c))}
                  data-testid={`heatmap-tile-${it.symbol}`}
                  style={{ left: node.x - sec.rect.x, top: node.y - sec.rect.y, width: node.width, height: node.height, backgroundColor: getTileColor(it.change_percent, colorScheme) }}
                  className="absolute border border-[#0b0e14] flex flex-col items-center justify-center p-0.5 text-white hover:brightness-110 hover:z-10 hover:ring-1 hover:ring-white/80 cursor-pointer transition-[filter] overflow-hidden"
                >
                  {node.width >= 30 && node.height >= 20 && <span className={`font-bold leading-tight truncate max-w-full ${fs}`}>{it.symbol}</span>}
                  {node.width >= 44 && node.height >= 34 && <span className="font-mono text-[10px] leading-tight opacity-95">{it.change_percent >= 0 ? "+" : ""}{it.change_percent.toFixed(2)}%</span>}
                  {node.width >= 76 && node.height >= 54 && it.price !== null && <span className="font-mono text-[10px] leading-tight opacity-80">{formatTilePrice(it.price, it.symbol)}</span>}
                </button>
              );
            })}
          </div>
        ))}
        {mode !== "mobile" && hovered && (
          <div className="pointer-events-none absolute bottom-2 left-2 z-20 px-3 py-2 rounded-lg border border-[var(--tv-border)] bg-[var(--tv-panel)]/95 shadow-xl text-xs space-y-0.5 min-w-[210px]">
            <div className="flex items-center justify-between gap-3"><span className="font-bold text-[var(--tv-text)]">{hovered.symbol} · {hovered.name}</span><span className="text-[10px] text-[var(--tv-text-muted)]">{hovered.sector}</span></div>
            <div className="flex items-center justify-between font-mono text-[11px]"><span>現在値 {formatTilePrice(hovered.price, hovered.symbol)}</span><span>{hovered.change_percent >= 0 ? "+" : ""}{hovered.change_percent.toFixed(2)}%</span></div>
            <div className="flex items-center justify-between text-[10px] text-[var(--tv-text-muted)] font-mono"><span>時価総額 {formatCap(hovered.market_cap)}</span><span>売買代金 {formatTurnover(hovered.dollar_volume, hovered.symbol)}</span></div>
            <div className="text-[10px] text-[var(--tv-accent)]">タイルをクリックしてメインチャートに表示</div>
          </div>
        )}
      </div>

      {mode === "mobile" && mobilePicked && (
        <div className="p-2.5 border-t border-[var(--tv-border)] bg-[var(--tv-panel)] flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <div className="font-semibold text-xs text-[var(--tv-text)] truncate">{mobilePicked.symbol} · {mobilePicked.name}</div>
            <div className="text-[11px] font-mono text-[var(--tv-text-muted)]">現在値 {formatTilePrice(mobilePicked.price, mobilePicked.symbol)} · {mobilePicked.change_percent >= 0 ? "+" : ""}{mobilePicked.change_percent.toFixed(2)}% · 時価総額 {formatCap(mobilePicked.market_cap)}</div>
          </div>
          <button onClick={() => { setSymbol(mobilePicked.symbol); onSelectSymbol?.(); }} className="px-3 py-1.5 rounded bg-[var(--tv-accent)] text-white text-xs font-medium shrink-0 cursor-pointer">チャートを開く</button>
        </div>
      )}

      <ModalShell open={editorOpen} onClose={() => setEditorOpen(false)} title={editingId ? "カスタムヒートマップを編集" : "カスタムヒートマップを作成"} maxWidth="max-w-md" zIndex="z-[60]">
        <div className="p-4 space-y-3 text-xs">
          <div>
            <label className="block text-[11px] text-[var(--tv-text-muted)] mb-1">ヒートマップ名</label>
            <input value={editorName} onChange={(e) => setEditorName(e.target.value)} placeholder="例：半導体・AI関連主力" className="w-full px-2.5 py-1.5 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)] text-[var(--tv-text)] outline-none focus:border-[var(--tv-accent)]" />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--tv-text-muted)] mb-1">選択済み銘柄 ({editorSymbols.length})</label>
            <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto p-1.5 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)]">
              {editorSymbols.map((sym) => (
                <span key={sym} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#2962ff26] border border-[var(--tv-accent)]/50 text-[var(--tv-text)]">
                  <span>{sym}</span>
                  <button onClick={() => setEditorSymbols((l) => l.filter((s) => s !== sym))} className="hover:text-[#ef5350] cursor-pointer"><X className="w-3 h-3" /></button>
                </span>
              ))}
            </div>
          </div>
          <div>
            <label className="block text-[11px] text-[var(--tv-text-muted)] mb-1">銘柄を検索して追加</label>
            <div className="relative mb-1.5">
              <Search className="w-3.5 h-3.5 absolute left-2 top-1/2 -translate-y-1/2 text-[var(--tv-text-muted)]" />
              <input value={symQuery} onChange={(e) => setSymQuery(e.target.value)} placeholder="コード・銘柄名で検索（例：7203.T, NVDA, BTC-USD）..." className="w-full pl-7 pr-2 py-1.5 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)] text-[var(--tv-text)] outline-none focus:border-[var(--tv-accent)]" />
            </div>
            <div className="max-h-36 overflow-y-auto divide-y divide-[var(--tv-border)]/40 border border-[var(--tv-border)] rounded bg-[var(--tv-bg)]">
              {symResults.map((r) => {
                const checked = editorSymbols.includes(r.symbol);
                return (
                  <button key={r.symbol} onClick={() => setEditorSymbols((l) => (checked ? l.filter((s) => s !== r.symbol) : [...l, r.symbol]))} className="w-full px-2.5 py-1.5 flex items-center justify-between hover:bg-[var(--tv-panel-hover)] cursor-pointer text-left">
                    <span className="truncate"><strong className="text-[var(--tv-text)] mr-1.5">{r.symbol}</strong><span className="text-[var(--tv-text-muted)]">{r.name}</span></span>
                    <span className={checked ? "text-[#26a69a] font-semibold" : "text-[var(--tv-accent)]"}>{checked ? "✓ 選択済" : "+ 追加"}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex items-center justify-end gap-2 pt-1">
            <button onClick={() => setEditorOpen(false)} className="px-3 py-1.5 rounded border border-[var(--tv-border)] text-[var(--tv-text-muted)] cursor-pointer">キャンセル</button>
            <button disabled={!editorName.trim() || !editorSymbols.length} onClick={() => void handleSaveEditor()} className="px-3 py-1.5 rounded bg-[var(--tv-accent)] text-white font-medium disabled:opacity-40 cursor-pointer">カスタムヒートマップを保存</button>
          </div>
        </div>
      </ModalShell>
    </div>
  );
}
