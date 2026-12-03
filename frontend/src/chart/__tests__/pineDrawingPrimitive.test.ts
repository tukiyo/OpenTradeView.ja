import { describe, expect, it } from "vitest";
import { computeLabelDrawRect } from "../PineDrawingPrimitive";

describe("computeLabelDrawRect", () => {
  const width = 1200;
  const height = 600;
  const bw = 120;
  const bh = 36;

  it("离开可视画布的历史信号气泡不再钳位到左侧或边缘，直接跳过绘制", () => {
    expect(
      computeLabelDrawRect({ x: -1200, y: 260, style: "style_label_down" }, bw, bh, width, height)
    ).toBeNull();
    expect(
      computeLabelDrawRect({ x: 1800, y: 260, style: "style_label_up" }, bw, bh, width, height)
    ).toBeNull();
    expect(
      computeLabelDrawRect({ x: 500, y: 900, style: "style_label_up" }, bw, bh, width, height)
    ).toBeNull();
  });

  it("可视区内的信号气泡保留真实锚点坐标", () => {
    const up = computeLabelDrawRect(
      { x: 420, y: 200, style: "style_label_up" },
      bw,
      bh,
      width,
      height
    );
    expect(up).toEqual({ bx: 420 - bw / 2, by: 206 });

    const down = computeLabelDrawRect(
      { x: 420, y: 200, style: "style_label_down" },
      bw,
      bh,
      width,
      height
    );
    expect(down).toEqual({ bx: 420 - bw / 2, by: 200 - bh - 6 });
  });

  it("靠近右侧边缘的浮动 HUD 保留画布内贴边保护", () => {
    const hud = computeLabelDrawRect(
      { x: 1180, y: 120, style: "style_label_left" },
      bw,
      bh,
      width,
      height
    );
    expect(hud).not.toBeNull();
    expect(hud!.bx).toBe(width - bw - 6);
    expect(hud!.bx + bw).toBeLessThanOrEqual(width - 6);
  });
});
