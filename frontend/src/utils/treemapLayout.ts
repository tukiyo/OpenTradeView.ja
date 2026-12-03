import type { HeatmapItem, HeatmapSector, HeatmapWeightMode } from "../types/market";

export interface TreemapRect { x: number; y: number; width: number; height: number; }
export interface TreemapWeightedInput<T> { data: T; weight: number; }
export interface TreemapLayoutNode<T> { data: T; x: number; y: number; width: number; height: number; }
export interface SectorTreemapLayout { sector: HeatmapSector; rect: TreemapRect; headerHeight: number; items: TreemapLayoutNode<HeatmapItem>[]; }

function worstAspectRatio(areas: number[], sideLen: number): number {
  if (areas.length === 0 || sideLen <= 0) return Infinity;
  let total = 0, maxA = -Infinity, minA = Infinity;
  for (const a of areas) { total += a; if (a > maxA) maxA = a; if (a < minA) minA = a; }
  if (total <= 0) return Infinity;
  const s2 = sideLen * sideLen, t2 = total * total;
  return Math.max((s2 * maxA) / t2, t2 / (s2 * Math.max(minA, 1e-9)));
}

function layoutRow<T>(row: Array<{ data: T; area: number }>, rem: TreemapRect, horizontalSplit: boolean, out: TreemapLayoutNode<T>[]): TreemapRect {
  const rowArea = row.reduce((acc, r) => acc + r.area, 0);
  if (rowArea <= 0 || rem.width <= 0 || rem.height <= 0) return rem;
  const strip = horizontalSplit ? Math.min(rem.width, rowArea / rem.height) : Math.min(rem.height, rowArea / rem.width);
  let cursor = horizontalSplit ? rem.y : rem.x;
  const limit = horizontalSplit ? rem.y + rem.height : rem.x + rem.width;
  for (let i = 0; i < row.length; i++) {
    const span = i === row.length - 1 ? limit - cursor : row[i].area / Math.max(strip, 1e-6);
    out.push(horizontalSplit
      ? { data: row[i].data, x: rem.x, y: cursor, width: Math.max(0, strip), height: Math.max(0, span) }
      : { data: row[i].data, x: cursor, y: rem.y, width: Math.max(0, span), height: Math.max(0, strip) });
    cursor += span;
  }
  return horizontalSplit
    ? { x: rem.x + strip, y: rem.y, width: Math.max(0, rem.width - strip), height: rem.height }
    : { x: rem.x, y: rem.y + strip, width: rem.width, height: Math.max(0, rem.height - strip) };
}

export function computeSquarifiedTreemap<T>(inputs: TreemapWeightedInput<T>[], rect: TreemapRect): TreemapLayoutNode<T>[] {
  if (inputs.length === 0 || rect.width <= 0 || rect.height <= 0) return [];
  const sanitized = inputs.map((it) => ({ data: it.data, weight: Number.isFinite(it.weight) && it.weight > 0 ? it.weight : 1 })).sort((a, b) => b.weight - a.weight);
  const totalWeight = sanitized.reduce((acc, it) => acc + it.weight, 0);
  const scaled = sanitized.map((it) => ({ data: it.data, area: (it.weight / totalWeight) * (rect.width * rect.height) }));
  const out: TreemapLayoutNode<T>[] = [];
  let rem: TreemapRect = { ...rect };
  let row: Array<{ data: T; area: number }> = [];
  for (const item of scaled) {
    if (rem.width <= 0.01 || rem.height <= 0.01) break;
    const shortSide = Math.min(rem.width, rem.height);
    if (row.length === 0) { row.push(item); continue; }
    const curAreas = row.map((r) => r.area);
    if (worstAspectRatio([...curAreas, item.area], shortSide) <= worstAspectRatio(curAreas, shortSide)) row.push(item);
    else { rem = layoutRow(row, rem, rem.width >= rem.height, out); row = [item]; }
  }
  if (row.length > 0 && rem.width > 0 && rem.height > 0) layoutRow(row, rem, rem.width >= rem.height, out);
  return out;
}

export function getHeatmapItemWeight(item: HeatmapItem, mode: HeatmapWeightMode): number {
  if (mode === "equal") return 1;
  if (mode === "dollar_volume") return Math.max(item.dollar_volume || 0, 1);
  return Math.max(item.market_cap || 0, 1e6);
}

export function computeSectorTreemap(sectors: HeatmapSector[], rect: TreemapRect, weightMode: HeatmapWeightMode, headerHeight = 20, gap = 2): SectorTreemapLayout[] {
  if (sectors.length === 0 || rect.width <= 0 || rect.height <= 0) return [];
  const sectorInputs = sectors.filter((s) => s.items.length > 0).map((sector) => ({
    data: sector, weight: sector.items.reduce((acc, it) => acc + getHeatmapItemWeight(it, weightMode), 0),
  }));
  return computeSquarifiedTreemap(sectorInputs, rect).map((node) => {
    const innerRect: TreemapRect = { x: node.x + gap / 2, y: node.y + gap / 2, width: Math.max(0, node.width - gap), height: Math.max(0, node.height - gap) };
    const effectiveHeader = innerRect.height >= headerHeight + 18 && innerRect.width >= 48 ? headerHeight : 0;
    const contentRect: TreemapRect = { x: innerRect.x, y: innerRect.y + effectiveHeader, width: innerRect.width, height: Math.max(0, innerRect.height - effectiveHeader) };
    const items = computeSquarifiedTreemap(node.data.items.map((item) => ({ data: item, weight: getHeatmapItemWeight(item, weightMode) })), contentRect);
    return { sector: node.data, rect: innerRect, headerHeight: effectiveHeader, items };
  });
}
