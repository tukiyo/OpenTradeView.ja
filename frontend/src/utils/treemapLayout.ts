import type { HeatmapItem, HeatmapSector, HeatmapWeightMode } from "../types/market";

export interface TreemapRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TreemapWeightedInput<T> {
  data: T;
  weight: number;
}

export interface TreemapLayoutNode<T> {
  data: T;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SectorTreemapLayout {
  sector: HeatmapSector;
  rect: TreemapRect;
  headerHeight: number;
  items: TreemapLayoutNode<HeatmapItem>[];
}

function worstAspectRatio(areas: number[], sideLen: number): number {
  if (areas.length === 0 || sideLen <= 0) return Infinity;
  const total = areas.reduce((acc, a) => acc + a, 0);
  if (total <= 0) return Infinity;
  let maxA = -Infinity;
  let minA = Infinity;
  for (const a of areas) {
    if (a > maxA) maxA = a;
    if (a < minA) minA = a;
  }
  const s2 = sideLen * sideLen;
  const t2 = total * total;
  return Math.max((s2 * maxA) / t2, t2 / (s2 * Math.max(minA, 1e-9)));
}

function layoutRow<T>(
  row: Array<{ data: T; area: number }>,
  rem: TreemapRect,
  horizontalSplit: boolean,
  out: TreemapLayoutNode<T>[]
): TreemapRect {
  const rowArea = row.reduce((acc, r) => acc + r.area, 0);
  if (rowArea <= 0 || rem.width <= 0 || rem.height <= 0) return rem;

  if (horizontalSplit) {
    // 短边为 height，在左侧切出一列宽度为 stripW 的竖条
    const stripW = Math.min(rem.width, rowArea / rem.height);
    let cy = rem.y;
    for (let i = 0; i < row.length; i++) {
      const h = i === row.length - 1 ? rem.y + rem.height - cy : row[i].area / Math.max(stripW, 1e-6);
      out.push({
        data: row[i].data,
        x: rem.x,
        y: cy,
        width: Math.max(0, stripW),
        height: Math.max(0, h),
      });
      cy += h;
    }
    return {
      x: rem.x + stripW,
      y: rem.y,
      width: Math.max(0, rem.width - stripW),
      height: rem.height,
    };
  }

  // 短边为 width，在顶部切出一行高度为 stripH 的横条
  const stripH = Math.min(rem.height, rowArea / rem.width);
  let cx = rem.x;
  for (let i = 0; i < row.length; i++) {
    const w = i === row.length - 1 ? rem.x + rem.width - cx : row[i].area / Math.max(stripH, 1e-6);
    out.push({
      data: row[i].data,
      x: cx,
      y: rem.y,
      width: Math.max(0, w),
      height: Math.max(0, stripH),
    });
    cx += w;
  }
  return {
    x: rem.x,
    y: rem.y + stripH,
    width: rem.width,
    height: Math.max(0, rem.height - stripH),
  };
}

/**
 * 标准 Squarified Treemap 布局算法（Bruls, Huizing, van Wijk 2000）。
 * 保证所有节点严密填满输入矩形、面积严格正比于权重且尽量接近正方形。
 */
export function computeSquarifiedTreemap<T>(
  inputs: TreemapWeightedInput<T>[],
  rect: TreemapRect
): TreemapLayoutNode<T>[] {
  if (inputs.length === 0 || rect.width <= 0 || rect.height <= 0) return [];

  const sanitized = inputs
    .map((item) => ({
      data: item.data,
      weight: Number.isFinite(item.weight) && item.weight > 0 ? item.weight : 1,
    }))
    .sort((a, b) => b.weight - a.weight);

  const totalWeight = sanitized.reduce((acc, item) => acc + item.weight, 0);
  const totalArea = rect.width * rect.height;
  const scaled = sanitized.map((item) => ({
    data: item.data,
    area: (item.weight / totalWeight) * totalArea,
  }));

  const out: TreemapLayoutNode<T>[] = [];
  let rem: TreemapRect = { ...rect };
  let row: Array<{ data: T; area: number }> = [];

  for (const item of scaled) {
    if (rem.width <= 0.01 || rem.height <= 0.01) break;
    const shortSide = Math.min(rem.width, rem.height);
    if (row.length === 0) {
      row.push(item);
      continue;
    }
    const curAreas = row.map((r) => r.area);
    const nextAreas = [...curAreas, item.area];
    if (worstAspectRatio(nextAreas, shortSide) <= worstAspectRatio(curAreas, shortSide)) {
      row.push(item);
    } else {
      const horizontalSplit = rem.width >= rem.height;
      rem = layoutRow(row, rem, horizontalSplit, out);
      row = [item];
    }
  }

  if (row.length > 0 && rem.width > 0 && rem.height > 0) {
    layoutRow(row, rem, rem.width >= rem.height, out);
  }

  return out;
}

export function getHeatmapItemWeight(item: HeatmapItem, mode: HeatmapWeightMode): number {
  if (mode === "equal") return 1;
  if (mode === "dollar_volume") return Math.max(item.dollar_volume || 0, 1);
  return Math.max(item.market_cap || 0, 1e6);
}

/**
 * 二层大盘云图 Treemap 布局：先对板块切分区域，再对每个板块内标的切分色块。
 */
export function computeSectorTreemap(
  sectors: HeatmapSector[],
  rect: TreemapRect,
  weightMode: HeatmapWeightMode,
  headerHeight = 20,
  gap = 2
): SectorTreemapLayout[] {
  if (sectors.length === 0 || rect.width <= 0 || rect.height <= 0) return [];

  const sectorInputs = sectors
    .filter((s) => s.items.length > 0)
    .map((sector) => ({
      data: sector,
      weight: sector.items.reduce((acc, it) => acc + getHeatmapItemWeight(it, weightMode), 0),
    }));

  const sectorNodes = computeSquarifiedTreemap(sectorInputs, rect);

  return sectorNodes.map((node) => {
    const innerRect: TreemapRect = {
      x: node.x + gap / 2,
      y: node.y + gap / 2,
      width: Math.max(0, node.width - gap),
      height: Math.max(0, node.height - gap),
    };
    const effectiveHeader =
      innerRect.height >= headerHeight + 18 && innerRect.width >= 48 ? headerHeight : 0;
    const contentRect: TreemapRect = {
      x: innerRect.x,
      y: innerRect.y + effectiveHeader,
      width: innerRect.width,
      height: Math.max(0, innerRect.height - effectiveHeader),
    };
    const itemInputs = node.data.items.map((item) => ({
      data: item,
      weight: getHeatmapItemWeight(item, weightMode),
    }));
    const itemNodes = computeSquarifiedTreemap(itemInputs, contentRect);
    return {
      sector: node.data,
      rect: innerRect,
      headerHeight: effectiveHeader,
      items: itemNodes,
    };
  });
}
