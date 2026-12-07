import { describe, expect, it } from "vitest";
import { computeNextVisibleLogicalRange } from "../chartViewport";

describe("computeNextVisibleLogicalRange", () => {
  it("時間足切替で本数が減った場合（1200本 -> 300本）に MT5 風の初期倍率と右余白（約10%）で表示へリセットする", () => {
    const next = computeNextVisibleLogicalRange({
      seriesLength: 300,
      prevRange: { from: 1080, to: 1205 },
      isPrepended: false,
      prependedCount: 0,
      isSameSeriesRebuild: false,
    });
    // visibleCount = 300, rightPad = round(300 * 0.1) = 30 -> to = 299 + 30 = 329
    expect(next).toEqual({ from: 0, to: 329 });
  });

  it("時間足切替で本数が増えた場合（300本 -> 1200本）や画面幅指定時にも約 2px/本 の MT5 細密倍率と約10%の右余白で表示する", () => {
    const next = computeNextVisibleLogicalRange({
      seriesLength: 1200,
      prevRange: { from: 0, to: 329 },
      isPrepended: false,
      prependedCount: 0,
      isSameSeriesRebuild: false,
      containerWidth: 1120,
    });
    // 1120 / 2 = 560 本表示 + 右余白 56 本（10%）
    expect(next).toEqual({ from: 640, to: 1255 });
  });

  it("過去データ先頭追加時は表示位置を prependedCount 分だけシフトして維持する", () => {
    const next = computeNextVisibleLogicalRange({
      seriesLength: 500,
      prevRange: { from: 10, to: 130 },
      isPrepended: true,
      prependedCount: 200,
      isSameSeriesRebuild: true,
    });
    expect(next).toEqual({ from: 210, to: 330 });
  });

  it("同一銘柄・同一時間足の再構築時は有効な既存レンジを維持し、範囲外なら自動復旧する", () => {
    const preserved = computeNextVisibleLogicalRange({
      seriesLength: 300,
      prevRange: { from: 100, to: 220 },
      isPrepended: false,
      prependedCount: 0,
      isSameSeriesRebuild: true,
    });
    expect(preserved).toEqual({ from: 100, to: 220 });

    const recovered = computeNextVisibleLogicalRange({
      seriesLength: 300,
      prevRange: { from: 900, to: 1020 },
      isPrepended: false,
      prependedCount: 0,
      isSameSeriesRebuild: true,
    });
    expect(recovered).toEqual({ from: 0, to: 329 });
  });

  it("少数本数（例: 10本・40本）でも左端に押し出されず適正な幅で表示する", () => {
    expect(
      computeNextVisibleLogicalRange({
        seriesLength: 40,
        prevRange: { from: 500, to: 620 },
        isPrepended: false,
        prependedCount: 0,
        isSameSeriesRebuild: false,
      })
    ).toEqual({ from: 0, to: 43 });

    expect(
      computeNextVisibleLogicalRange({
        seriesLength: 10,
        prevRange: null,
        isPrepended: false,
        prependedCount: 0,
        isSameSeriesRebuild: false,
      })
    ).toEqual({ from: -10, to: 11 });
  });
});
