export interface LogicalRange {
  from: number;
  to: number;
}

export interface NextVisibleRangeParams {
  seriesLength: number;
  prevRange: LogicalRange | null;
  isPrepended: boolean;
  prependedCount: number;
  isSameSeriesRebuild: boolean;
  containerWidth?: number;
  targetBarSpacingPx?: number;
  defaultVisibleBars?: number;
  rightMarginRatio?: number;
}

/**
 * チャートシリーズ再構築後の最適な表示論理レンジ（LogicalRange）を算出する。
 * - 過去データ先頭追加時：ユーザーの閲覧位置を prependedCount 分シフトして維持
 * - 同一銘柄・同一時間足での再構築時：既存レンジがデータ範囲内であれば維持
 * - 時間足・銘柄・セッション切替や初期表示時：MT5 風の細密倍率（約 2px/本）と右余白（約 10%）で最新足が収まるレンジへリセット
 */
export function computeNextVisibleLogicalRange({
  seriesLength,
  prevRange,
  isPrepended,
  prependedCount,
  isSameSeriesRebuild,
  containerWidth,
  targetBarSpacingPx = 2.0,
  defaultVisibleBars = 520,
  rightMarginRatio = 0.1,
}: NextVisibleRangeParams): LogicalRange | null {
  if (seriesLength <= 0) return null;

  if (isPrepended && prependedCount > 0 && prevRange) {
    return {
      from: prevRange.from + prependedCount,
      to: prevRange.to + prependedCount,
    };
  }

  if (isSameSeriesRebuild && prevRange) {
    const span = prevRange.to - prevRange.from;
    const overlaps = span > 0 && prevRange.to >= 0 && prevRange.from <= seriesLength - 1;
    if (overlaps) {
      return prevRange;
    }
  }

  const desiredBars =
    containerWidth && containerWidth > 120
      ? Math.max(120, Math.min(760, Math.round(containerWidth / Math.max(1.5, targetBarSpacingPx))))
      : defaultVisibleBars;
  const visibleCount = Math.min(seriesLength, Math.max(20, desiredBars));
  const rightPad = Math.max(2, Math.round(visibleCount * rightMarginRatio));
  const to = seriesLength - 1 + rightPad;
  const from = seriesLength >= 20 ? Math.max(-2, seriesLength - visibleCount) : seriesLength - 20;
  return { from, to };
}
