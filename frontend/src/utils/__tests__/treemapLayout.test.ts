import { describe, expect, it } from "vitest";
import type { HeatmapSector } from "../../types/market";
import { computeSectorTreemap, computeSquarifiedTreemap } from "../treemapLayout";

describe("Squarified Treemap 布局算法", () => {
  it("空数组返回空布局，单节点严密占满容器", () => {
    expect(computeSquarifiedTreemap([], { x: 0, y: 0, width: 400, height: 300 })).toEqual([]);
    const single = computeSquarifiedTreemap(
      [{ data: "AAPL", weight: 100 }],
      { x: 10, y: 20, width: 300, height: 200 }
    );
    expect(single).toHaveLength(1);
    expect(single[0]).toMatchObject({ data: "AAPL", x: 10, y: 20, width: 300, height: 200 });
  });

  it("多节点总面积严格守恒且全部落在容器边界内", () => {
    const rect = { x: 0, y: 0, width: 800, height: 500 };
    const nodes = computeSquarifiedTreemap(
      [
        { data: "A", weight: 500 },
        { data: "B", weight: 300 },
        { data: "C", weight: 150 },
        { data: "D", weight: 50 },
        { data: "E", weight: 0 }, // 自动兜底正权重
      ],
      rect
    );
    expect(nodes).toHaveLength(5);
    let totalArea = 0;
    for (const n of nodes) {
      expect(n.width).toBeGreaterThan(0);
      expect(n.height).toBeGreaterThan(0);
      expect(n.x).toBeGreaterThanOrEqual(rect.x - 1e-6);
      expect(n.y).toBeGreaterThanOrEqual(rect.y - 1e-6);
      expect(n.x + n.width).toBeLessThanOrEqual(rect.width + 1e-4);
      expect(n.y + n.height).toBeLessThanOrEqual(rect.height + 1e-4);
      totalArea += n.width * n.height;
    }
    expect(totalArea).toBeCloseTo(rect.width * rect.height, 2);
  });

  it("二层板块 Treemap 支持总市值、成交额与等权切换", () => {
    const sectors: HeatmapSector[] = [
      {
        name: "半导体",
        total_market_cap: 4000e9,
        total_dollar_volume: 10e9,
        avg_change_percent: 2.5,
        items: [
          {
            symbol: "NVDA",
            name: "NVIDIA",
            sector: "半导体",
            price: 140,
            prev_close: 135,
            change_percent: 3.7,
            volume: 50_000_000,
            dollar_volume: 7e9,
            market_cap: 3400e9,
          },
          {
            symbol: "AMD",
            name: "AMD",
            sector: "半导体",
            price: 130,
            prev_close: 132,
            change_percent: -1.5,
            volume: 20_000_000,
            dollar_volume: 3e9,
            market_cap: 600e9,
          },
        ],
      },
      {
        name: "软件",
        total_market_cap: 1000e9,
        total_dollar_volume: 10e9,
        avg_change_percent: 0.8,
        items: [
          {
            symbol: "MSFT",
            name: "Microsoft",
            sector: "软件",
            price: 420,
            prev_close: 416,
            change_percent: 0.96,
            volume: 23_000_000,
            dollar_volume: 10e9,
            market_cap: 1000e9,
          },
        ],
      },
    ];

    const mcapLayout = computeSectorTreemap(sectors, { x: 0, y: 0, width: 1000, height: 600 }, "market_cap");
    expect(mcapLayout).toHaveLength(2);
    const semiArea = mcapLayout[0].rect.width * mcapLayout[0].rect.height;
    const softArea = mcapLayout[1].rect.width * mcapLayout[1].rect.height;
    expect(semiArea).toBeGreaterThan(softArea * 3);

    const equalLayout = computeSectorTreemap(sectors, { x: 0, y: 0, width: 1000, height: 600 }, "equal");
    // 半导体 2 只 vs 软件 1 只，等权下比例约为 2:1
    const eqSemi = equalLayout.find((s) => s.sector.name === "半导体")!.rect;
    const eqSoft = equalLayout.find((s) => s.sector.name === "软件")!.rect;
    expect((eqSemi.width * eqSemi.height) / (eqSoft.width * eqSoft.height)).toBeCloseTo(2, 0);
  });
});
