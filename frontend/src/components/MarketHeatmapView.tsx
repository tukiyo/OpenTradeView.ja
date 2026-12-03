import { Edit2, Maximize2, Minimize2, Plus, RefreshCw, Search, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../services/api";
import { useAppStore } from "../store/useAppStore";
import type { ColorScheme, HeatmapItem, HeatmapResponse, HeatmapWeightMode, SearchResult } from "../types/market";
import { formatPrice, formatVolume } from "../utils/time";
import { computeSectorTreemap } from "../utils/treemapLayout";

function getChangeTileColor(pct: number, scheme: ColorScheme): string {
  const isUp = pct >= 0;
  const abs = Math.abs(pct);
  const greenSide = (scheme === "intl" && isUp) || (scheme === "cn" && !isUp);
  if (abs < 0.15) return "#363a45";
  if (greenSide) {
    if (abs >= 3.0) return "#15803d";
    if (abs >= 1.5) return "#1b9b58";
    if (abs >= 0.5) return "#247e5a";
    return "#255849";
  }
  if (abs >= 3.0) return "#b91c1c";
  if (abs >= 1.5) return "#dc2626";
  if (abs >= 0.5) return "#a83232";
  return "#713235";
}

function formatCap(v: number): string {
  if (!v || v <= 0) return "--";
  if (v >= 1e12) return `${(v / 1e12).toFixed(2)}T`;
  if (v >= 1e9) return `${(v / 1e9).toFixed(1)}B`;
  return `${(v / 1e6).toFixed(0)}M`;
}

export function MarketHeatmapView({
  mode = "drawer",
  onSelectSymbol,
}: {
  mode?: "drawer" | "fullscreen" | "mobile";
  onSelectSymbol?: () => void;
}) {
  const {
    colorScheme,
    watchlist,
    heatmapPresets,
    activeWatchlistGroupId,
    setSymbol,
    setHeatmapFullscreen,
    createHeatmapPreset,
    updateHeatmapPreset,
    deleteHeatmapPreset,
  } = useAppStore();

  const [presetId, setPresetId] = useState<string>("sp_core");
  const [weightMode, setWeightMode] = useState<HeatmapWeightMode>("market_cap");
  const [heatmap, setHeatmap] = useState<HeatmapResponse | null>(null);
  const [loading, setLoading] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState<{ width: number; height: number }>({ width: 0, height: 0 });
  const [hoveredItem, setHoveredItem] = useState<HeatmapItem | null>(null);
  const [mobilePickedItem, setMobilePickedItem] = useState<HeatmapItem | null>(null);

  // 自定义云图编辑弹窗状态
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingPresetId, setEditingPresetId] = useState<string | null>(null);
  const [editorName, setEditorName] = useState("");
  const [editorSymbols, setEditorSymbols] = useState<string[]>([]);
  const [symQuery, setSymQuery] = useState("");
  const [symResults, setSymResults] = useState<SearchResult[]>([]);

  const loadHeatmap = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getMarketHeatmap(presetId, activeWatchlistGroupId);
      setHeatmap(res);
    } catch {
      setHeatmap(null);
    } finally {
      setLoading(false);
    }
  }, [presetId, activeWatchlistGroupId]);

  useEffect(() => {
    void loadHeatmap();
  }, [loadHeatmap]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect;
      if (r) {
        setSize({ width: Math.floor(r.width), height: Math.floor(r.height) });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!editorOpen) return;
    const timer = window.setTimeout(() => {
      api.searchSymbols(symQuery).then(setSymResults).catch(() => setSymResults([]));
    }, 180);
    return () => window.clearTimeout(timer);
  }, [editorOpen, symQuery]);

  const sectorLayouts = useMemo(() => {
    if (!heatmap || size.width <= 16 || size.height <= 16) return [];
    return computeSectorTreemap(
      heatmap.sectors,
      { x: 0, y: 0, width: size.width, height: size.height },
      weightMode,
      mode === "fullscreen" ? 22 : 18,
      mode === "fullscreen" ? 3 : 2
    );
  }, [heatmap, size, weightMode, mode]);

  const isCustomPreset = heatmapPresets.some((p) => p.id === presetId);

  const openCreateEditor = () => {
    setEditingPresetId(null);
    setEditorName("我的核心关注云图");
    setEditorSymbols(watchlist.slice(0, 8).map((w) => w.symbol));
    setSymQuery("");
    setEditorOpen(true);
  };

  const openEditCurrent = () => {
    const cur = heatmapPresets.find((p) => p.id === presetId);
    if (!cur) return;
    setEditingPresetId(cur.id);
    setEditorName(cur.name);
    setEditorSymbols([...cur.symbols]);
    setSymQuery("");
    setEditorOpen(true);
  };

  const handleSaveEditor = async () => {
    const name = editorName.trim();
    if (!name || editorSymbols.length === 0) return;
    if (editingPresetId) {
      await updateHeatmapPreset(editingPresetId, { name, symbols: editorSymbols });
      setPresetId(editingPresetId);
    } else {
      const created = await createHeatmapPreset(name, editorSymbols);
      setPresetId(created.id);
    }
    setEditorOpen(false);
    void loadHeatmap();
  };

  const handleTileClick = (item: HeatmapItem) => {
    if (mode === "mobile") {
      if (mobilePickedItem?.symbol === item.symbol) {
        setSymbol(item.symbol);
        setHeatmapFullscreen(false);
        onSelectSymbol?.();
      } else {
        setMobilePickedItem(item);
      }
      return;
    }
    setSymbol(item.symbol);
    if (mode === "fullscreen") {
      setHeatmapFullscreen(false);
    }
    onSelectSymbol?.();
  };

  const wrapperCls =
    mode === "fullscreen"
      ? "fixed inset-0 z-50 flex flex-col bg-[var(--tv-bg)] text-[var(--tv-text)]"
      : "flex-1 flex flex-col min-h-0 bg-[var(--tv-bg)] text-[var(--tv-text)]";

  return (
    <div className={wrapperCls} data-testid={`heatmap-view-${mode}`}>
      {/* 顶部控制条 */}
      <div className="px-2.5 py-2 border-b border-[var(--tv-border)] bg-[var(--tv-panel)] flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {mode === "fullscreen" && (
            <span className="font-bold text-sm text-[var(--tv-text)] mr-1">大盘云图 (Market Heatmap)</span>
          )}

          <select
            value={presetId}
            onChange={(e) => setPresetId(e.target.value)}
            aria-label="选择大盘云图标的池"
            className="px-2 py-1 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)] text-[11px] text-[var(--tv-text)]"
          >
            <option value="sp_core">标普核心板块池</option>
            <option value="nasdaq_core">纳指科技核心池</option>
            <option value="watchlist">我的自选云图</option>
            {heatmapPresets.map((p) => (
              <option key={p.id} value={p.id}>
                自定义: {p.name} ({p.symbols.length})
              </option>
            ))}
          </select>

          <button
            onClick={openCreateEditor}
            className="flex items-center gap-0.5 px-2 py-1 rounded border border-[var(--tv-border)] hover:border-[var(--tv-accent)] text-[11px] cursor-pointer"
            title="新建自定义云图"
          >
            <Plus className="w-3 h-3" />
            <span>自定义</span>
          </button>

          {isCustomPreset && (
            <>
              <button
                onClick={openEditCurrent}
                className="p-1 rounded border border-[var(--tv-border)] hover:bg-[var(--tv-panel-hover)] cursor-pointer"
                title="编辑当前自定义云图"
              >
                <Edit2 className="w-3 h-3" />
              </button>
              <button
                onClick={() => {
                  const delId = presetId;
                  setPresetId("sp_core");
                  void deleteHeatmapPreset(delId);
                }}
                className="p-1 rounded border border-[var(--tv-border)] hover:text-[#ef5350] cursor-pointer"
                title="删除当前自定义云图"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {/* 面积权重切换 */}
          <div className="flex rounded border border-[var(--tv-border)] overflow-hidden text-[11px]">
            {[
              { id: "market_cap" as const, label: "市值" },
              { id: "dollar_volume" as const, label: "成交额" },
              { id: "equal" as const, label: "等权" },
            ].map((w) => (
              <button
                key={w.id}
                onClick={() => setWeightMode(w.id)}
                className={`px-2 py-1 cursor-pointer ${
                  weightMode === w.id
                    ? "bg-[var(--tv-accent)] text-white font-medium"
                    : "text-[var(--tv-text-muted)] hover:text-[var(--tv-text)]"
                }`}
              >
                {w.label}
              </button>
            ))}
          </div>

          <button
            onClick={() => void loadHeatmap()}
            className="p-1.5 rounded border border-[var(--tv-border)] hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] cursor-pointer"
            title="刷新云图行情"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-[var(--tv-accent)]" : ""}`} />
          </button>

          {mode !== "mobile" && (
            <button
              onClick={() => setHeatmapFullscreen(mode !== "fullscreen")}
              className="flex items-center gap-1 px-2 py-1 rounded border border-[var(--tv-border)] hover:border-[var(--tv-accent)] text-[11px] cursor-pointer"
              title={mode === "fullscreen" ? "退出全屏云图 (Esc)" : "全屏大盘云图"}
            >
              {mode === "fullscreen" ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              <span>{mode === "fullscreen" ? "退出全屏" : "全屏"}</span>
            </button>
          )}
        </div>
      </div>

      {/* 图例色阶栏 */}
      <div className="px-2.5 py-1 border-b border-[var(--tv-border)]/70 bg-[var(--tv-panel)]/50 flex items-center justify-between text-[10px] text-[var(--tv-text-muted)] shrink-0">
        <span>
          {heatmap ? `${heatmap.preset_name} · ${heatmap.total_items} 标的 / ${heatmap.sectors.length} 板块` : "加载中..."}
        </span>
        <div className="flex items-center gap-1 font-mono">
          <span>-3%</span>
          {[-3.2, -1.6, -0.6, 0, 0.6, 1.6, 3.2].map((val) => (
            <span
              key={val}
              className="w-3.5 h-2.5 rounded-[2px] border border-black/20"
              style={{ backgroundColor: getChangeTileColor(val, colorScheme) }}
            />
          ))}
          <span>+3%</span>
        </div>
      </div>

      {/* 主矩形树图画布 */}
      <div ref={containerRef} className="relative flex-1 min-h-[260px] overflow-hidden select-none bg-[#0d1017]">
        {loading && !heatmap && (
          <div className="absolute inset-0 flex items-center justify-center text-xs text-[var(--tv-text-muted)]">
            正在构建市场矩形树图...
          </div>
        )}

        {sectorLayouts.map((sec) => (
          <div
            key={sec.sector.name}
            style={{
              left: sec.rect.x,
              top: sec.rect.y,
              width: sec.rect.width,
              height: sec.rect.height,
            }}
            className="absolute border border-[#0b0e14] bg-[#151924] overflow-hidden"
          >
            {sec.headerHeight > 0 && (
              <div
                style={{ height: sec.headerHeight }}
                className="px-1.5 flex items-center justify-between text-[10px] font-semibold bg-[#1a1f2c] text-[#d1d4dc] border-b border-[#0b0e14] truncate"
              >
                <span className="truncate">{sec.sector.name}</span>
                {sec.rect.width >= 110 && (
                  <span className="font-mono text-[9px] opacity-80 shrink-0 ml-1">
                    {sec.sector.avg_change_percent >= 0 ? "+" : ""}
                    {sec.sector.avg_change_percent.toFixed(2)}%
                  </span>
                )}
              </div>
            )}

            {sec.items.map((node) => {
              const item = node.data;
              const relX = node.x - sec.rect.x;
              const relY = node.y - sec.rect.y;
              const bg = getChangeTileColor(item.change_percent, colorScheme);
              const showSymbol = node.width >= 30 && node.height >= 20;
              const showPct = node.width >= 44 && node.height >= 34;
              const showPrice = node.width >= 76 && node.height >= 54;
              const fontSize =
                node.width >= 120 && node.height >= 78 ? "text-sm" : node.width >= 64 ? "text-xs" : "text-[10px]";

              return (
                <button
                  key={item.symbol}
                  type="button"
                  onClick={() => handleTileClick(item)}
                  onMouseEnter={() => setHoveredItem(item)}
                  onMouseLeave={() => setHoveredItem((cur) => (cur?.symbol === item.symbol ? null : cur))}
                  data-testid={`heatmap-tile-${item.symbol}`}
                  style={{
                    left: relX,
                    top: relY,
                    width: node.width,
                    height: node.height,
                    backgroundColor: bg,
                  }}
                  className="absolute border border-[#0b0e14] flex flex-col items-center justify-center p-0.5 text-white hover:brightness-110 hover:z-10 hover:ring-1 hover:ring-white/80 cursor-pointer transition-[filter] overflow-hidden"
                >
                  {showSymbol && <span className={`font-bold leading-tight truncate max-w-full ${fontSize}`}>{item.symbol}</span>}
                  {showPct && (
                    <span className="font-mono text-[10px] leading-tight opacity-95">
                      {item.change_percent >= 0 ? "+" : ""}
                      {item.change_percent.toFixed(2)}%
                    </span>
                  )}
                  {showPrice && item.price !== null && (
                    <span className="font-mono text-[10px] leading-tight opacity-80">{formatPrice(item.price)}</span>
                  )}
                </button>
              );
            })}
          </div>
        ))}

        {/* 桌面悬停信息浮层 */}
        {mode !== "mobile" && hoveredItem && (
          <div className="pointer-events-none absolute bottom-2 left-2 z-20 px-3 py-2 rounded-lg border border-[var(--tv-border)] bg-[var(--tv-panel)]/95 shadow-xl text-xs space-y-0.5 min-w-[210px]">
            <div className="flex items-center justify-between gap-3">
              <span className="font-bold text-[var(--tv-text)]">
                {hoveredItem.symbol} · {hoveredItem.name}
              </span>
              <span className="text-[10px] text-[var(--tv-text-muted)]">{hoveredItem.sector}</span>
            </div>
            <div className="flex items-center justify-between font-mono text-[11px]">
              <span>现价 {formatPrice(hoveredItem.price)}</span>
              <span>
                {hoveredItem.change_percent >= 0 ? "+" : ""}
                {hoveredItem.change_percent.toFixed(2)}%
              </span>
            </div>
            <div className="flex items-center justify-between text-[10px] text-[var(--tv-text-muted)] font-mono">
              <span>市值 {formatCap(hoveredItem.market_cap)}</span>
              <span>成交额 ${formatVolume(hoveredItem.dollar_volume)}</span>
            </div>
            <div className="text-[10px] text-[var(--tv-accent)]">点击色块直接切入主图看盘</div>
          </div>
        )}
      </div>

      {/* 手机端点击预览直达条 */}
      {mode === "mobile" && mobilePickedItem && (
        <div className="p-2.5 border-t border-[var(--tv-border)] bg-[var(--tv-panel)] flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <div className="font-semibold text-xs text-[var(--tv-text)] truncate">
              {mobilePickedItem.symbol} · {mobilePickedItem.name}
            </div>
            <div className="text-[11px] font-mono text-[var(--tv-text-muted)]">
              现价 {formatPrice(mobilePickedItem.price)} ·{" "}
              {mobilePickedItem.change_percent >= 0 ? "+" : ""}
              {mobilePickedItem.change_percent.toFixed(2)}% · 市值 {formatCap(mobilePickedItem.market_cap)}
            </div>
          </div>
          <button
            onClick={() => {
              setSymbol(mobilePickedItem.symbol);
              onSelectSymbol?.();
            }}
            className="px-3 py-1.5 rounded bg-[var(--tv-accent)] text-white text-xs font-medium shrink-0 cursor-pointer"
          >
            进入主图
          </button>
        </div>
      )}

      {/* 自定义云图弹窗 */}
      {editorOpen && (
        <div
          className="fixed inset-0 z-[60] bg-black/65 flex items-center justify-center p-4"
          onClick={() => setEditorOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-[var(--tv-border)] bg-[var(--tv-panel)] shadow-2xl p-4 space-y-3 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold text-sm text-[var(--tv-text)]">
                {editingPresetId ? "编辑自定义云图" : "新建自定义云图"}
              </span>
              <button onClick={() => setEditorOpen(false)} className="p-1 text-[var(--tv-text-muted)] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-[11px] text-[var(--tv-text-muted)] mb-1">云图名称</label>
              <input
                value={editorName}
                onChange={(e) => setEditorName(e.target.value)}
                placeholder="例如：AI 算力龙头"
                className="w-full px-2.5 py-1.5 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)] text-[var(--tv-text)] outline-none focus:border-[var(--tv-accent)]"
              />
            </div>

            <div>
              <label className="block text-[11px] text-[var(--tv-text-muted)] mb-1">
                已选标的 ({editorSymbols.length})
              </label>
              <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto p-1.5 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)]">
                {editorSymbols.map((sym) => (
                  <span
                    key={sym}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#2962ff26] border border-[var(--tv-accent)]/50 text-[var(--tv-text)]"
                  >
                    <span>{sym}</span>
                    <button
                      onClick={() => setEditorSymbols((list) => list.filter((s) => s !== sym))}
                      className="hover:text-[#ef5350] cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-[var(--tv-text-muted)] mb-1">搜索或点选添加标的</label>
              <div className="relative mb-1.5">
                <Search className="w-3.5 h-3.5 absolute left-2 top-1/2 -translate-y-1/2 text-[var(--tv-text-muted)]" />
                <input
                  value={symQuery}
                  onChange={(e) => setSymQuery(e.target.value)}
                  placeholder="搜索代码（如 AMD, AVGO, BTC-USD）..."
                  className="w-full pl-7 pr-2 py-1.5 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)] text-[var(--tv-text)] outline-none focus:border-[var(--tv-accent)]"
                />
              </div>
              <div className="max-h-36 overflow-y-auto divide-y divide-[var(--tv-border)]/40 border border-[var(--tv-border)] rounded bg-[var(--tv-bg)]">
                {symResults.map((r) => {
                  const checked = editorSymbols.includes(r.symbol);
                  return (
                    <button
                      key={r.symbol}
                      onClick={() =>
                        setEditorSymbols((list) =>
                          checked ? list.filter((s) => s !== r.symbol) : [...list, r.symbol]
                        )
                      }
                      className="w-full px-2.5 py-1.5 flex items-center justify-between hover:bg-[var(--tv-panel-hover)] cursor-pointer text-left"
                    >
                      <span className="truncate">
                        <strong className="text-[var(--tv-text)] mr-1.5">{r.symbol}</strong>
                        <span className="text-[var(--tv-text-muted)]">{r.name}</span>
                      </span>
                      <span className={checked ? "text-[#26a69a] font-semibold" : "text-[var(--tv-accent)]"}>
                        {checked ? "✓ 已选" : "+ 添加"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                onClick={() => setEditorOpen(false)}
                className="px-3 py-1.5 rounded border border-[var(--tv-border)] text-[var(--tv-text-muted)] cursor-pointer"
              >
                取消
              </button>
              <button
                disabled={!editorName.trim() || editorSymbols.length === 0}
                onClick={() => void handleSaveEditor()}
                className="px-3 py-1.5 rounded bg-[var(--tv-accent)] text-white font-medium disabled:opacity-40 cursor-pointer"
              >
                保存自定义云图
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
