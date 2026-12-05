import type { IndicatorKind } from "../types/market";

export type IndicatorCategory = "technical" | "pattern" | "volume_fund";
export type IndicatorTag = "indicator" | "trend" | "oscillator" | "volatility" | "volume" | "pattern";

export interface IndicatorMeta {
  kind: IndicatorKind;
  name: string;
  enName: string;
  pane: "main" | "sub";
  category: IndicatorCategory;
  tags: IndicatorTag[];
  params: Record<string, number>;
  desc: string;
}

export const INDICATOR_CATALOG: IndicatorMeta[] = [
  { kind: "MA", name: "移动平均线 MA", enName: "Moving average simple (SMA)", pane: "main", category: "technical", tags: ["indicator", "trend"], params: { p1: 5, p2: 10, p3: 20, p4: 60 }, desc: "主图多周期简单移动平均线 (5/10/20/60)" },
  { kind: "EMA", name: "指数移动平均 EMA", enName: "Moving average exponential (EMA)", pane: "main", category: "technical", tags: ["indicator", "trend"], params: { p1: 12, p2: 26, p3: 200 }, desc: "主图指数加权均线 (12/26/200)" },
  { kind: "ALMA", name: "ALMA 移动平均线", enName: "Arnaud Legoux moving average", pane: "main", category: "technical", tags: ["indicator", "trend"], params: { window: 9, offset: 0.85, sigma: 6 }, desc: "高斯权重滤波均线，兼具低延迟与平滑度" },
  { kind: "WMA", name: "加权移动平均线 WMA", enName: "Moving average weighted", pane: "main", category: "technical", tags: ["indicator", "trend"], params: { period: 20 }, desc: "线性加权移动平均线，近期权重更高" },
  { kind: "HMA", name: "赫尔移动平均线 HMA", enName: "Hull moving average", pane: "main", category: "technical", tags: ["indicator", "trend"], params: { period: 20 }, desc: "极低滞后性的顺滑趋势均线" },
  { kind: "DEMA", name: "双重指数均线 DEMA", enName: "Double EMA", pane: "main", category: "technical", tags: ["indicator", "trend"], params: { period: 20 }, desc: "2×EMA - EMA(EMA) 快速跟随均线" },
  { kind: "TEMA", name: "三重指数均线 TEMA", enName: "Triple EMA", pane: "main", category: "technical", tags: ["indicator", "trend"], params: { period: 20 }, desc: "三重指数平滑均线，进一步压缩滞后" },
  { kind: "VWMA", name: "成交量加权均线 VWMA", enName: "Volume weighted moving average", pane: "main", category: "technical", tags: ["indicator", "trend", "volume"], params: { period: 20 }, desc: "结合成交量权重的价格均线" },
  { kind: "VWAP", name: "成交量加权均价 VWAP", enName: "Volume weighted average price", pane: "main", category: "volume_fund", tags: ["indicator", "volume", "trend"], params: {}, desc: "按交易日重置的日内机构持仓成本线" },
  { kind: "BOLL", name: "布林带 BOLL", enName: "Bollinger bands", pane: "main", category: "technical", tags: ["indicator", "volatility"], params: { period: 20, mult: 2 }, desc: "标准差上下轨波动率通道 (20, 2)" },
  { kind: "KC", name: "肯特纳通道 KC", enName: "Keltner channels", pane: "main", category: "technical", tags: ["indicator", "volatility", "trend"], params: { period: 20, mult: 2 }, desc: "EMA 中轨 + ATR 波动幅度的顺势通道" },
  { kind: "DC", name: "唐奇安通道 DC", enName: "Donchian channels", pane: "main", category: "technical", tags: ["indicator", "volatility", "trend"], params: { period: 20 }, desc: "N 周期最高/最低突破通道" },
  { kind: "SUPERTREND", name: "超级趋势 Supertrend", enName: "Supertrend", pane: "main", category: "technical", tags: ["indicator", "trend"], params: { period: 10, mult: 3 }, desc: "基于 ATR 的多空翻转止损趋势带" },
  { kind: "SAR", name: "抛物线转向 Parabolic SAR", enName: "Parabolic SAR", pane: "main", category: "technical", tags: ["indicator", "trend"], params: { step: 0.02, max: 0.2 }, desc: "抛物线止损与反转追踪点位" },
  { kind: "ICHIMOKU", name: "一目均衡表 Ichimoku", enName: "Ichimoku cloud", pane: "main", category: "technical", tags: ["indicator", "trend"], params: { tenkan: 9, kijun: 26, senkouB: 52 }, desc: "转换线、基准线与先行带云层系统" },
  { kind: "PIVOT", name: "标准枢轴点 Pivot Points", enName: "Pivot points standard", pane: "main", category: "pattern", tags: ["indicator", "pattern"], params: { lookback: 20 }, desc: "根据周期高低收计算 P/R1/R2/S1/S2 支撑阻力" },
  { kind: "AUTO_FIB", name: "自动斐波那契回撤", enName: "Auto fib retracement", pane: "main", category: "pattern", tags: ["pattern", "trend"], params: { lookback: 120 }, desc: "自动识别区间高低点并投影 0~1 斐波水平位" },
  { kind: "AUTO_TREND", name: "自动趋势线", enName: "Auto trendlines", pane: "main", category: "pattern", tags: ["pattern", "trend"], params: { lookback: 80 }, desc: "基于近端波峰波谷自动连接上下趋势边界线" },
  { kind: "ZIGZAG", name: "之字转向 ZigZag", enName: "Zig Zag", pane: "main", category: "pattern", tags: ["pattern", "trend"], params: { deviation: 3 }, desc: "过滤小于阈值的杂波，连接主要高低波段转折" },

  { kind: "VOL", name: "成交量 Volume", enName: "Volume", pane: "sub", category: "volume_fund", tags: ["indicator", "volume"], params: {}, desc: "独立副图成交量红绿柱" },
  { kind: "VOL_24H", name: "24小时滚动成交量", enName: "24-hour volume", pane: "sub", category: "volume_fund", tags: ["indicator", "volume"], params: { bars: 24 }, desc: "近 N 根滚动累计成交量曲线" },
  { kind: "AD", name: "累积/派发线 A/D", enName: "Accumulation/distribution", pane: "sub", category: "volume_fund", tags: ["indicator", "volume"], params: {}, desc: "根据收盘位置与成交量衡量资金累积派发" },
  { kind: "OBV", name: "能量潮指标 OBV", enName: "On balance volume", pane: "sub", category: "volume_fund", tags: ["indicator", "volume"], params: {}, desc: "价格涨跌与成交量累加的能量趋势线" },
  { kind: "CMF", name: "佳庆资金流量 CMF", enName: "Chaikin money flow", pane: "sub", category: "volume_fund", tags: ["indicator", "volume", "oscillator"], params: { period: 20 }, desc: "衡量周期内多空资金净流入强度 (-1 ~ +1)" },
  { kind: "MFI", name: "资金流量指标 MFI", enName: "Money flow index", pane: "sub", category: "volume_fund", tags: ["indicator", "volume", "oscillator"], params: { period: 14 }, desc: "结合成交量的强弱超买超卖指标 (0~100)" },

  { kind: "MACD", name: "MACD 指数平滑异同", enName: "MACD", pane: "sub", category: "technical", tags: ["indicator", "trend", "oscillator"], params: { fast: 12, slow: 26, signal: 9 }, desc: "DIF / DEA 与动能柱 (12, 26, 9)" },
  { kind: "RSI", name: "相对强弱指标 RSI", enName: "Relative strength index", pane: "sub", category: "technical", tags: ["indicator", "oscillator"], params: { period: 14 }, desc: "Wilder 平滑超买超卖震荡指标 (14)" },
  { kind: "KDJ", name: "随机指标 KDJ", enName: "KDJ stochastic", pane: "sub", category: "technical", tags: ["indicator", "oscillator"], params: { n: 9, m1: 3, m2: 3 }, desc: "K/D/J 三线随机摆动指标 (9, 3, 3)" },
  { kind: "ATR", name: "平均真实波幅 ATR", enName: "Average true range", pane: "sub", category: "technical", tags: ["indicator", "volatility"], params: { period: 14 }, desc: "度量市场真实波幅扩张与收敛 (14)" },
  { kind: "AROON", name: "阿隆指标 Aroon", enName: "Aroon", pane: "sub", category: "technical", tags: ["indicator", "trend", "oscillator"], params: { period: 14 }, desc: "追踪新高新低距今间隔判断趋势强弱" },
  { kind: "ADX", name: "平均趋向指标 ADX", enName: "Average directional index", pane: "sub", category: "technical", tags: ["indicator", "trend"], params: { period: 14 }, desc: "ADX 与 +DI / -DI 趋势强度系统" },
  { kind: "AO", name: "动量震荡指标 AO", enName: "Awesome oscillator", pane: "sub", category: "technical", tags: ["indicator", "oscillator"], params: { fast: 5, slow: 34 }, desc: "中位价快速/慢速均线差值红绿柱" },
  { kind: "CCI", name: "顺势指标 CCI", enName: "Commodity channel index", pane: "sub", category: "technical", tags: ["indicator", "oscillator"], params: { period: 20 }, desc: "衡量价格偏离统计均值程度的超买超卖指标" },
  { kind: "STOCH", name: "随机摆动指标 Stoch", enName: "Stochastic", pane: "sub", category: "technical", tags: ["indicator", "oscillator"], params: { k: 14, d: 3, smooth: 3 }, desc: "经典 %K / %D 随机震荡线 (14, 3, 3)" },
  { kind: "STOCH_RSI", name: "随机 RSI 指标", enName: "Stochastic RSI", pane: "sub", category: "technical", tags: ["indicator", "oscillator"], params: { rsiPeriod: 14, stochPeriod: 14, k: 3, d: 3 }, desc: "对 RSI 进行二次随机归一化的高灵敏摆动" },
  { kind: "WILLR", name: "威廉指标 Williams %R", enName: "Williams %R", pane: "sub", category: "technical", tags: ["indicator", "oscillator"], params: { period: 14 }, desc: "区间高低位反向超买超卖指标 (-100 ~ 0)" },
  { kind: "MOM", name: "动量指标 Momentum", enName: "Momentum", pane: "sub", category: "technical", tags: ["indicator", "oscillator"], params: { period: 10 }, desc: "当前收盘与 N 周期前收盘的价格差值" },
  { kind: "ROC", name: "变动率指标 ROC", enName: "Rate of change", pane: "sub", category: "technical", tags: ["indicator", "oscillator"], params: { period: 12 }, desc: "N 周期价格涨跌幅百分比速度" },
  { kind: "CHOP", name: "震荡指数 Choppiness", enName: "Choppiness index", pane: "sub", category: "technical", tags: ["indicator", "volatility", "oscillator"], params: { period: 14 }, desc: "区分市场处于盘整震荡 (>61.8) 或趋势 (<38.2)" },
  { kind: "TRIX", name: "三重平滑变化率 TRIX", enName: "TRIX", pane: "sub", category: "technical", tags: ["indicator", "trend", "oscillator"], params: { period: 15 }, desc: "三重指数平滑对数均值的一阶变化率" },
  { kind: "BBW", name: "布林带宽度 BBW", enName: "Bollinger bands width", pane: "sub", category: "technical", tags: ["indicator", "volatility"], params: { period: 20, mult: 2 }, desc: "(上轨 - 下轨) / 中轨 挤压与扩张监测" },
  { kind: "STDDEV", name: "标准差波动率 StdDev", enName: "Standard deviation", pane: "sub", category: "technical", tags: ["indicator", "volatility"], params: { period: 20 }, desc: "收盘价 N 周期样本标准差" },
];

export const INDICATOR_META_MAP = Object.fromEntries(
  INDICATOR_CATALOG.map((item) => [item.kind, item])
) as Record<IndicatorKind, IndicatorMeta>;

export const INDICATOR_TEMPLATES = Object.fromEntries(
  INDICATOR_CATALOG.map((item) => [item.kind, { name: item.name, pane: item.pane, params: item.params }])
) as Record<IndicatorKind, { name: string; pane: "main" | "sub"; params: Record<string, number> }>;
