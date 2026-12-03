import { describe, expect, it } from "vitest";
import type { WatchlistItem } from "../../types/market";
import { moveSymbolByStep, moveSymbolRelative, reorderSubsetInWatchlist } from "../watchlistOrder";

function makeItem(symbol: string, group_id: string, sort_order: number): WatchlistItem {
  return {
    symbol,
    name: symbol,
    category: group_id,
    sort_order,
    added_at: 1700000000 + sort_order,
    group_id,
    flag_color: null,
  };
}

describe("watchlistOrder", () => {
  const sample: WatchlistItem[] = [
    makeItem("QQQ", "g1", 0),
    makeItem("NVDA", "g2", 1),
    makeItem("SPY", "g1", 2),
    makeItem("TSLA", "g2", 3),
    makeItem("SOXL", "g1", 4),
  ];

  it("仅在当前分组子集内拖拽重排，其他分组相对位置完全保持不变", () => {
    const g1Visible = ["QQQ", "SPY", "SOXL"];

    // 向上拖：把 SOXL 拖到 QQQ 前面（before）
    const movedUp = moveSymbolRelative(sample, g1Visible, "SOXL", "QQQ", "before");
    expect(movedUp.map((w) => w.symbol)).toEqual(["SOXL", "NVDA", "QQQ", "TSLA", "SPY"]);
    expect(movedUp.map((w) => w.sort_order)).toEqual([0, 1, 2, 3, 4]);

    // 向下拖：把 QQQ 拖到 SOXL 后面（after）
    const movedDown = moveSymbolRelative(sample, g1Visible, "QQQ", "SOXL", "after");
    expect(movedDown.map((w) => w.symbol)).toEqual(["SPY", "NVDA", "SOXL", "TSLA", "QQQ"]);

    // 拖到自身位置不变时直接返回原数组引用
    expect(moveSymbolRelative(sample, g1Visible, "QQQ", "QQQ", "before")).toBe(sample);
    expect(moveSymbolRelative(sample, g1Visible, "QQQ", "SPY", "before")).toBe(sample);
  });

  it("支持置顶、上移与下移快捷步进排序并守住首尾边界", () => {
    const g1Visible = ["QQQ", "SPY", "SOXL"];

    const upRes = moveSymbolByStep(sample, g1Visible, "SOXL", "up");
    expect(upRes.filter((w) => w.group_id === "g1").map((w) => w.symbol)).toEqual(["QQQ", "SOXL", "SPY"]);

    const downRes = moveSymbolByStep(sample, g1Visible, "QQQ", "down");
    expect(downRes.filter((w) => w.group_id === "g1").map((w) => w.symbol)).toEqual(["SPY", "QQQ", "SOXL"]);

    const topRes = moveSymbolByStep(sample, g1Visible, "SOXL", "top");
    expect(topRes.filter((w) => w.group_id === "g1").map((w) => w.symbol)).toEqual(["SOXL", "QQQ", "SPY"]);
    expect(topRes.filter((w) => w.group_id === "g2").map((w) => w.symbol)).toEqual(["NVDA", "TSLA"]);

    // 首项置顶/上移与末项下移均不越界
    expect(moveSymbolByStep(sample, g1Visible, "QQQ", "up")).toBe(sample);
    expect(moveSymbolByStep(sample, g1Visible, "QQQ", "top")).toBe(sample);
    expect(moveSymbolByStep(sample, g1Visible, "SOXL", "down")).toBe(sample);
  });

  it("子集参数异常时安全返回原数组", () => {
    expect(reorderSubsetInWatchlist(sample, ["QQQ"], ["QQQ", "SPY"])).toBe(sample);
    expect(reorderSubsetInWatchlist(sample, [], [])).toBe(sample);
  });
});
