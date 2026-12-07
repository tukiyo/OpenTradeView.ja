import type { Quote, WatchlistFlagColor, WatchlistItem } from "../types/market";

export type WatchlistSortKey =
  | "manual"
  | "change_percent_desc"
  | "change_percent_asc"
  | "change_desc"
  | "change_asc";

export function getVisibleWatchlist(
  watchlist: WatchlistItem[],
  activeGroupId: string,
  activeFlagFilter: WatchlistFlagColor | "all",
  quotes: Record<string, Quote>,
  sortKey: WatchlistSortKey
): WatchlistItem[] {
  const filtered = watchlist.filter(
    (it) =>
      (activeGroupId === "all" || (it.group_id || "default") === activeGroupId) &&
      (activeFlagFilter === "all" || it.flag_color === activeFlagFilter)
  );
  return sortWatchlistByQuotes(filtered, quotes, sortKey);
}

/**
 * 表示中ウォッチリストの現在銘柄から上下キーで次/前の銘柄へ移動する（端ではループ）。
 */
export function stepWatchlistSymbol(
  visibleSymbols: string[],
  currentSymbol: string,
  direction: "up" | "down"
): string | null {
  if (visibleSymbols.length === 0) return null;
  const clean = currentSymbol.trim().toUpperCase();
  const idx = visibleSymbols.findIndex((s) => s.trim().toUpperCase() === clean);
  if (idx < 0) {
    return direction === "down" ? visibleSymbols[0] : visibleSymbols[visibleSymbols.length - 1];
  }
  if (visibleSymbols.length === 1) return visibleSymbols[0];
  const nextIdx =
    direction === "down"
      ? (idx + 1) % visibleSymbols.length
      : (idx - 1 + visibleSymbols.length) % visibleSymbols.length;
  return visibleSymbols[nextIdx];
}

export function sortWatchlistByQuotes(
  items: WatchlistItem[],
  quotes: Record<string, Quote>,
  sortKey: WatchlistSortKey
): WatchlistItem[] {
  if (sortKey === "manual" || items.length <= 1) return items;

  const isPercent = sortKey === "change_percent_desc" || sortKey === "change_percent_asc";
  const isDesc = sortKey === "change_percent_desc" || sortKey === "change_desc";

  const getMetric = (symbol: string): number | null => {
    const q = quotes[symbol];
    if (!q) return null;
    const raw = isPercent ? q.change_percent : q.change;
    return typeof raw === "number" && Number.isFinite(raw) ? raw : null;
  };

  return [...items].sort((a, b) => {
    const va = getMetric(a.symbol);
    const vb = getMetric(b.symbol);
    if (va === null && vb === null) return a.sort_order - b.sort_order;
    if (va === null) return 1;
    if (vb === null) return -1;
    if (va === vb) return a.sort_order - b.sort_order;
    return isDesc ? vb - va : va - vb;
  });
}

/**
 * 指定された表示サブセットのスロット内のみで銘柄順を並べ替え、他グループのスロット位置を維持したまま sort_order を再採番します。
 */
export function reorderSubsetInWatchlist(
  allItems: WatchlistItem[],
  subsetSymbols: string[],
  nextSubsetSymbols: string[]
): WatchlistItem[] {
  if (subsetSymbols.length !== nextSubsetSymbols.length || subsetSymbols.length === 0) {
    return allItems;
  }

  const unchanged = subsetSymbols.every((sym, idx) => sym === nextSubsetSymbols[idx]);
  if (unchanged) return allItems;

  const subsetSet = new Set(subsetSymbols);
  const itemBySymbol = new Map<string, WatchlistItem>();
  const slotIndices: number[] = [];

  allItems.forEach((item, idx) => {
    if (subsetSet.has(item.symbol)) {
      slotIndices.push(idx);
      itemBySymbol.set(item.symbol, item);
    }
  });

  if (slotIndices.length !== nextSubsetSymbols.length) {
    return allItems;
  }

  const next = [...allItems];
  for (let i = 0; i < slotIndices.length; i++) {
    const targetItem = itemBySymbol.get(nextSubsetSymbols[i]);
    if (!targetItem) return allItems;
    next[slotIndices[i]] = targetItem;
  }

  return next.map((item, idx) => (item.sort_order === idx ? item : { ...item, sort_order: idx }));
}

/**
 * sourceSymbol を targetSymbol の前または後ろへ移動し、全体を再採番したウォッチリストを返します。
 */
export function moveSymbolRelative(
  allItems: WatchlistItem[],
  visibleSymbols: string[],
  sourceSymbol: string,
  targetSymbol: string,
  position: "before" | "after"
): WatchlistItem[] {
  if (sourceSymbol === targetSymbol) return allItems;
  const srcIdx = visibleSymbols.indexOf(sourceSymbol);
  const tgtIdx = visibleSymbols.indexOf(targetSymbol);
  if (srcIdx < 0 || tgtIdx < 0) return allItems;

  const nextVisible = [...visibleSymbols];
  const [moved] = nextVisible.splice(srcIdx, 1);
  const nextTargetIdx = nextVisible.indexOf(targetSymbol);
  if (nextTargetIdx < 0) return allItems;

  const insertIdx = position === "before" ? nextTargetIdx : nextTargetIdx + 1;
  nextVisible.splice(insertIdx, 0, moved);

  return reorderSubsetInWatchlist(allItems, visibleSymbols, nextVisible);
}

/**
 * 表示リスト内で指定銘柄を1つ上・1つ下、または先頭へ移動します。
 */
export function moveSymbolByStep(
  allItems: WatchlistItem[],
  visibleSymbols: string[],
  symbol: string,
  direction: "up" | "down" | "top"
): WatchlistItem[] {
  const idx = visibleSymbols.indexOf(symbol);
  if (idx < 0) return allItems;

  const nextVisible = [...visibleSymbols];
  if (direction === "up") {
    if (idx === 0) return allItems;
    [nextVisible[idx - 1], nextVisible[idx]] = [nextVisible[idx], nextVisible[idx - 1]];
  } else if (direction === "down") {
    if (idx >= visibleSymbols.length - 1) return allItems;
    [nextVisible[idx], nextVisible[idx + 1]] = [nextVisible[idx + 1], nextVisible[idx]];
  } else {
    if (idx === 0) return allItems;
    const [moved] = nextVisible.splice(idx, 1);
    nextVisible.unshift(moved);
  }

  return reorderSubsetInWatchlist(allItems, visibleSymbols, nextVisible);
}
