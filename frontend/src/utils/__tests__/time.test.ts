import { describe, expect, it } from "vitest";
import { computeBarCountdown, DEFAULT_DOCUMENT_TITLE, formatAxisTickMark, formatBarVolume, formatDocumentTitle, formatPrice, formatVolume, isVolumeUnavailable } from "../time";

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

  it("プレ/時間外/夜間取引で出来高0のときはデータなしを返し、立会中の0は 0 を表示する", () => {
    expect(isVolumeUnavailable({ volume: 0, session: "pre" })).toBe(true);
    expect(formatBarVolume({ volume: 0, session: "pre" })).toBe("データなし");
    expect(formatBarVolume({ volume: 0, session: "post" })).toBe("データなし");
    expect(formatBarVolume({ volume: 0, session: "overnight" })).toBe("データなし");

    expect(isVolumeUnavailable({ volume: 0, session: "regular" })).toBe(false);
    expect(formatBarVolume({ volume: 0, session: "regular" })).toBe("0");

    expect(isVolumeUnavailable({ volume: 1500, session: "pre" })).toBe(false);
    expect(formatBarVolume({ volume: 1500, session: "pre" })).toBe("1.50K");
  });

  it("formatAxisTickMark は選択タイムゾーン（JST/ET 等）に従って厳密にフォーマットする", () => {
    // 2026-12-04 00:59:00 UTC = 2026-12-04 09:59:00 Asia/Tokyo = 2026-12-03 19:59:00 ET (EST UTC-5)
    const tsUtcMidnightPlus59 = Math.floor(Date.UTC(2026, 11, 4, 0, 59, 0) / 1000);
    expect(formatAxisTickMark(tsUtcMidnightPlus59, "Asia/Tokyo", 3)).toBe("09:59");
    expect(formatAxisTickMark(tsUtcMidnightPlus59, "America/New_York", 3)).toBe("19:59");
    expect(formatAxisTickMark(tsUtcMidnightPlus59, "Asia/Shanghai", 3)).toBe("08:59");
    expect(formatAxisTickMark(tsUtcMidnightPlus59, "America/New_York", 4)).toBe("19:59:00");
    expect(formatAxisTickMark(tsUtcMidnightPlus59, "America/New_York", 2)).toBe("12/03");
  });

  it("formatDocumentTitle が TradingView 風のブラウザタブ価格タイトルを生成する", () => {
    expect(formatDocumentTitle("BTC-USD", 46002.2, 1.35)).toBe("BTC-USD 46,002.20 ▲ +1.35% — OpenTradeView");
    expect(formatDocumentTitle("GC=F", 3788.71, -0.15)).toBe("GC=F 3,788.71 ▼ −0.15% — OpenTradeView");
    expect(formatDocumentTitle("7203.T", 2850, 0)).toBe("7203.T 2,850.00 0.00% — OpenTradeView");
    expect(formatDocumentTitle("AAPL", 215.4, null)).toBe("AAPL 215.40 — OpenTradeView");
    expect(formatDocumentTitle("", null, null)).toBe(DEFAULT_DOCUMENT_TITLE);
  });
});
