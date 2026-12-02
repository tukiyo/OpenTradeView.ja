import { describe, expect, it } from "vitest";
import type { Bar } from "../../types/market";
import { runPineScript } from "../pineRunner";

function makeSyntheticBars(count = 70): Bar[] {
  const base = 1700000000;
  const out: Bar[] = [];
  for (let i = 0; i < count; i++) {
    const close = 100 + Math.sin(i / 4) * 12 + i * 0.25;
    out.push({
      ts: base + i * 86400,
      open: close - 0.5,
      high: close + 1.2,
      low: close - 1.2,
      close,
      volume: 10000 + i * 50,
      session: "regular",
      trade_date: "2024-01-01",
    });
  }
  return out;
}

describe("PineTS 脚本引擎运行器", () => {
  it("可执行 Pine v5 指标并输出叠加曲线", async () => {
    const bars = makeSyntheticBars(60);
    const code = `
//@version=5
indicator("双EMA", overlay=true)
e1 = ta.ema(close, 5)
e2 = ta.ema(close, 15)
plot(e1, title="EMA5", color=color.orange)
plot(e2, title="EMA15", color=color.blue)
`;
    const res = await runPineScript(code, bars, "AAPL", "1d");
    expect(res.plots.length).toBe(2);
    expect(res.plots[0].pane).toBe("main");
    expect(res.plots[0].data.length).toBeGreaterThan(40);
    expect(res.plots[0].data[0].time).toBeLessThan(2e10); // 验证已转为 Unix 秒
  });

  it("可执行 Pine v5 策略并产出买卖点标记与绩效指标", async () => {
    const bars = makeSyntheticBars(80);
    const code = `
//@version=5
strategy("SMA Cross", overlay=true, initial_capital=100000, default_qty_type=strategy.percent_of_equity, default_qty_value=95)
fast = ta.sma(close, 5)
slow = ta.sma(close, 15)
plot(fast, title="Fast")
plot(slow, title="Slow")
if ta.crossover(fast, slow)
    strategy.entry("Long", strategy.long)
if ta.crossunder(fast, slow)
    strategy.close("Long")
`;
    const res = await runPineScript(code, bars, "AAPL", "1d");
    expect(res.metrics).not.toBeNull();
    expect(res.trades.length).toBeGreaterThanOrEqual(1);
    expect(res.markers.length).toBeGreaterThanOrEqual(2);
    expect(res.equityCurve.length).toBe(80);
  });
});
