import { describe, expect, it } from "vitest";
import { computeBarCountdown, formatBarVolume, formatPrice, formatVolume, isVolumeUnavailable } from "../time";

describe("M8 时间与格式化工具", () => {
  it("可精确计算各周期 K 线收盘倒计时", () => {
    // 整 3 分钟后第 25 秒（距离 180s 收盘还剩 155s = 02:35）
    expect(computeBarCountdown("3m", 1700000100_000 + 180_000 - 155_000)).toMatch(/^\d{2}:\d{2}$/);
    const aligned3m = 180_000 * 10000;
    expect(computeBarCountdown("3m", aligned3m + 25_000)).toBe("02:35");
    expect(computeBarCountdown("5m", 300_000 * 10000 + 60_000)).toBe("04:00");
    expect(computeBarCountdown("1h", 3600_000 * 5000 + 5_000)).toBe("59:55");
    expect(computeBarCountdown("4h", 14400_000 * 1000 + 3600_000)).toBe("03:00:00");
    expect(computeBarCountdown("1wk", Date.now())).toBeNull();
  });

  it("可格式化价格与成交量", () => {
    expect(formatPrice(1234.56)).toBe("1,234.56");
    expect(formatPrice(18.234)).toBe("18.23");
    expect(formatVolume(2_500_000)).toBe("2.50M");
  });

  it("盘前盘后夜盘无量时返回无数据，常规时段零值仍显示 0", () => {
    expect(isVolumeUnavailable({ volume: 0, session: "pre" })).toBe(true);
    expect(formatBarVolume({ volume: 0, session: "pre" })).toBe("无数据");
    expect(formatBarVolume({ volume: 0, session: "post" })).toBe("无数据");
    expect(formatBarVolume({ volume: 0, session: "overnight" })).toBe("无数据");

    expect(isVolumeUnavailable({ volume: 0, session: "regular" })).toBe(false);
    expect(formatBarVolume({ volume: 0, session: "regular" })).toBe("0");

    expect(isVolumeUnavailable({ volume: 1500, session: "pre" })).toBe(false);
    expect(formatBarVolume({ volume: 1500, session: "pre" })).toBe("1.50K");
  });
});
