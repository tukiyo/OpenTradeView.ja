import type { PineInputMeta } from "../types/market";

interface LocalizedInputEntry {
  label: string;
  tooltip: string;
}

const SCRIPT_TITLE_JA_MAP: Record<string, string> = {
  "apex signal matrix pro": "ASM Pro トレードシグナルマトリクス",
  "asm pro": "ASM Pro トレードシグナルマトリクス",
};

const GROUP_JA_MAP: Record<string, string> = {
  engine: "コアエンジン（基本期間）",
  "signal thresholds": "シグナル閾値（スコア判定）",
  filters: "フィルター条件（ダマシ回避）",
  "risk model": "リスク管理・利確/損切り",
  "scoring weights": "スコア配点（5大指標）",
  zones: "サポート・レジスタンス帯",
  visual: "チャート表示設定",
  dashboard: "ダッシュボードパネル",
  alerts: "アラート通知",
};

// [normalizedTitleKey, varId, 日本語ラベル, 日本語説明]
const INPUT_DEFS: Array<[string, string, string, string]> = [
  ["core lookback", "inputLookback", "コア参照本数", "スコア算出時に遡って参照するローソク足の本数。大きいほど安定し反応は緩やかになり、小さいほど機敏に反応します。"],
  ["swing confirmation length", "inputSwingLen", "高値・安値確定本数", "スイングハイ・スイングローを確定するために左右で確認する足の本数。大きいほど大きな転換点のみを認識します。"],
  ["atr length", "inputATRLen", "ボラティリティ期間 (ATR)", "直近の平均値幅 (ATR) を計算する期間。損切り幅やシグナル表示位置の自動調整に使用します。"],
  ["fast ema", "inputEMAFast", "短期 EMA（ファスト）", "青い短期移動平均線の期間。現在価格に素早く追従し、短期的な強弱転換を捉えます。"],
  ["mid ema", "inputEMAMid", "中期 EMA（ミドル）", "オレンジの中期移動平均線の期間。短期線とリボンを形成し、スイング全体の流れを判断します。"],
  ["slow ema", "inputEMASlow", "長期 EMA（スロー）", "グレーの長期移動平均線の期間（強弱の分水嶺）。価格が上なら上昇基調、下なら下落基調を示します。"],
  ["adx length", "inputADXLen", "トレンド強度期間 (ADX)", "強いトレンド相場かレンジ相場かを判別する統計期間。通常はデフォルトの 14 で問題ありません。"],
  ["score smoothing", "inputSmooth", "スコア平滑化係数", "スコア推移を滑らかにして急激な上下振れを抑えます。1 は平滑化なし、大きいほど安定します。"],
  ["entry threshold", "inputEntryThreshold", "通常エントリー閾値", "買い・売りシグナルを表示するスコア基準（0〜100）。高くすると厳選され、低くすると頻度が増えます。"],
  ["strong entry threshold", "inputStrongThreshold", "強シグナル閾値", "このスコアを超えると強シグナル（BUY+ / SELL+）を表示し、複数条件の強い一致を示します。"],
  ["exit threshold", "inputExitThreshold", "決済・撤退閾値", "保有方向のスコアがこの値を下回った際に、利確または撤退シグナル（EXIT）を表示します。"],
  ["bias edge", "inputBiasEdge", "強弱スコア差の基準", "買いスコアと売りスコアにこの値以上の差がある場合に明確な強気/弱気と判定し、差が小さければ様子見とします。"],
  ["signal cooldown (bars)", "inputCooldown", "シグナル間隔（足本数）", "一度シグナルを表示した後、次のシグナルを許可するまでの最小ローソク足本数。連続点灯を防ぎます。"],
  ["use higher-timeframe alignment", "inputUseHTF", "上位足トレンド整合フィルター", "有効にすると上位時間足の方向と一致する場合のみシグナルを出し、逆張りによるダマシを減らします。"],
  ["higher-timeframe", "inputHTF", "参照する上位時間足", "上位足フィルター有効時に大局判断へ使用する時間足（デフォルト 240 は 4時間足）。"],
  ["avoid choppy regime", "inputAvoidChop", "レンジ相場ではシグナル抑制", "方向感のない持ち合い相場を検知した際、自動的にシグナル出力を抑えて往復ビンタを防ぎます。"],
  ["use session filter", "inputUseSessionFilter", "指定時間帯のみ有効化", "有効にすると下記の許可時間帯内でのみシグナルを発生させ、閑散時間帯を除外します。"],
  ["allowed session", "inputSession", "シグナル許可時間帯", "シグナルを許可する時間範囲（例: 0700-1700）。時間帯フィルター有効時のみ適用されます。"],
  ["minimum r:r", "inputMinRR", "最小リスクリワード比", "想定利益が想定損失の何倍以上ある場合のみエントリーするかを設定します（デフォルト 1.2 倍）。"],
  ["base stop atr", "inputStopATR", "基本損切り幅 (ATR倍率)", "損切りラインまでの距離（ATR 倍率）。大きいほどノイズで刈られにくい反面、1回のリスクが増えます。"],
  ["trail atr", "inputTrailATR", "トレーリング損切り距離", "含み益方向に動いた際の黄色トレーリングストップの追従距離。狭すぎると早すぎる決済になります。"],
  ["trail lookback", "inputTrailLookback", "トレーリング参照本数", "黄色トレーリングストップの引き上げ・引き下げに参照する直近高値・安値の足本数。"],
  ["tp1 r multiple", "inputRR1", "第1利確目標倍率 (TP1)", "第1緑色利確ラインのリスクリワード倍率（デフォルト 1倍：リスク1に対しリターン1）。"],
  ["tp2 r multiple", "inputRR2", "第2利確目標倍率 (TP2)", "第2緑色主要利確ラインの倍率（デフォルト 2倍）。"],
  ["tp3 r multiple", "inputRR3", "第3利確目標倍率 (TP3)", "第3緑色トレンド延長利確ラインの倍率（デフォルト 3倍）。"],
  ["clear trade map on exit", "inputResetPlanOnExit", "決済後に旧トレードラインを自動消去", "有効推奨：トレード終了時に古いエントリー/損切り/利確ラインを消し、チャート縦軸の圧縮を防ぎます。"],
  ["trend", "inputWeightTrend", "トレンド方向ウェイト", "移動平均線の並びとトレンド強度が総合スコアに占める比率（0〜1、5項目合計が約1）。"],
  ["momentum", "inputWeightMomentum", "モメンタム勢いウェイト", "価格の勢い・加速度指標が総合スコアに占める比率。"],
  ["structure", "inputWeightStructure", "価格構造ウェイト", "高値・安値ブレイクやサポレジ構造が総合スコアに占める比率。"],
  ["participation", "inputWeightParticipation", "出来高参加度ウェイト", "出来高の伴う動きかどうかが総合スコアに占める比率。"],
  ["risk/reward", "inputWeightRisk", "リスクリワード優位性ウェイト", "現在位置の損益比率の良さが総合スコアに占める比率。"],
  ["show demand/supply zones", "inputShowZones", "需給（サポレジ）ゾーン表示", "下方の緑色サポート帯（反発しやすい価格帯）と上方の赤色レジスタンス帯（反落しやすい価格帯）を描画します。"],
  ["zone memory", "inputZoneDepth", "サポレジ記憶数", "ゾーン形成のために記憶する過去の転換点の最大数。"],
  ["zone width (atr)", "inputZoneWidthATR", "サポレジ帯の厚み (ATR)", "サポート帯・レジスタンス帯の上下幅を ATR 倍率で指定します。"],
  ["show liquidity sweep marks", "inputShowSweepMarks", "ダマシ（スイープ）マーク表示", "高値・安値を瞬間的に抜けてすぐ戻された際に、オレンジの「S」マークで流動性スイープを通知します。"],
  ["show ema ribbon", "inputShowRibbon", "EMA リボン表示", "短期・中期・長期移動平均線と半透明トレンドリボンをチャート上に重ねて表示します。"],
  ["show trade map", "inputShowTradeMap", "トレード計画ライン表示", "エントリー（青）・損切り（赤）・利確目標（緑）・トレーリング（黄）の水平ラインを表示します。"],
  ["color candles by bias", "inputShowBarColor", "強弱バイアスでローソク足を着色", "有効にすると強気時はシアン緑、弱気時はピンク赤で着色し、オフで通常の陽線・陰線色に戻ります。"],
  ["show bias background", "inputShowBackground", "バイアス背景色を表示", "相場全体の強弱をチャート背景の淡い緑・赤で表示します。見づらい場合はオフにしてください。"],
  ["show marker shapes", "inputShowSignalMarkers", "シンプル矢印マーカー表示", "シグナル発生足の上下に矢印やクロスなどのシンプルな図形を表示します。"],
  ["show detailed signal tags", "inputShowSignalTags", "詳細シグナルラベル表示", "シグナル足の横に確度やリスクリワード比を記載した詳細ラベルを表示します。"],
  ["show dashboard", "inputShowDashboard", "ステータスダッシュボード表示", "右上テーブルおよびチャート追従 HUD ボックスの表示マスタースイッチ。"],
  ["dashboard mode", "inputDashMode", "ダッシュボード表示形式", "固定コーナーテーブルのみ・ローソク足追従ボックスのみ・両方同時表示から選択します。"],
  ["position", "inputDashPosition", "ダッシュボード配置位置", "固定テーブルをチャートのどの角に表示するかを選択します（右上・左上・右下など）。"],
  ["text size", "inputDashSize", "ダッシュボード文字サイズ", "ダッシュボードテーブルおよび追従 HUD ボックス内の文字サイズを調整します。"],
  ["hud bar offset", "inputHudBarsOffset", "追従 HUD 右オフセット", "最新足に追従する HUD ボックスを右へ何本分ずらすかを指定し、最新価格との重なりを防ぎます。"],
  ["entry alerts", "inputAlertEntries", "通常エントリーアラート", "通常シグナル閾値に到達した際にアラート条件を発火させます。"],
  ["strong signal alerts", "inputAlertStrong", "強シグナルアラート", "強シグナル（BUY+ / SELL+）発生時にアラート条件を発火させます。"],
  ["exit alerts", "inputAlertExits", "決済・撤退アラート", "決済シグナル（EXIT）発生時にアラート条件を発火させます。"],
  ["sweep alerts", "inputAlertSweeps", "スイープ検知アラート", "流動性スイープ「S」マーク発生時にアラート条件を発火させます。"],
];

const INPUT_JA_BY_KEY: Record<string, LocalizedInputEntry> = {};
const INPUT_JA_BY_VAR_ID: Record<string, LocalizedInputEntry> = {};
for (const [key, varId, label, tooltip] of INPUT_DEFS) {
  const entry = { label, tooltip };
  INPUT_JA_BY_KEY[key] = entry;
  INPUT_JA_BY_VAR_ID[varId] = entry;
}

const OPTION_JA_MAP: Record<string, string> = {
  "chart anchored": "ローソク足追従",
  "fixed table": "固定コーナー表",
  both: "両方同時表示",
  "top right": "右上",
  "top left": "左上",
  "bottom right": "右下",
  "bottom left": "左下",
  "middle right": "右中央",
  "middle left": "左中央",
  tiny: "極小",
  small: "小",
  normal: "標準",
  large: "大",
};

const normKey = (raw?: string) => String(raw || "").trim().replace(/\s+/g, " ").toLowerCase();

export const localizePineScriptTitle = (title: string) => SCRIPT_TITLE_JA_MAP[normKey(title)] ?? title;
export const localizePineGroup = (group: string) => GROUP_JA_MAP[normKey(group)] ?? group;
export const localizePineOption = (option: string | number) => OPTION_JA_MAP[normKey(String(option))] ?? String(option);

export function localizePineInput(meta: Pick<PineInputMeta, "title" | "name" | "varId" | "tooltip">): { label: string; tooltip?: string } {
  return (
    INPUT_JA_BY_KEY[normKey(meta.title)] ||
    INPUT_JA_BY_KEY[normKey(meta.name)] ||
    (meta.varId ? INPUT_JA_BY_VAR_ID[meta.varId] : undefined) || {
      label: meta.title || meta.name,
      tooltip: meta.tooltip,
    }
  );
}
