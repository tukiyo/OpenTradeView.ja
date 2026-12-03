import { describe, expect, it } from "vitest";
import {
  localizePineGroup,
  localizePineInput,
  localizePineOption,
  localizePineScriptTitle,
} from "../pineInputI18n";

const ASM_GROUPS = [
  "Engine",
  "Signal Thresholds",
  "Filters",
  "Risk Model",
  "Scoring Weights",
  "Zones",
  "Visual",
  "Dashboard",
  "Alerts",
];

const ASM_INPUT_TITLES = [
  "Core Lookback",
  "Swing Confirmation Length",
  "ATR Length",
  "Fast EMA",
  "Mid EMA",
  "Slow EMA",
  "ADX Length",
  "Score Smoothing",
  "Entry Threshold",
  "Strong Entry Threshold",
  "Exit Threshold",
  "Bias Edge",
  "Signal Cooldown (bars)",
  "Use Higher-Timeframe Alignment",
  "Higher-Timeframe",
  "Avoid Choppy Regime",
  "Use Session Filter",
  "Allowed Session",
  "Minimum R:R",
  "Base Stop ATR",
  "Trail ATR",
  "Trail Lookback",
  "TP1 R Multiple",
  "TP2 R Multiple",
  "TP3 R Multiple",
  "Clear Trade Map On Exit",
  "Trend",
  "Momentum",
  "Structure",
  "Participation",
  "Risk/Reward",
  "Show Demand/Supply Zones",
  "Zone Memory",
  "Zone Width (ATR)",
  "Show Liquidity Sweep Marks",
  "Show EMA Ribbon",
  "Show Trade Map",
  "Color Candles By Bias",
  "Show Bias Background",
  "Show Marker Shapes",
  "Show Detailed Signal Tags",
  "Show Dashboard",
  "Dashboard Mode",
  "Position",
  "Text Size",
  "HUD Bar Offset",
  "Entry Alerts",
  "Strong Signal Alerts",
  "Exit Alerts",
  "Sweep Alerts",
];

const ASM_OPTIONS = [
  "Chart Anchored",
  "Fixed Table",
  "Both",
  "Top Right",
  "Top Left",
  "Bottom Right",
  "Bottom Left",
  "Middle Right",
  "Middle Left",
  "Tiny",
  "Small",
  "Normal",
  "Large",
];

describe("pineInputI18n", () => {
  it("将 ASM Pro 全部 9 个分组、50 个参数与 13 个选项翻译为通俗中文", () => {
    expect(localizePineScriptTitle("Apex Signal Matrix Pro")).toMatch(/[\u4e00-\u9fa5]/);

    for (const grp of ASM_GROUPS) {
      const zh = localizePineGroup(grp);
      expect(zh).not.toBe(grp);
      expect(zh).toMatch(/[\u4e00-\u9fa5]/);
    }

    expect(ASM_INPUT_TITLES).toHaveLength(50);
    for (const title of ASM_INPUT_TITLES) {
      const res = localizePineInput({ title, name: title });
      expect(res.label).not.toBe(title);
      expect(res.label).toMatch(/[\u4e00-\u9fa5]/);
      expect(res.tooltip).toBeTruthy();
      expect(res.tooltip).toMatch(/[\u4e00-\u9fa5]/);
    }

    expect(ASM_OPTIONS).toHaveLength(13);
    for (const opt of ASM_OPTIONS) {
      const zh = localizePineOption(opt);
      expect(zh).not.toBe(opt);
      expect(zh).toMatch(/[\u4e00-\u9fa5]/);
    }
  });

  it("支持按 varId 回退翻译，未收录的自定义参数保持原样", () => {
    const byVarId = localizePineInput({
      title: "Custom Alias",
      name: "Custom Alias",
      varId: "inputResetPlanOnExit",
    });
    expect(byVarId.label).toContain("清除旧交易线");

    const unknown = localizePineInput({
      title: "Custom Period",
      name: "Custom Period",
      tooltip: "User tooltip",
    });
    expect(unknown).toEqual({ label: "Custom Period", tooltip: "User tooltip" });
    expect(localizePineGroup("Custom Group")).toBe("Custom Group");
    expect(localizePineOption("Custom Opt")).toBe("Custom Opt");
  });
});
