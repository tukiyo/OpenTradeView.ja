import type { WatchlistItem } from "../types/market";

/**
 * 仅在指定可见子集的原槽位内部重排标的顺序，其余分组标的槽位保持不变并统一重编 sort_order。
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
 * 将 sourceSymbol 移动到 targetSymbol 的前方或后方，并返回全局重编后的自选列表。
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
 * 在可见列表内将指定标的上移一位、下移一位或置顶。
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
