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
  { kind: "MA", name: "移動平均線 MA", enName: "Moving average simple (SMA)", pane: "main", category: "technical", tags: ["indicator", "trend"], params: { p1: 5, p2: 10, p3: 20, p4: 60 }, desc: "メインチャートの複数期間単純移動平均線 (5/10/20/60)" },
  { kind: "EMA", name: "指数平滑移動平均線 EMA", enName: "Moving average exponential (EMA)", pane: "main", category: "technical", tags: ["indicator", "trend"], params: { p1: 12, p2: 26, p3: 200 }, desc: "メインチャートの指数平滑移動平均線 (12/26/200)" },
  { kind: "ALMA", name: "ALMA 移動平均線", enName: "Arnaud Legoux moving average", pane: "main", category: "technical", tags: ["indicator", "trend"], params: { window: 9, offset: 0.85, sigma: 6 }, desc: "ガウス重み付けによる低遅延・高平滑度の移動平均線" },
  { kind: "WMA", name: "加重移動平均線 WMA", enName: "Moving average weighted", pane: "main", category: "technical", tags: ["indicator", "trend"], params: { period: 20 }, desc: "直近価格に高い重みを与える線形加重移動平均線" },
  { kind: "HMA", name: "ハル移動平均線 HMA", enName: "Hull moving average", pane: "main", category: "technical", tags: ["indicator", "trend"], params: { period: 20 }, desc: "遅延を大幅に抑えた滑らかなトレンド移動平均線" },
  { kind: "DEMA", name: "二重指数移動平均線 DEMA", enName: "Double EMA", pane: "main", category: "technical", tags: ["indicator", "trend"], params: { period: 20 }, desc: "2×EMA - EMA(EMA) による高追従移動平均線" },
  { kind: "TEMA", name: "三重指数移動平均線 TEMA", enName: "Triple EMA", pane: "main", category: "technical", tags: ["indicator", "trend"], params: { period: 20 }, desc: "三重指数平滑により遅延をさらに短縮した移動平均線" },
  { kind: "VWMA", name: "出来高加重移動平均線 VWMA", enName: "Volume weighted moving average", pane: "main", category: "technical", tags: ["indicator", "trend", "volume"], params: { period: 20 }, desc: "出来高で重み付けした価格移動平均線" },
  { kind: "VWAP", name: "出来高加重平均価格 VWAP", enName: "Volume weighted average price", pane: "main", category: "volume_fund", tags: ["indicator", "volume", "trend"], params: {}, desc: "取引日ごとにリセットされる日中機関投資家の平均約定コスト線" },
  { kind: "BOLL", name: "ボリンジャーバンド BOLL", enName: "Bollinger bands", pane: "main", category: "technical", tags: ["indicator", "volatility"], params: { period: 20, mult: 2 }, desc: "標準偏差の上下バンドによるボラティリティチャネル (20, 2)" },
  { kind: "KC", name: "ケルトナーチャネル KC", enName: "Keltner channels", pane: "main", category: "technical", tags: ["indicator", "volatility", "trend"], params: { period: 20, mult: 2 }, desc: "EMA 中央線と ATR 変動幅による順張りチャネル" },
  { kind: "DC", name: "ドンチャンチャネル DC", enName: "Donchian channels", pane: "main", category: "technical", tags: ["indicator", "volatility", "trend"], params: { period: 20 }, desc: "N 期間の最高値・最安値によるブレイクアウトチャネル" },
  { kind: "SUPERTREND", name: "スーパートレンド Supertrend", enName: "Supertrend", pane: "main", category: "technical", tags: ["indicator", "trend"], params: { period: 10, mult: 3 }, desc: "ATR に基づく売買転換・損切りトレール帯" },
  { kind: "SAR", name: "パラボリック SAR", enName: "Parabolic SAR", pane: "main", category: "technical", tags: ["indicator", "trend"], params: { step: 0.02, max: 0.2 }, desc: "放物線状の損切り・トレンド転換追従ポイント" },
  { kind: "ICHIMOKU", name: "一目均衡表 Ichimoku", enName: "Ichimoku cloud", pane: "main", category: "technical", tags: ["indicator", "trend"], params: { tenkan: 9, kijun: 26, senkouB: 52 }, desc: "転換線・基準線・先行スパン（雲）による総合トレンド分析" },
  { kind: "PIVOT", name: "標準ピボットポイント Pivot Points", enName: "Pivot points standard", pane: "main", category: "pattern", tags: ["indicator", "pattern"], params: { lookback: 20 }, desc: "前期間の高安終値から P/R1/R2/S1/S2 の支持・抵抗線を算出" },
  { kind: "AUTO_FIB", name: "自動フィボナッチ・リトレースメント", enName: "Auto fib retracement", pane: "main", category: "pattern", tags: ["pattern", "trend"], params: { lookback: 120 }, desc: "期間内の高値・安値を自動検出し 0〜1 のフィボナッチ水準を投影" },
  { kind: "AUTO_TREND", name: "自動トレンドライン", enName: "Auto trendlines", pane: "main", category: "pattern", tags: ["pattern", "trend"], params: { lookback: 80 }, desc: "直近の極大値・極小値から上下トレンド境界線を自動描画" },
  { kind: "ZIGZAG", name: "ジグザグ ZigZag", enName: "Zig Zag", pane: "main", category: "pattern", tags: ["pattern", "trend"], params: { deviation: 3 }, desc: "閾値未満のノイズを除去し主要な高安スイング転換点を連結" },

  { kind: "VOL", name: "出来高 Volume", enName: "Volume", pane: "sub", category: "volume_fund", tags: ["indicator", "volume"], params: {}, desc: "独立サブチャートに表示する出来高ヒストグラム" },
  { kind: "VOL_24H", name: "24時間累積出来高", enName: "24-hour volume", pane: "sub", category: "volume_fund", tags: ["indicator", "volume"], params: { bars: 24 }, desc: "直近 N 本のローリング累積出来高ヒストグラム" },
  { kind: "AD", name: "A/D ライン（累積/配分）", enName: "Accumulation/distribution", pane: "sub", category: "volume_fund", tags: ["indicator", "volume"], params: {}, desc: "終値位置と出来高から資金の蓄積・分配を計測" },
  { kind: "OBV", name: "OBV（オン・バランス・ボリューム）", enName: "On balance volume", pane: "sub", category: "volume_fund", tags: ["indicator", "volume"], params: {}, desc: "価格の騰落と出来高を累積した需給エネルギー指標" },
  { kind: "CMF", name: "チャイキン・マネーフロー CMF", enName: "Chaikin money flow", pane: "sub", category: "volume_fund", tags: ["indicator", "volume", "oscillator"], params: { period: 20 }, desc: "期間内の資金純流入強度を測定 (-1 〜 +1)" },
  { kind: "MFI", name: "マネーフローインデックス MFI", enName: "Money flow index", pane: "sub", category: "volume_fund", tags: ["indicator", "volume", "oscillator"], params: { period: 14 }, desc: "出来高を加味した買われ過ぎ・売られ過ぎオシレーター (0〜100)" },

  { kind: "MACD", name: "MACD（移動平均収束拡散）", enName: "MACD", pane: "sub", category: "technical", tags: ["indicator", "trend", "oscillator"], params: { fast: 12, slow: 26, signal: 9 }, desc: "DIF / DEA とモメンタムヒストグラム (12, 26, 9)" },
  { kind: "RSI", name: "相対力指数 RSI", enName: "Relative strength index", pane: "sub", category: "technical", tags: ["indicator", "oscillator"], params: { period: 14 }, desc: "Wilder 平滑による買われ過ぎ・売られ過ぎオシレーター (14)" },
  { kind: "KDJ", name: "ストキャスティクス KDJ", enName: "KDJ stochastic", pane: "sub", category: "technical", tags: ["indicator", "oscillator"], params: { n: 9, m1: 3, m2: 3 }, desc: "K / D / J の3本線によるストキャスティクス系オシレーター (9, 3, 3)" },
  { kind: "ATR", name: "ATR（平均真の値幅）", enName: "Average true range", pane: "sub", category: "technical", tags: ["indicator", "volatility"], params: { period: 14 }, desc: "相場の実質ボラティリティの拡大・収縮を測定 (14)" },
  { kind: "AROON", name: "アルーン指標 Aroon", enName: "Aroon", pane: "sub", category: "technical", tags: ["indicator", "trend", "oscillator"], params: { period: 14 }, desc: "高値・安値更新からの経過期間でトレンド強度を判定" },
  { kind: "ADX", name: "ADX（平均方向性指数）", enName: "Average directional index", pane: "sub", category: "technical", tags: ["indicator", "trend"], params: { period: 14 }, desc: "ADX と +DI / -DI によるトレンド強度システム" },
  { kind: "AO", name: "オーサムオシレーター AO", enName: "Awesome oscillator", pane: "sub", category: "technical", tags: ["indicator", "oscillator"], params: { fast: 5, slow: 34 }, desc: "中値の短期・長期移動平均差を表すモメンタムヒストグラム" },
  { kind: "CCI", name: "CCI（商品チャネル指数）", enName: "Commodity channel index", pane: "sub", category: "technical", tags: ["indicator", "oscillator"], params: { period: 20 }, desc: "統計的平均からの価格乖離を測る買われ過ぎ・売られ過ぎ指標" },
  { kind: "STOCH", name: "ストキャスティクス Stoch", enName: "Stochastic", pane: "sub", category: "technical", tags: ["indicator", "oscillator"], params: { k: 14, d: 3, smooth: 3 }, desc: "定番の %K / %D ストキャスティクス・オシレーター (14, 3, 3)" },
  { kind: "STOCH_RSI", name: "ストキャスティクス RSI", enName: "Stochastic RSI", pane: "sub", category: "technical", tags: ["indicator", "oscillator"], params: { rsiPeriod: 14, stochPeriod: 14, k: 3, d: 3 }, desc: "RSI にストキャスティクス正規化を適用した高感度オシレーター" },
  { kind: "WILLR", name: "ウィリアムズ %R", enName: "Williams %R", pane: "sub", category: "technical", tags: ["indicator", "oscillator"], params: { period: 14 }, desc: "レンジ高安値に対する逆向き買われ過ぎ・売られ過ぎ指標 (-100 〜 0)" },
  { kind: "MOM", name: "モメンタム Momentum", enName: "Momentum", pane: "sub", category: "technical", tags: ["indicator", "oscillator"], params: { period: 10 }, desc: "現在終値と N 期間前終値の価格差" },
  { kind: "ROC", name: "価格変化率 ROC", enName: "Rate of change", pane: "sub", category: "technical", tags: ["indicator", "oscillator"], params: { period: 12 }, desc: "N 期間前比の価格変化率（%）で勢いを計測" },
  { kind: "CHOP", name: "チョピネス指数 Choppiness", enName: "Choppiness index", pane: "sub", category: "technical", tags: ["indicator", "volatility", "oscillator"], params: { period: 14 }, desc: "レンジ相場 (>61.8) とトレンド相場 (<38.2) を判別" },
  { kind: "TRIX", name: "トリックス TRIX", enName: "TRIX", pane: "sub", category: "technical", tags: ["indicator", "trend", "oscillator"], params: { period: 15 }, desc: "三重指数平滑移動平均の変化率（%）オシレーター" },
  { kind: "BBW", name: "ボリンジャーバンド幅 BBW", enName: "Bollinger bands width", pane: "sub", category: "technical", tags: ["indicator", "volatility"], params: { period: 20, mult: 2 }, desc: "(上限 - 下限) / 中央線 でスクイーズと拡大を監視" },
  { kind: "STDDEV", name: "標準偏差ボラティリティ StdDev", enName: "Standard deviation", pane: "sub", category: "technical", tags: ["indicator", "volatility"], params: { period: 20 }, desc: "終値の N 期間標準偏差で価格変動幅を計測" },
];

export const INDICATOR_META_MAP = Object.fromEntries(
  INDICATOR_CATALOG.map((item) => [item.kind, item])
) as Record<IndicatorKind, IndicatorMeta>;

export const INDICATOR_TEMPLATES = Object.fromEntries(
  INDICATOR_CATALOG.map((item) => [item.kind, { name: item.name, pane: item.pane, params: item.params }])
) as Record<IndicatorKind, { name: string; pane: "main" | "sub"; params: Record<string, number> }>;
