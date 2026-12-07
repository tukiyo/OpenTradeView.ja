import {
  Activity, AlertTriangle, ArrowLeft, Bot, CheckCircle2, Coins, ExternalLink, FlaskConical,
  KeyRound, Lock, OctagonAlert, Pause, Play, RefreshCw, ShieldAlert, ShieldCheck,
  Sparkles, Trash2, TrendingUp, Unlock, Wallet, Wrench, X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { api } from "../services/api";
import { useAppStore } from "../store/useAppStore";
import type {
  BacktestEquityPoint,
  Interval,
  QuantBacktestResponse,
  QuantBot,
  QuantDashboardSnapshot,
  QuantEnv,
  QuantEquityPoint,
  QuantInstrumentMode,
  QuantInstrumentRule,
  QuantLeverageMode,
  QuantStrategyType,
  ScriptTradeMarker,
} from "../types/market";
import { formatPrice, formatUnixTime } from "../utils/time";

type ConsoleTab = "bots" | "workshop" | "orders" | "settings";

const STRATEGY_CARDS: Array<{
  id: QuantStrategyType;
  title: string;
  subtitle: string;
  badge: string;
  desc: string;
  defaultInterval: Interval;
  defaultMode: QuantInstrumentMode;
}> = [
  {
    id: "trend_breakout",
    title: "トレンドブレイクアウト + トレーリングSL/TP",
    subtitle: "ロング・ショート両方向対応 · 1〜50x 分離マージン動的レバレッジ",
    badge: "トレンド追随",
    desc: "移動平均のパーフェクトオーダーと出来高を伴うブレイクアウトで順張りエントリー。OKX サーバー側ハード損切りを設定し、含み益拡大に合わせて自動トレーリングします。",
    defaultInterval: "15m",
    defaultMode: "swap",
  },
  {
    id: "spot_grid",
    title: "レンジ相場・自動グリッド取引",
    subtitle: "24/7 自動押し目買い＆利確売り · 強制ロスカットなし",
    badge: "安定レンジ",
    desc: "指定した上限・下限価格帯を等間隔グリッドに分割し、下落で買い・上昇で売りを自動で繰り返します。レンジ相場やテック株の波動取りに適しています。",
    defaultInterval: "15m",
    defaultMode: "spot",
  },
  {
    id: "momentum_rotation",
    title: "米国株 + 暗号資産モメンタム・ローテーション",
    subtitle: "マルチアセット強弱比較 · 全面安時は自動で現金退避",
    badge: "低頻度・分散",
    desc: "バスケット内の米国株と暗号資産のモメンタムを定期評価し、移動平均より上の最強銘柄のみを保有。全体が弱気転換した場合は自動で USDT に退避します。",
    defaultInterval: "1h",
    defaultMode: "spot",
  },
];

const STRATEGY_LABEL: Record<QuantStrategyType, string> = {
  trend_breakout: "トレンドブレイク",
  spot_grid: "自動グリッド",
  momentum_rotation: "モメンタム入替",
};

const ACTION_LABEL: Record<string, string> = {
  open_long: "ロング/買い",
  open_short: "ショート",
  close: "決済/売り",
  update_sl: "SL更新",
};

function MiniEquitySparkline({ points, base }: { points: Array<QuantEquityPoint | BacktestEquityPoint>; base: number }) {
  if (!points || points.length < 2) {
    return <div className="h-14 flex items-center justify-center text-[11px] text-[var(--tv-text-muted)]">評価額サンプリング待機中...</div>;
  }
  const vals = points.map((p) => ("equity_usdt" in p ? p.equity_usdt : p.equity));
  const minV = Math.min(base, ...vals);
  const maxV = Math.max(base, ...vals);
  const span = Math.max(1e-6, maxV - minV);
  const W = 280;
  const H = 56;
  const P = 4;
  const toY = (v: number) => P + (1 - (v - minV) / span) * (H - P * 2);
  const pts = vals.map((v, i) => `${(P + (i / (vals.length - 1)) * (W - P * 2)).toFixed(1)},${toY(v).toFixed(1)}`).join(" ");
  const up = vals[vals.length - 1] >= base;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-14">
      <line x1={P} y1={toY(base)} x2={W - P} y2={toY(base)} stroke="var(--tv-border)" strokeDasharray="3 3" strokeWidth={1} />
      <polyline fill="none" stroke={up ? "#26a69a" : "#ef5350"} strokeWidth={2} points={pts} />
    </svg>
  );
}

export function QuantConsoleView() {
  const { timezone, quantUpdateSeq, setQuantFullscreen, setQuantRunningCount, jumpToChartWithMarkers, showToast } = useAppStore(
    useShallow((s) => ({
      timezone: s.timezone,
      quantUpdateSeq: s.quantUpdateSeq,
      setQuantFullscreen: s.setQuantFullscreen,
      setQuantRunningCount: s.setQuantRunningCount,
      jumpToChartWithMarkers: s.jumpToChartWithMarkers,
      showToast: s.showToast,
    }))
  );

  const [tab, setTab] = useState<ConsoleTab>("bots");
  const [snapshot, setSnapshot] = useState<QuantDashboardSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  // 本番モード解除確認モーダル
  const [unlockModalOpen, setUnlockModalOpen] = useState(false);
  const [unlockPhrase, setUnlockPhrase] = useState("");

  // 戦略ワークショップ状態
  const [botName, setBotName] = useState("10USDT-トレンドブレイク1号");
  const [botEnv, setBotEnv] = useState<QuantEnv>("simulated");
  const [strategyType, setStrategyType] = useState<QuantStrategyType>("trend_breakout");
  const [instMode, setInstMode] = useState<QuantInstrumentMode>("swap");
  const [basketId, setBasketId] = useState("balanced_allstar");
  const [selectedSymbols, setSelectedSymbols] = useState<string[]>(["NVDA-USDT-SWAP", "QQQ-USDT-SWAP", "SOL-USDT-SWAP"]);
  const [interval, setInterval] = useState<Interval>("15m");
  const [budgetUsdt, setBudgetUsdt] = useState("10");
  const [leverageMode, setLeverageMode] = useState<QuantLeverageMode>("volatility_target");
  const [maxLeverage, setMaxLeverage] = useState(20);
  const [riskPerTradePct, setRiskPerTradePct] = useState("3");
  const [maxDailyLossPct, setMaxDailyLossPct] = useState("8");
  const [maxDrawdownPct, setMaxDrawdownPct] = useState("15");
  const [gridLower, setGridLower] = useState("");
  const [gridUpper, setGridUpper] = useState("");
  const [gridCount, setGridCount] = useState("8");
  const [autoStartOnCreate, setAutoStartOnCreate] = useState(false);
  const [instruments, setInstruments] = useState<QuantInstrumentRule[]>([]);
  const [instLoading, setInstLoading] = useState(false);
  const [backtestRes, setBacktestRes] = useState<QuantBacktestResponse | null>(null);
  const [backtestLoading, setBacktestLoading] = useState(false);

  // API キー & Webhook 通知設定フォーム
  const [simKey, setSimKey] = useState({ apiKey: "", secretKey: "", passphrase: "" });
  const [liveKey, setLiveKey] = useState({ apiKey: "", secretKey: "", passphrase: "" });
  const [feishuEnabled, setFeishuEnabled] = useState(true);
  const [feishuUrl, setFeishuUrl] = useState("");
  const [feishuSecret, setFeishuSecret] = useState("");
  const [slackEnabled, setSlackEnabled] = useState(false);
  const [slackUrl, setSlackUrl] = useState("");
  const [discordEnabled, setDiscordEnabled] = useState(false);
  const [discordUrl, setDiscordUrl] = useState("");
  const [telegramEnabled, setTelegramEnabled] = useState(false);
  const [telegramToken, setTelegramToken] = useState("");
  const [telegramChatId, setTelegramChatId] = useState("");
  const [telegramApiBase, setTelegramApiBase] = useState("");
  const [dailyReportEnabled, setDailyReportEnabled] = useState(true);
  const [maxSpreadBps, setMaxSpreadBps] = useState("25");

  const loadDashboard = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const data = await api.getQuantDashboard();
      setSnapshot(data);
      setQuantRunningCount(data.bots.filter((b) => b.status === "running").length);
      setFeishuEnabled(data.global_config.feishu_enabled);
      setFeishuUrl(data.global_config.feishu_webhook_url);
      setSlackEnabled(data.global_config.slack_enabled);
      setSlackUrl(data.global_config.slack_webhook_url);
      setDiscordEnabled(data.global_config.discord_enabled);
      setDiscordUrl(data.global_config.discord_webhook_url);
      setTelegramEnabled(data.global_config.telegram_enabled);
      setTelegramChatId(data.global_config.telegram_chat_id);
      setTelegramApiBase(data.global_config.telegram_api_base);
      setDailyReportEnabled(data.global_config.daily_report_enabled);
      setMaxSpreadBps(String(data.global_config.max_spread_bps));
      setErrMsg(null);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "クオンツコンソールデータの読み込みに失敗しました");
    } finally {
      if (!silent) setLoading(false);
    }
  }, [setQuantRunningCount]);

  useEffect(() => {
    void loadDashboard(false);
  }, [loadDashboard]);

  useEffect(() => {
    if (quantUpdateSeq > 0) void loadDashboard(true);
  }, [quantUpdateSeq, loadDashboard]);

  const loadInstruments = useCallback(async (env: QuantEnv) => {
    setInstLoading(true);
    try {
      const list = await api.listQuantInstruments(env);
      setInstruments(list);
    } catch {
      setInstruments([]);
    } finally {
      setInstLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tab === "workshop") void loadInstruments(botEnv);
  }, [tab, botEnv, loadInstruments]);

  const cfg = snapshot?.global_config;
  const creds = snapshot?.credentials;
  const baskets = snapshot?.baskets ?? [];
  const bots = snapshot?.bots ?? [];
  const orders = snapshot?.recent_orders ?? [];

  const activeBalance = useMemo(() => {
    if (!creds || !cfg) return null;
    return creds[cfg.active_env]?.last_balance_usdt ?? null;
  }, [creds, cfg]);

  const totalBotSummary = useMemo(() => {
    let budget = 0;
    let equity = 0;
    for (const b of bots) {
      budget += b.budget_usdt;
      equity += Number(b.state?.equity_usdt ?? b.budget_usdt);
    }
    const pnl = equity - budget;
    return { budget, equity, pnl, pct: budget > 0 ? (pnl / budget) * 100 : 0 };
  }, [bots]);

  const filteredInstruments = useMemo(() => {
    return instruments.filter((it) => (instMode === "swap" ? it.inst_type === "SWAP" : it.inst_type === "SPOT"));
  }, [instruments, instMode]);

  const applyBasket = (bid: string, targetMode: QuantInstrumentMode = instMode) => {
    setBasketId(bid);
    const b = baskets.find((x) => x.id === bid);
    if (!b) return;
    setSelectedSymbols(targetMode === "swap" ? [...b.swap_symbols] : [...b.spot_symbols]);
  };

  const selectStrategyPreset = (card: (typeof STRATEGY_CARDS)[number]) => {
    setStrategyType(card.id);
    setInstMode(card.defaultMode);
    setInterval(card.defaultInterval);
    setBotName(`10USDT-${STRATEGY_LABEL[card.id]}`);
    if (card.id === "spot_grid") {
      setSelectedSymbols(card.defaultMode === "spot" ? ["SOL-USDT"] : ["SOL-USDT-SWAP"]);
    } else {
      applyBasket(basketId, card.defaultMode);
    }
    setBacktestRes(null);
  };

  const toggleSymbol = (instId: string) => {
    setSelectedSymbols((prev) => {
      if (strategyType === "spot_grid") return [instId];
      if (prev.includes(instId)) return prev.length > 1 ? prev.filter((s) => s !== instId) : prev;
      return [...prev, instId];
    });
  };

  const handleRecommendGrid = async () => {
    const sym = selectedSymbols[0];
    if (!sym) return;
    setBusyAction("grid_rec");
    try {
      const rec = await api.recommendQuantGrid({ symbol: sym, interval, grid_count: Number(gridCount) || 8 });
      setGridLower(String(rec.lower_price));
      setGridUpper(String(rec.upper_price));
      showToast(`${sym} の直近ボラティリティから推奨レンジ ${rec.lower_price} 〜 ${rec.upper_price} を算出（1グリッド約 ${rec.profit_per_grid_pct}%）`);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "グリッド推奨レンジの算出に失敗しました");
    } finally {
      setBusyAction(null);
    }
  };

  const buildParamsPayload = (): Record<string, unknown> => {
    if (strategyType !== "spot_grid") return {};
    return {
      grid_count: Math.max(3, Math.min(30, Number(gridCount) || 8)),
      ...(Number(gridLower) > 0 ? { lower_price: Number(gridLower) } : {}),
      ...(Number(gridUpper) > 0 ? { upper_price: Number(gridUpper) } : {}),
    };
  };

  const handleRunBacktest = async () => {
    setBacktestLoading(true);
    setErrMsg(null);
    try {
      const res = await api.runQuantBacktest({
        strategy_type: strategyType,
        instrument_mode: instMode,
        symbols: selectedSymbols,
        interval,
        budget_usdt: Math.max(1, Number(budgetUsdt) || 10),
        leverage_mode: leverageMode,
        max_leverage: instMode === "spot" ? 1 : maxLeverage,
        risk_per_trade_pct: Math.max(0.5, Number(riskPerTradePct) || 3),
        max_daily_loss_pct: Math.max(1, Number(maxDailyLossPct) || 8),
        max_drawdown_pct: Math.max(2, Number(maxDrawdownPct) || 15),
        params: buildParamsPayload(),
      });
      setBacktestRes(res);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "バックテストの実行に失敗しました");
    } finally {
      setBacktestLoading(false);
    }
  };

  const handleCreateBot = async () => {
    setBusyAction("create_bot");
    setErrMsg(null);
    try {
      await api.createQuantBot({
        name: botName.trim() || "OKX クオンツ Bot",
        env: botEnv,
        strategy_type: strategyType,
        instrument_mode: instMode,
        basket_id: basketId,
        symbols: selectedSymbols,
        interval,
        budget_usdt: Math.max(1, Number(budgetUsdt) || 10),
        leverage_mode: leverageMode,
        max_leverage: instMode === "spot" ? 1 : maxLeverage,
        risk_per_trade_pct: Math.max(0.5, Number(riskPerTradePct) || 3),
        max_daily_loss_pct: Math.max(1, Number(maxDailyLossPct) || 8),
        max_drawdown_pct: Math.max(2, Number(maxDrawdownPct) || 15),
        params: buildParamsPayload(),
        auto_start: autoStartOnCreate,
      });
      await loadDashboard(true);
      setTab("bots");
      showToast(autoStartOnCreate ? "Bot を作成して起動しました" : "Bot をダッシュボードに保存しました");
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "Bot の作成に失敗しました");
    } finally {
      setBusyAction(null);
    }
  };

  const handleBotAction = async (bot: QuantBot, act: "start" | "pause" | "close" | "delete") => {
    if (act === "close" && !window.confirm(`「${bot.name}」の全ポジションを今すぐ成行決済しますか？`)) return;
    if (act === "delete" && !window.confirm(`Bot「${bot.name}」とそのローカル履歴を削除しますか？`)) return;
    setBusyAction(`${act}:${bot.id}`);
    setErrMsg(null);
    try {
      if (act === "start") await api.startQuantBot(bot.id);
      else if (act === "pause") await api.pauseQuantBot(bot.id);
      else if (act === "close") await api.closeQuantBotAll(bot.id);
      else await api.deleteQuantBot(bot.id);
      await loadDashboard(true);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "操作に失敗しました");
    } finally {
      setBusyAction(null);
    }
  };

  const handleEmergencyStop = async () => {
    if (!window.confirm("⚠️ 緊急確認：稼働中の全 Bot のポジションを即時成行決済し、全戦略を停止して本番ロックを再施錠します。実行しますか？")) return;
    setBusyAction("emergency_stop");
    setErrMsg(null);
    try {
      const res = await api.emergencyStopQuant();
      await loadDashboard(true);
      showToast(`緊急停止完了：合計 ${res.stopped_count} 台の Bot を停止・処理しました`);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "緊急停止に失敗しました");
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleEnv = async (target: QuantEnv) => {
    if (target === "live" && !cfg?.live_unlocked) {
      setUnlockPhrase("");
      setUnlockModalOpen(true);
      return;
    }
    setBusyAction("switch_env");
    try {
      await api.patchQuantConfig(target === "simulated" ? { lock_live: true } : { active_env: "live" });
      await loadDashboard(true);
      showToast(target === "simulated" ? "デモ口座へ切り替え、本番安全ロックを施錠しました" : "本番口座表示へ切り替えました");
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "環境の切り替えに失敗しました");
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmLiveUnlock = async () => {
    setBusyAction("unlock_live");
    setErrMsg(null);
    try {
      await api.patchQuantConfig({ active_env: "live", unlock_confirm_phrase: unlockPhrase.trim() });
      setUnlockModalOpen(false);
      setBotEnv("live");
      await loadDashboard(true);
      showToast("本番安全ロックを解除しました。予算とリスク制限を必ずご確認ください");
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "ロック解除に失敗しました");
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveAndVerifyCred = async (env: QuantEnv) => {
    const form = env === "simulated" ? simKey : liveKey;
    setBusyAction(`cred:${env}`);
    setErrMsg(null);
    try {
      if (form.apiKey.trim() || form.secretKey.trim() || form.passphrase.trim()) {
        await api.saveQuantCredentials({
          env,
          api_key: form.apiKey.trim(),
          secret_key: form.secretKey.trim(),
          passphrase: form.passphrase.trim(),
        });
      }
      const status = await api.verifyQuantCredentials(env);
      if (env === "simulated") setSimKey({ apiKey: "", secretKey: "", passphrase: "" });
      else setLiveKey({ apiKey: "", secretKey: "", passphrase: "" });
      await loadDashboard(true);
      showToast(`${env === "simulated" ? "デモ口座" : "本番口座"}の疎通確認に成功しました（利用可能残高 ${status.last_balance_usdt ?? 0} USDT）`);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "API キーの保存または疎通確認に失敗しました");
    } finally {
      setBusyAction(null);
    }
  };

  const handleJumpBotToChart = (bot: QuantBot) => {
    const targetSym = Object.keys((bot.state?.positions as Record<string, unknown>) || {})[0] || bot.symbols[0];
    if (!targetSym) return;
    const markers: ScriptTradeMarker[] = orders
      .filter((o) => o.bot_id === bot.id && o.symbol === targetSym && o.status === "filled")
      .map((o) => ({
        time: o.created_at,
        position: o.side === "buy" ? ("belowBar" as const) : ("aboveBar" as const),
        shape: o.side === "buy" ? ("arrowUp" as const) : ("arrowDown" as const),
        color: o.side === "buy" ? "#26a69a" : "#ef5350",
        text: ACTION_LABEL[o.action] || o.action,
      }))
      .sort((a, b) => a.time - b.time);
    jumpToChartWithMarkers(targetSym, bot.interval as Interval, {
      name: `クオンツ約定マーカー (${bot.name})`,
      visible: true,
      plots: [],
      markers,
    });
  };

  const handleJumpBacktestToChart = () => {
    if (!backtestRes || !backtestRes.symbols.length) return;
    const sym = backtestRes.symbols[0];
    const markers: ScriptTradeMarker[] = [];
    for (const tr of backtestRes.trades.filter((t) => t.symbol === sym)) {
      markers.push({
        time: tr.entry_time,
        position: tr.side === "long" ? "belowBar" : "aboveBar",
        shape: tr.side === "long" ? "arrowUp" : "arrowDown",
        color: tr.side === "long" ? "#26a69a" : "#ef5350",
        text: tr.side === "long" ? `買 ${tr.leverage}x` : `売 ${tr.leverage}x`,
      });
      markers.push({
        time: tr.exit_time,
        position: tr.side === "long" ? "aboveBar" : "belowBar",
        shape: tr.side === "long" ? "arrowDown" : "arrowUp",
        color: tr.pnl_usdt >= 0 ? "#26a69a" : "#f59e0b",
        text: `${tr.pnl_usdt >= 0 ? "+" : ""}${tr.pnl_usdt.toFixed(2)}`,
      });
    }
    markers.sort((a, b) => a.time - b.time);
    jumpToChartWithMarkers(sym, backtestRes.interval as Interval, {
      name: `クオンツバックテスト (${STRATEGY_LABEL[backtestRes.strategy_type]})`,
      visible: true,
      plots: [],
      markers,
    });
  };

  const hasAnyVerified = Boolean(creds?.simulated?.verified || creds?.live?.verified);

  return (
    <div className="fixed inset-0 z-50 bg-[var(--tv-bg)] text-[var(--tv-text)] flex flex-col overflow-hidden select-none">
      {/* ヘッダー安全ステータスバー */}
      <header className="shrink-0 border-b border-[var(--tv-border)] bg-[var(--tv-panel)] px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setQuantFullscreen(false)}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--tv-border)] hover:bg-[var(--tv-panel-hover)] text-xs cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>チャートに戻る</span>
          </button>
          <div className="flex items-center gap-2">
            <Bot className="w-5 h-5 text-[var(--tv-accent)]" />
            <div>
              <div className="text-sm font-bold leading-tight">OKX 自動クオンツコンソール</div>
              <div className="text-[10px] text-[var(--tv-text-muted)]">米国株現物/無期限先物 + 暗号資産 · 24/7 自動監視＆リスク管理</div>
            </div>
          </div>

          <div className="hidden md:flex items-center gap-1 ml-2 p-0.5 rounded-lg bg-[var(--tv-bg)] border border-[var(--tv-border)] text-xs">
            <button
              type="button"
              onClick={() => void handleToggleEnv("simulated")}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-md cursor-pointer transition ${
                cfg?.active_env !== "live" ? "bg-[#26a69a] text-white font-semibold" : "text-[var(--tv-text-muted)] hover:text-[var(--tv-text)]"
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>デモ口座（安全）</span>
            </button>
            <button
              type="button"
              onClick={() => void handleToggleEnv("live")}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-md cursor-pointer transition ${
                cfg?.active_env === "live" && cfg?.live_unlocked
                  ? "bg-[#ef5350] text-white font-semibold"
                  : "text-[var(--tv-text-muted)] hover:text-[var(--tv-text)]"
              }`}
            >
              {cfg?.live_unlocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
              <span>{cfg?.live_unlocked ? "本番口座（解除済）" : "本番口座に切替"}</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="hidden sm:flex items-center gap-3 px-3 py-1.5 rounded-lg bg-[var(--tv-bg)] border border-[var(--tv-border)]">
            <span className="flex items-center gap-1 text-[var(--tv-text-muted)]">
              <Wallet className="w-3.5 h-3.5 text-[var(--tv-accent)]" />
              <span>OKX 利用可能:</span>
              <strong className="font-mono text-[var(--tv-text)]">
                {activeBalance !== null ? `${activeBalance.toFixed(2)} USDT` : "未接続"}
              </strong>
            </span>
            <span className="h-3.5 w-px bg-[var(--tv-border)]" />
            <span className="text-[var(--tv-text-muted)]">
              Bot 総評価額:
              <strong className="ml-1 font-mono text-[var(--tv-text)]">{totalBotSummary.equity.toFixed(2)}</strong>
              <span className={`ml-1 font-mono ${totalBotSummary.pnl >= 0 ? "text-[#26a69a]" : "text-[#ef5350]"}`}>
                ({totalBotSummary.pct >= 0 ? "+" : ""}{totalBotSummary.pct.toFixed(2)}%)
              </span>
            </span>
          </div>

          <button
            type="button"
            onClick={() => void loadDashboard(false)}
            className="p-2 rounded-lg border border-[var(--tv-border)] hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] cursor-pointer"
            title="最新状態に更新"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-[var(--tv-accent)]" : ""}`} />
          </button>

          <button
            type="button"
            disabled={busyAction === "emergency_stop"}
            onClick={() => void handleEmergencyStop()}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#ef5350] hover:bg-[#e53935] text-white font-semibold shadow-sm cursor-pointer disabled:opacity-60"
          >
            <OctagonAlert className="w-4 h-4" />
            <span>全決済 / 緊急停止</span>
          </button>
        </div>
      </header>

      {/* サブナビゲーション */}
      <nav className="shrink-0 border-b border-[var(--tv-border)] bg-[var(--tv-panel)]/70 px-3 sm:px-5 flex items-center gap-1 overflow-x-auto no-scrollbar text-xs">
        {([
          { id: "bots", icon: TrendingUp, label: `Bot ダッシュボード (${bots.length})` },
          { id: "workshop", icon: Wrench, label: "戦略ワークショップ · 新規作成＆検証" },
          { id: "orders", icon: Activity, label: `約定・リスクログ (${orders.length})` },
          { id: "settings", icon: KeyRound, label: "API キー・通知設定" },
        ] as const).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`flex items-center gap-1.5 px-3.5 py-2.5 border-b-2 shrink-0 cursor-pointer transition ${
              tab === item.id
                ? "border-[var(--tv-accent)] text-[var(--tv-accent)] font-semibold"
                : "border-transparent text-[var(--tv-text-muted)] hover:text-[var(--tv-text)]"
            }`}
          >
            <item.icon className="w-3.5 h-3.5" />
            <span>{item.label}</span>
          </button>
        ))}
      </nav>

      {/* エラーバナー */}
      {errMsg && (
        <div className="shrink-0 mx-4 mt-3 px-3.5 py-2 rounded-lg border border-[#ef5350]/40 bg-[#ef5350]/12 text-[#ef5350] text-xs flex items-center justify-between gap-2">
          <span className="flex items-center gap-2"><AlertTriangle className="w-4 h-4 shrink-0" /><span>{errMsg}</span></span>
          <button type="button" onClick={() => setErrMsg(null)} className="p-0.5 cursor-pointer"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {/* メインスクロール領域 */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-5 select-text">
        {/* ==================== TAB 1: Bot ダッシュボード ==================== */}
        {tab === "bots" && (
          <div className="max-w-7xl mx-auto space-y-4">
            {!hasAnyVerified && (
              <div className="rounded-xl border border-[#2962ff]/40 bg-[#2962ff]/8 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-[var(--tv-text)] flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-[var(--tv-accent)]" />
                    <span>3ステップで始める（まずはデモ口座でノーリスク検証）</span>
                  </div>
                  <div className="text-xs text-[var(--tv-text-muted)] leading-relaxed">
                    ① OKX 画面で「デモ取引」へ切り替え、デモ用 API キーを発行（「読取・取引」のみ許可し、出金権限は絶対に無効） →
                    ② 右のボタンからキーを保存＆疎通テスト → ③「戦略ワークショップ」で過去データ検証後、Bot を起動！
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setTab("settings")}
                    className="px-3 py-1.5 rounded-lg bg-[var(--tv-accent)] text-white text-xs font-medium cursor-pointer"
                  >
                    デモ API キー設定へ
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab("workshop")}
                    className="px-3 py-1.5 rounded-lg border border-[var(--tv-border)] bg-[var(--tv-panel)] text-xs cursor-pointer"
                  >
                    先にバックテストを試す
                  </button>
                </div>
              </div>
            )}

            {bots.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--tv-border)] bg-[var(--tv-panel)]/50 p-10 text-center space-y-3">
                <Bot className="w-10 h-10 text-[var(--tv-text-muted)] mx-auto opacity-60" />
                <div className="text-sm font-medium">クオンツ Bot がまだ作成されていません</div>
                <div className="text-xs text-[var(--tv-text-muted)]">
                  「戦略ワークショップ」からトレンドブレイク・自動グリッド・モメンタム入替テンプレートを選び、少額予算で複数戦略を並行比較できます。
                </div>
                <button
                  type="button"
                  onClick={() => setTab("workshop")}
                  className="px-4 py-2 rounded-lg bg-[var(--tv-accent)] text-white text-xs font-medium cursor-pointer"
                >
                  戦略ワークショップで最初の Bot を作成
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {bots.map((bot) => {
                  const eq = Number(bot.state?.equity_usdt ?? bot.budget_usdt);
                  const pnl = eq - bot.budget_usdt;
                  const pct = bot.budget_usdt > 0 ? (pnl / bot.budget_usdt) * 100 : 0;
                  const positions = Object.entries((bot.state?.positions as Record<string, Record<string, unknown>>) || {});
                  const gridCountHolding = Object.keys((bot.state?.grid_lots as Record<string, unknown>) || {}).length;
                  const statusBadge =
                    bot.status === "running"
                      ? { txt: "稼働中", cls: "bg-[#26a69a]/20 text-[#26a69a]" }
                      : bot.status === "halted"
                        ? { txt: "リスク停止", cls: "bg-[#ef5350]/20 text-[#ef5350]" }
                        : { txt: "一時停止", cls: "bg-[var(--tv-bg)] text-[var(--tv-text-muted)]" };

                  return (
                    <div key={bot.id} className="rounded-xl border border-[var(--tv-border)] bg-[var(--tv-panel)] p-4 flex flex-col gap-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${bot.env === "live" ? "bg-[#ef5350]/20 text-[#ef5350]" : "bg-[#26a69a]/20 text-[#26a69a]"}`}>
                              {bot.env === "live" ? "本番" : "デモ"}
                            </span>
                            <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${statusBadge.cls}`}>
                              {statusBadge.txt}
                            </span>
                            <span className="px-1.5 py-0.5 rounded text-[10px] bg-[var(--tv-bg)] border border-[var(--tv-border)]">
                              {STRATEGY_LABEL[bot.strategy_type]}
                            </span>
                          </div>
                          <h3 className="mt-1.5 text-sm font-bold truncate">{bot.name}</h3>
                          <div className="text-[11px] text-[var(--tv-text-muted)] truncate">
                            {bot.interval} · {bot.instrument_mode === "swap" ? `無期限分離(≤${bot.max_leverage}x)` : "現物レバレッジなし"} · {bot.symbols.join(", ")}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-base font-mono font-bold">{eq.toFixed(2)} <span className="text-[10px] font-normal text-[var(--tv-text-muted)]">USDT</span></div>
                          <div className={`text-xs font-mono font-medium ${pnl >= 0 ? "text-[#26a69a]" : "text-[#ef5350]"}`}>
                            {pnl >= 0 ? "+" : ""}{pnl.toFixed(2)} ({pct >= 0 ? "+" : ""}{pct.toFixed(2)}%)
                          </div>
                        </div>
                      </div>

                      <div className="rounded-lg bg-[var(--tv-bg)]/60 border border-[var(--tv-border)]/60 px-2 py-1">
                        <MiniEquitySparkline points={bot.equity_curve} base={bot.budget_usdt} />
                      </div>

                      <div className="text-[11px] space-y-1">
                        <div className="flex justify-between text-[var(--tv-text-muted)]">
                          <span>割当予算: {bot.budget_usdt.toFixed(2)} USDT</span>
                          <span>リスク制限: 日次{bot.max_daily_loss_pct}% / DD{bot.max_drawdown_pct}%</span>
                        </div>
                        {positions.length > 0 ? (
                          <div className="space-y-1 pt-1">
                            {positions.map(([sym, pos]) => (
                              <div key={sym} className="px-2 py-1 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] flex items-center justify-between text-[11px]">
                                <span className="font-mono font-medium">
                                  {sym} <span className={pos.side === "long" ? "text-[#26a69a]" : "text-[#ef5350]"}>{pos.side === "long" ? "買" : "売"} {String(pos.leverage ?? 1)}x</span>
                                </span>
                                <span className="font-mono text-[var(--tv-text-muted)]">
                                  平均 {formatPrice(Number(pos.entry_px ?? 0))} · SL {pos.stop_loss ? formatPrice(Number(pos.stop_loss)) : "--"}
                                </span>
                              </div>
                            ))}
                          </div>
                        ) : gridCountHolding > 0 ? (
                          <div className="px-2 py-1 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] text-[11px] text-[var(--tv-text-muted)]">
                            現在グリッドで <strong className="text-[var(--tv-text)]">{gridCountHolding}</strong> 段分の現物を保有中（上位ライン到達で利確待機）
                          </div>
                        ) : (
                          <div className="text-[var(--tv-text-muted)] truncate">
                            ステータス：{bot.halt_reason || String(bot.state?.last_note || "ノーポジション待機中")}
                          </div>
                        )}
                      </div>

                      <div className="pt-2 border-t border-[var(--tv-border)] flex flex-wrap items-center justify-between gap-1.5 text-xs">
                        <div className="flex items-center gap-1.5">
                          {bot.status === "running" ? (
                            <button
                              type="button"
                              disabled={busyAction === `pause:${bot.id}`}
                              onClick={() => void handleBotAction(bot, "pause")}
                              className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#f59e0b]/18 text-[#f59e0b] hover:bg-[#f59e0b]/28 cursor-pointer"
                            >
                              <Pause className="w-3.5 h-3.5" /><span>一時停止</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busyAction === `start:${bot.id}`}
                              onClick={() => void handleBotAction(bot, "start")}
                              className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#26a69a] text-white hover:opacity-90 cursor-pointer"
                            >
                              <Play className="w-3.5 h-3.5" /><span>起動</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busyAction === `close:${bot.id}`}
                            onClick={() => void handleBotAction(bot, "close")}
                            className="px-2.5 py-1 rounded border border-[#ef5350]/40 text-[#ef5350] hover:bg-[#ef5350]/12 cursor-pointer"
                          >
                            全決済
                          </button>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleJumpBotToChart(bot)}
                            className="flex items-center gap-1 px-2 py-1 rounded border border-[var(--tv-border)] hover:border-[var(--tv-accent)] text-[11px] cursor-pointer"
                            title="チャートへ移動してリアルタイム推移と売買ポイントを表示"
                          >
                            <ExternalLink className="w-3 h-3" /><span>チャート表示</span>
                          </button>
                          {bot.status !== "running" && (
                            <button
                              type="button"
                              disabled={busyAction === `delete:${bot.id}`}
                              onClick={() => void handleBotAction(bot, "delete")}
                              className="p-1.5 rounded text-[var(--tv-text-muted)] hover:text-[#ef5350] cursor-pointer"
                              title="Bot を削除"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 2: 戦略ワークショップ ==================== */}
        {tab === "workshop" && (
          <div className="max-w-7xl mx-auto space-y-5">
            {/* Step 1: 戦略テンプレート選択 */}
            <section className="space-y-2">
              <div className="text-xs font-semibold text-[var(--tv-text-muted)]">ステップ 1：ノーコード戦略テンプレートを選択（複数 Bot を作成して同時比較可能）</div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {STRATEGY_CARDS.map((card) => {
                  const active = strategyType === card.id;
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => selectStrategyPreset(card)}
                      className={`text-left rounded-xl border p-3.5 cursor-pointer transition ${
                        active
                          ? "border-[var(--tv-accent)] bg-[#2962ff]/10 shadow-sm"
                          : "border-[var(--tv-border)] bg-[var(--tv-panel)] hover:border-[var(--tv-accent)]/50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-sm">{card.title}</span>
                        <span className="px-2 py-0.5 rounded-full bg-[var(--tv-bg)] border border-[var(--tv-border)] text-[10px] text-[var(--tv-accent)] shrink-0">
                          {card.badge}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#26a69a] mt-1">{card.subtitle}</div>
                      <p className="text-[11px] text-[var(--tv-text-muted)] mt-2 leading-relaxed">{card.desc}</p>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Step 2 & 3: パラメータと銘柄バスケット設定 */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* 左側：パラメータ設定 */}
              <div className="lg:col-span-5 rounded-xl border border-[var(--tv-border)] bg-[var(--tv-panel)] p-4 space-y-3.5 text-xs">
                <div className="font-bold text-sm">ステップ 2：予算・動的レバレッジ・リスク制限の設定</div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] text-[var(--tv-text-muted)]">Bot 名</label>
                    <input
                      value={botName}
                      onChange={(e) => setBotName(e.target.value)}
                      className="mt-1 w-full px-2.5 py-1.5 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] outline-none focus:border-[var(--tv-accent)]"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[var(--tv-text-muted)]">実行環境</label>
                    <div className="mt-1 grid grid-cols-2 gap-1 p-0.5 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)]">
                      <button
                        type="button"
                        onClick={() => setBotEnv("simulated")}
                        className={`py-1 rounded cursor-pointer ${botEnv === "simulated" ? "bg-[#26a69a] text-white font-medium" : "text-[var(--tv-text-muted)]"}`}
                      >
                        デモ口座
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (!cfg?.live_unlocked) {
                            setUnlockPhrase("");
                            setUnlockModalOpen(true);
                          } else {
                            setBotEnv("live");
                          }
                        }}
                        className={`py-1 rounded cursor-pointer ${botEnv === "live" ? "bg-[#ef5350] text-white font-medium" : "text-[var(--tv-text-muted)]"}`}
                      >
                        本番口座
                      </button>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="text-[11px] text-[var(--tv-text-muted)]">割当予算 (USDT)</label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={budgetUsdt}
                      onChange={(e) => setBudgetUsdt(e.target.value)}
                      className="mt-1 w-full px-2.5 py-1.5 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] font-mono outline-none focus:border-[var(--tv-accent)]"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[var(--tv-text-muted)]">商品タイプ</label>
                    <select
                      value={instMode}
                      onChange={(e) => {
                        const next = e.target.value as QuantInstrumentMode;
                        setInstMode(next);
                        applyBasket(basketId, next);
                      }}
                      className="mt-1 w-full px-2 py-1.5 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] outline-none"
                    >
                      <option value="swap">無期限先物 (ショート可)</option>
                      <option value="spot">現物 (レバレッジなし)</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] text-[var(--tv-text-muted)]">時間足</label>
                    <select
                      value={interval}
                      onChange={(e) => setInterval(e.target.value as Interval)}
                      className="mt-1 w-full px-2 py-1.5 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] outline-none"
                    >
                      <option value="5m">5分足</option>
                      <option value="15m">15分足 (推奨)</option>
                      <option value="1h">1時間足 (推奨)</option>
                      <option value="4h">4時間足</option>
                      <option value="1d">日足</option>
                    </select>
                  </div>
                </div>

                {instMode === "swap" && (
                  <div className="rounded-lg border border-[var(--tv-border)] bg-[var(--tv-bg)]/60 p-3 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">動的レバレッジ方式（分離マージン強制）</span>
                      <span className="font-mono text-[var(--tv-accent)] font-bold">最大 {maxLeverage}x</span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setLeverageMode("volatility_target")}
                        className={`p-2 rounded border text-left cursor-pointer ${
                          leverageMode === "volatility_target" ? "border-[var(--tv-accent)] bg-[#2962ff]/12" : "border-[var(--tv-border)]"
                        }`}
                      >
                        <div className="font-semibold">ボラティリティ逆算 (推奨)</div>
                        <div className="text-[10px] text-[var(--tv-text-muted)]">損切り幅が狭ければ高倍率、変動大なら自動で倍率低下</div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setLeverageMode("signal_strength")}
                        className={`p-2 rounded border text-left cursor-pointer ${
                          leverageMode === "signal_strength" ? "border-[var(--tv-accent)] bg-[#2962ff]/12" : "border-[var(--tv-border)]"
                        }`}
                      >
                        <div className="font-semibold">シグナル強度連動</div>
                        <div className="text-[10px] text-[var(--tv-text-muted)]">トレンドと出来高が強く一致したブレイク時に倍率拡大</div>
                      </button>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={50}
                      value={maxLeverage}
                      onChange={(e) => setMaxLeverage(Number(e.target.value))}
                      className="w-full accent-[#2962ff]"
                    />
                    <div className="flex justify-between text-[10px] text-[var(--tv-text-muted)]">
                      <span>1x 保守的</span>
                      <span>10x</span>
                      <span>25x</span>
                      <span>50x 最大（OKX 銘柄上限に自動制限）</span>
                    </div>
                  </div>
                )}

                {strategyType === "spot_grid" && (
                  <div className="rounded-lg border border-[var(--tv-border)] bg-[var(--tv-bg)]/60 p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">自動グリッド価格帯（空欄で自動計算）</span>
                      <button
                        type="button"
                        disabled={busyAction === "grid_rec"}
                        onClick={() => void handleRecommendGrid()}
                        className="px-2 py-1 rounded bg-[var(--tv-accent)]/20 text-[var(--tv-accent)] hover:bg-[var(--tv-accent)]/30 text-[11px] cursor-pointer"
                      >
                        {busyAction === "grid_rec" ? "算出中..." : "AI 推奨レンジを算出"}
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="text-[10px] text-[var(--tv-text-muted)]">下限価格</label>
                        <input value={gridLower} onChange={(e) => setGridLower(e.target.value)} placeholder="自動" className="mt-0.5 w-full px-2 py-1 rounded bg-[var(--tv-panel)] border border-[var(--tv-border)] font-mono" />
                      </div>
                      <div>
                        <label className="text-[10px] text-[var(--tv-text-muted)]">上限価格</label>
                        <input value={gridUpper} onChange={(e) => setGridUpper(e.target.value)} placeholder="自動" className="mt-0.5 w-full px-2 py-1 rounded bg-[var(--tv-panel)] border border-[var(--tv-border)] font-mono" />
                      </div>
                      <div>
                        <label className="text-[10px] text-[var(--tv-text-muted)]">グリッド数</label>
                        <input type="number" min={3} max={30} value={gridCount} onChange={(e) => setGridCount(e.target.value)} className="mt-0.5 w-full px-2 py-1 rounded bg-[var(--tv-panel)] border border-[var(--tv-border)] font-mono" />
                      </div>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="text-[10px] text-[var(--tv-text-muted)]">1取引リスク (%)</label>
                    <input type="number" step="0.5" value={riskPerTradePct} onChange={(e) => setRiskPerTradePct(e.target.value)} className="mt-0.5 w-full px-2 py-1 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] font-mono" />
                  </div>
                  <div>
                    <label className="text-[10px] text-[var(--tv-text-muted)]">日次損失上限 (%)</label>
                    <input type="number" step="1" value={maxDailyLossPct} onChange={(e) => setMaxDailyLossPct(e.target.value)} className="mt-0.5 w-full px-2 py-1 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] font-mono" />
                  </div>
                  <div>
                    <label className="text-[10px] text-[var(--tv-text-muted)]">最大DD遮断 (%)</label>
                    <input type="number" step="1" value={maxDrawdownPct} onChange={(e) => setMaxDrawdownPct(e.target.value)} className="mt-0.5 w-full px-2 py-1 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] font-mono" />
                  </div>
                </div>

                <div className="text-[11px] text-[var(--tv-text-muted)] bg-[var(--tv-bg)]/50 px-2.5 py-2 rounded border border-[var(--tv-border)]/70">
                  リスク保護ルール：{instMode === "swap" ? "無期限先物が損失上限に到達すると、ロスカット防止のため即時全決済＆自動停止します。" : "現物が損失上限に到達すると、新規買い注文のみ停止し保有現物は底値投げ売りせず保持します。"}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
                    <input type="checkbox" checked={autoStartOnCreate} onChange={(e) => setAutoStartOnCreate(e.target.checked)} />
                    <span>作成後すぐに起動する</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={backtestLoading}
                      onClick={() => void handleRunBacktest()}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--tv-accent)] text-[var(--tv-accent)] hover:bg-[#2962ff]/10 font-medium cursor-pointer disabled:opacity-50"
                    >
                      <FlaskConical className="w-3.5 h-3.5" />
                      <span>{backtestLoading ? "過去データ検証中..." : `${budgetUsdt || 10} USDT で検証`}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyAction === "create_bot"}
                      onClick={() => void handleCreateBot()}
                      className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--tv-accent)] text-white font-semibold hover:opacity-90 cursor-pointer disabled:opacity-50"
                    >
                      <Coins className="w-3.5 h-3.5" />
                      <span>保存して Bot を作成</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* 右側：プリセットバスケット＆銘柄ピッカー */}
              <div className="lg:col-span-7 rounded-xl border border-[var(--tv-border)] bg-[var(--tv-panel)] p-4 flex flex-col gap-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-sm">ステップ 3：銘柄バスケットを選択または個別編集（選択中 {selectedSymbols.length} 銘柄）</div>
                  <span className="text-[11px] text-[var(--tv-text-muted)]">
                    {instLoading ? "OKX 最小注文条件を同期中..." : `${botEnv === "simulated" ? "デモ口座" : "本番口座"}の取引可能${instMode === "swap" ? "無期限先物" : "現物"}一覧`}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {baskets.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => applyBasket(b.id, instMode)}
                      className={`p-2.5 rounded-lg border text-left cursor-pointer transition ${
                        basketId === b.id ? "border-[var(--tv-accent)] bg-[#2962ff]/10" : "border-[var(--tv-border)] bg-[var(--tv-bg)] hover:border-[var(--tv-accent)]/50"
                      }`}
                    >
                      <div className="font-semibold">{b.name}</div>
                      <div className="text-[10px] text-[var(--tv-text-muted)] mt-0.5 line-clamp-2">{b.description}</div>
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {selectedSymbols.map((sym) => (
                    <span key={sym} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--tv-accent)]/15 text-[var(--tv-accent)] font-mono text-[11px]">
                      <span>{sym}</span>
                      <button type="button" onClick={() => toggleSymbol(sym)} className="hover:text-[#ef5350] cursor-pointer"><X className="w-3 h-3" /></button>
                    </span>
                  ))}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-72 overflow-y-auto pr-1">
                  {filteredInstruments.map((rule) => {
                    const checked = selectedSymbols.includes(rule.inst_id);
                    const budgetNum = Math.max(1, Number(budgetUsdt) || 10);
                    const maxNotional = budgetNum * (rule.inst_type === "SWAP" ? Math.min(maxLeverage, rule.max_lever) : 1);
                    const overBudget = rule.min_notional_usdt !== null && rule.min_notional_usdt > maxNotional;
                    return (
                      <button
                        key={rule.inst_id}
                        type="button"
                        onClick={() => toggleSymbol(rule.inst_id)}
                        className={`p-2 rounded-lg border text-left cursor-pointer transition ${
                          checked ? "border-[var(--tv-accent)] bg-[#2962ff]/12" : "border-[var(--tv-border)] bg-[var(--tv-bg)]/60 hover:bg-[var(--tv-panel-hover)]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono font-semibold truncate">{rule.inst_id}</span>
                          {rule.inst_type === "SWAP" && <span className="text-[10px] text-[var(--tv-text-muted)]">≤{rule.max_lever}x</span>}
                        </div>
                        <div className="text-[10px] text-[var(--tv-text-muted)] truncate mt-0.5">{rule.display_name}</div>
                        <div className="flex items-center justify-between mt-1 text-[10px] font-mono">
                          <span>{rule.last_price ? `$${formatPrice(rule.last_price)}` : "--"}</span>
                          <span className={overBudget ? "text-[#f59e0b]" : "text-[#26a69a]"}>
                            最小 {rule.min_notional_usdt !== null ? `${rule.min_notional_usdt.toFixed(2)}U` : "--"}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* バックテスト結果パネル */}
            {backtestRes && (
              <div className="rounded-xl border border-[var(--tv-border)] bg-[var(--tv-panel)] p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-sm">
                    過去データ・バックテスト結果 · {STRATEGY_LABEL[backtestRes.strategy_type]}（初期資金 {backtestRes.budget_usdt} USDT · 手数料・スリッページ考慮）
                  </div>
                  <button
                    type="button"
                    onClick={handleJumpBacktestToChart}
                    className="flex items-center gap-1 px-2.5 py-1 rounded border border-[var(--tv-accent)] text-[var(--tv-accent)] hover:bg-[#2962ff]/10 cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>売買ポイントをチャートで表示</span>
                  </button>
                </div>

                {backtestRes.warnings.length > 0 && (
                  <div className="p-2.5 rounded-lg bg-[#f59e0b]/12 border border-[#f59e0b]/35 text-[#f59e0b] space-y-1">
                    {backtestRes.warnings.map((w, idx) => (
                      <div key={idx}>• {w}</div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
                  {[
                    { k: "総リターン", v: `${backtestRes.metrics.total_return_pct >= 0 ? "+" : ""}${backtestRes.metrics.total_return_pct.toFixed(2)}%`, cls: backtestRes.metrics.total_return_pct >= 0 ? "text-[#26a69a]" : "text-[#ef5350]" },
                    { k: "最終評価額", v: `${backtestRes.metrics.final_equity.toFixed(2)} U`, cls: "text-[var(--tv-accent)]" },
                    { k: "勝率", v: `${backtestRes.metrics.win_rate_pct.toFixed(1)}%`, cls: "" },
                    { k: "PF (損益比)", v: backtestRes.metrics.profit_factor.toFixed(2), cls: "" },
                    { k: "最大DD", v: `-${backtestRes.metrics.max_drawdown_pct.toFixed(2)}%`, cls: "text-[#ef5350]" },
                    { k: "シャープレシオ", v: backtestRes.metrics.sharpe_ratio.toFixed(2), cls: "" },
                    { k: "年率換算", v: `${backtestRes.metrics.annual_return_pct.toFixed(1)}%`, cls: "" },
                    { k: "取引回数", v: String(backtestRes.metrics.total_trades), cls: "" },
                  ].map((item) => (
                    <div key={item.k} className="p-2 rounded-lg bg-[var(--tv-bg)] border border-[var(--tv-border)]">
                      <div className="text-[10px] text-[var(--tv-text-muted)]">{item.k}</div>
                      <div className={`text-sm font-mono font-bold mt-0.5 ${item.cls}`}>{item.v}</div>
                    </div>
                  ))}
                </div>

                <div className="rounded-lg bg-[var(--tv-bg)] border border-[var(--tv-border)] p-2">
                  <MiniEquitySparkline points={backtestRes.equity_curve} base={backtestRes.budget_usdt} />
                </div>

                {backtestRes.trades.length > 0 && (
                  <div className="max-h-52 overflow-y-auto border border-[var(--tv-border)] rounded-lg">
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead className="bg-[var(--tv-bg)] text-[var(--tv-text-muted)] sticky top-0">
                        <tr>
                          <th className="p-2">銘柄</th>
                          <th className="p-2">方向/倍率</th>
                          <th className="p-2">参入価格</th>
                          <th className="p-2">決済価格</th>
                          <th className="p-2">手数料</th>
                          <th className="p-2">純損益</th>
                          <th className="p-2">決済理由</th>
                        </tr>
                      </thead>
                      <tbody>
                        {backtestRes.trades.slice(-20).reverse().map((tr, i) => (
                          <tr key={i} className="border-t border-[var(--tv-border)]/60">
                            <td className="p-2 font-mono font-medium">{tr.symbol}</td>
                            <td className={`p-2 ${tr.side === "long" ? "text-[#26a69a]" : "text-[#ef5350]"}`}>{tr.side === "long" ? "ロング" : "ショート"} {tr.leverage}x</td>
                            <td className="p-2 font-mono">{formatPrice(tr.entry_price)}</td>
                            <td className="p-2 font-mono">{formatPrice(tr.exit_price)}</td>
                            <td className="p-2 font-mono text-[var(--tv-text-muted)]">{tr.fee_usdt.toFixed(4)}</td>
                            <td className={`p-2 font-mono font-medium ${tr.pnl_usdt >= 0 ? "text-[#26a69a]" : "text-[#ef5350]"}`}>
                              {tr.pnl_usdt >= 0 ? "+" : ""}{tr.pnl_usdt.toFixed(3)} ({tr.return_pct >= 0 ? "+" : ""}{tr.return_pct.toFixed(1)}%)
                            </td>
                            <td className="p-2 text-[var(--tv-text-muted)]">{tr.reason}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 3: 約定・リスクログ ==================== */}
        {tab === "orders" && (
          <div className="max-w-7xl mx-auto rounded-xl border border-[var(--tv-border)] bg-[var(--tv-panel)] overflow-hidden text-xs">
            {orders.length === 0 ? (
              <div className="p-10 text-center text-[var(--tv-text-muted)]">自動取引の注文履歴はまだありません</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead className="bg-[var(--tv-bg)] text-[var(--tv-text-muted)]">
                    <tr>
                      <th className="p-2.5">時刻</th>
                      <th className="p-2.5">環境</th>
                      <th className="p-2.5">銘柄</th>
                      <th className="p-2.5">アクション</th>
                      <th className="p-2.5">数量 / 倍率</th>
                      <th className="p-2.5">平均約定価格</th>
                      <th className="p-2.5">損益 (USDT)</th>
                      <th className="p-2.5">OKX 注文ID</th>
                      <th className="p-2.5">状態 / 詳細</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orders.map((o) => (
                      <tr key={o.id} className="border-t border-[var(--tv-border)]/60 hover:bg-[var(--tv-panel-hover)]/40">
                        <td className="p-2.5 font-mono text-[var(--tv-text-muted)] whitespace-nowrap">{formatUnixTime(o.created_at, timezone)}</td>
                        <td className="p-2.5">{o.env === "live" ? <span className="text-[#ef5350] font-medium">本番</span> : <span className="text-[#26a69a]">デモ</span>}</td>
                        <td className="p-2.5 font-mono font-medium">{o.symbol}</td>
                        <td className="p-2.5">{ACTION_LABEL[o.action] || o.action}</td>
                        <td className="p-2.5 font-mono">{o.sz} ({o.leverage}x)</td>
                        <td className="p-2.5 font-mono">{o.fill_price ? formatPrice(o.fill_price) : "--"}</td>
                        <td className={`p-2.5 font-mono ${o.realized_pnl_usdt === null ? "" : o.realized_pnl_usdt >= 0 ? "text-[#26a69a]" : "text-[#ef5350]"}`}>
                          {o.realized_pnl_usdt === null ? "--" : `${o.realized_pnl_usdt >= 0 ? "+" : ""}${o.realized_pnl_usdt.toFixed(4)}`}
                        </td>
                        <td className="p-2.5 font-mono text-[var(--tv-text-muted)]">{o.okx_ord_id || "--"}</td>
                        <td className="p-2.5 max-w-xs truncate" title={o.error_msg || o.reason}>
                          {o.status === "error" ? <span className="text-[#ef5350]">{o.error_msg || "失敗"}</span> : <span className="text-[var(--tv-text-muted)]">{o.reason}</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 4: API キー・通知設定 ==================== */}
        {tab === "settings" && (
          <div className="max-w-5xl mx-auto space-y-5 text-xs">
            <div className="rounded-xl border border-[#f59e0b]/40 bg-[#f59e0b]/8 p-3.5 text-[#f59e0b] flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="leading-relaxed">
                <strong>OKX API キー発行時のセキュリティ注意：</strong>① OKX の「デモ口座用キー」と「本番口座用キー」は別々に発行する必要があり、混用できません；② 権限は<strong>「読取」と「取引」のみ</strong>を有効にし、<strong>「出金」権限は絶対に無効</strong>にしてください；③ 本番キーには固定 IP 制限を推奨します；④ キーはローカル DB に暗号化保存され、ブラウザへ平文返却されません。
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {([
                { env: "simulated" as const, title: "デモ口座 API キー（ノーリスク検証用）", form: simKey, setForm: setSimKey },
                { env: "live" as const, title: "本番口座 API キー（実資金トレード）", form: liveKey, setForm: setLiveKey },
              ]).map(({ env, title, form, setForm }) => {
                const st = creds?.[env];
                return (
                  <div key={env} className="rounded-xl border border-[var(--tv-border)] bg-[var(--tv-panel)] p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sm">{title}</span>
                      {st?.verified ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#26a69a]/20 text-[#26a69a] text-[10px] font-medium">
                          <CheckCircle2 className="w-3 h-3" /><span>接続確認済</span>
                        </span>
                      ) : st?.has_credentials ? (
                        <span className="px-2 py-0.5 rounded-full bg-[#f59e0b]/20 text-[#f59e0b] text-[10px]">未検証</span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-[var(--tv-bg)] text-[var(--tv-text-muted)] text-[10px]">未設定</span>
                      )}
                    </div>

                    {st?.has_credentials && (
                      <div className="px-2.5 py-2 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] flex items-center justify-between text-[11px]">
                        <span>保存済 Key: <strong className="font-mono">{st.api_key_mask}</strong></span>
                        <span>残高: <strong className="font-mono">{st.last_balance_usdt !== null ? `${st.last_balance_usdt.toFixed(2)} USDT` : "--"}</strong></span>
                      </div>
                    )}

                    <div className="space-y-2">
                      <input
                        value={form.apiKey}
                        onChange={(e) => setForm({ ...form, apiKey: e.target.value })}
                        placeholder={st?.has_credentials ? "新しい API Key（空欄なら保存済キーで疎通テスト）" : "OKX API Key を貼り付け"}
                        className="w-full px-2.5 py-1.5 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] font-mono outline-none focus:border-[var(--tv-accent)]"
                      />
                      <input
                        type="password"
                        value={form.secretKey}
                        onChange={(e) => setForm({ ...form, secretKey: e.target.value })}
                        placeholder="Secret Key を貼り付け"
                        className="w-full px-2.5 py-1.5 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] font-mono outline-none focus:border-[var(--tv-accent)]"
                      />
                      <input
                        type="password"
                        value={form.passphrase}
                        onChange={(e) => setForm({ ...form, passphrase: e.target.value })}
                        placeholder="発行時に設定した Passphrase を入力"
                        className="w-full px-2.5 py-1.5 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] font-mono outline-none focus:border-[var(--tv-accent)]"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        disabled={busyAction === `cred:${env}`}
                        onClick={() => void handleSaveAndVerifyCred(env)}
                        className="px-3 py-1.5 rounded-lg bg-[var(--tv-accent)] text-white font-medium hover:opacity-90 cursor-pointer disabled:opacity-50"
                      >
                        {busyAction === `cred:${env}` ? "OKX へ接続中..." : "保存して疎通テスト"}
                      </button>
                      {st?.has_credentials && (
                        <button
                          type="button"
                          onClick={async () => {
                            if (!window.confirm(`${env === "simulated" ? "デモ口座" : "本番口座"}の API キーを削除しますか？`)) return;
                            await api.deleteQuantCredentials(env);
                            await loadDashboard(true);
                          }}
                          className="px-2.5 py-1.5 rounded border border-[#ef5350]/40 text-[#ef5350] hover:bg-[#ef5350]/10 cursor-pointer"
                        >
                          キーを削除
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Slack / Discord Webhook 通知設定 */}
            <div className="rounded-xl border border-[var(--tv-border)] bg-[var(--tv-panel)] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-sm">Slack / Discord Webhook 通知（日本環境向け推奨）</div>
                <div className="flex items-center gap-1.5 text-[10px]">
                  <span className={`px-2 py-0.5 rounded-full font-medium ${cfg?.slack_enabled ? "bg-[#26a69a]/15 text-[#26a69a]" : "bg-white/5 text-[var(--tv-text-muted)]"}`}>
                    Slack: {cfg?.slack_enabled ? "有効" : "無効"}
                  </span>
                  <span className={`px-2 py-0.5 rounded-full font-medium ${cfg?.discord_enabled ? "bg-[#26a69a]/15 text-[#26a69a]" : "bg-white/5 text-[var(--tv-text-muted)]"}`}>
                    Discord: {cfg?.discord_enabled ? "有効" : "無効"}
                  </span>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-[11px] text-[var(--tv-text-muted)]">Slack Incoming Webhook URL（空欄時はサーバー側の SLACK_WEBHOOK_URL を使用）</label>
                  <input
                    value={slackUrl}
                    onChange={(e) => setSlackUrl(e.target.value)}
                    placeholder="https://hooks.slack.com/services/..."
                    className="w-full px-2.5 py-1.5 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] font-mono outline-none focus:border-[var(--tv-accent)]"
                  />
                  <label className="flex items-center gap-1.5 cursor-pointer pt-0.5">
                    <input type="checkbox" checked={slackEnabled} onChange={(e) => setSlackEnabled(e.target.checked)} />
                    <span>約定・リスク停止・日次レポートを Slack に通知</span>
                  </label>
                </div>
                <div className="space-y-1.5">
                  <label className="text-[11px] text-[var(--tv-text-muted)]">Discord Webhook URL（空欄時はサーバー側の DISCORD_WEBHOOK_URL を使用）</label>
                  <input
                    value={discordUrl}
                    onChange={(e) => setDiscordUrl(e.target.value)}
                    placeholder="https://discord.com/api/webhooks/..."
                    className="w-full px-2.5 py-1.5 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] font-mono outline-none focus:border-[var(--tv-accent)]"
                  />
                  <label className="flex items-center gap-1.5 cursor-pointer pt-0.5">
                    <input type="checkbox" checked={discordEnabled} onChange={(e) => setDiscordEnabled(e.target.checked)} />
                    <span>約定・リスク停止・日次レポートを Discord に通知</span>
                  </label>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={busyAction === "sd:save"}
                  onClick={async () => {
                    setBusyAction("sd:save");
                    try {
                      await api.patchQuantConfig({
                        slack_enabled: slackEnabled,
                        slack_webhook_url: slackUrl.trim(),
                        discord_enabled: discordEnabled,
                        discord_webhook_url: discordUrl.trim(),
                      });
                      await loadDashboard(true);
                      showToast("Slack / Discord 通知設定を保存しました");
                    } catch (err) {
                      setErrMsg(err instanceof Error ? err.message : "Slack / Discord 設定の保存に失敗しました");
                    } finally {
                      setBusyAction(null);
                    }
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-[var(--tv-accent)] text-white font-medium cursor-pointer disabled:opacity-50"
                >
                  {busyAction === "sd:save" ? "保存中..." : "Slack / Discord 設定を保存"}
                </button>
                <button
                  type="button"
                  disabled={busyAction === "sd:slack"}
                  onClick={async () => {
                    setBusyAction("sd:slack");
                    try {
                      if (slackUrl.trim() !== (cfg?.slack_webhook_url ?? "") || slackEnabled !== (cfg?.slack_enabled ?? false)) {
                        await api.patchQuantConfig({ slack_enabled: slackEnabled, slack_webhook_url: slackUrl.trim() });
                        await loadDashboard(true);
                      }
                      const r = await api.testQuantSlack();
                      showToast(r.detail);
                    } catch (err) {
                      setErrMsg(err instanceof Error ? err.message : "Slack テスト送信に失敗しました");
                    } finally {
                      setBusyAction(null);
                    }
                  }}
                  className="px-3.5 py-1.5 rounded-lg border border-[var(--tv-border)] hover:bg-[var(--tv-panel-hover)] cursor-pointer disabled:opacity-50"
                >
                  Slack テスト送信
                </button>
                <button
                  type="button"
                  disabled={busyAction === "sd:discord"}
                  onClick={async () => {
                    setBusyAction("sd:discord");
                    try {
                      if (discordUrl.trim() !== (cfg?.discord_webhook_url ?? "") || discordEnabled !== (cfg?.discord_enabled ?? false)) {
                        await api.patchQuantConfig({ discord_enabled: discordEnabled, discord_webhook_url: discordUrl.trim() });
                        await loadDashboard(true);
                      }
                      const r = await api.testQuantDiscord();
                      showToast(r.detail);
                    } catch (err) {
                      setErrMsg(err instanceof Error ? err.message : "Discord テスト送信に失敗しました");
                    } finally {
                      setBusyAction(null);
                    }
                  }}
                  className="px-3.5 py-1.5 rounded-lg border border-[var(--tv-border)] hover:bg-[var(--tv-panel-hover)] cursor-pointer disabled:opacity-50"
                >
                  Discord テスト送信
                </button>
              </div>
            </div>

            {/* Lark/Feishu 通知 & スリッページ保護設定 */}
            <div className="rounded-xl border border-[var(--tv-border)] bg-[var(--tv-panel)] p-4 space-y-3">
              <div className="font-bold text-sm">Lark / Feishu 通知・日次レポート・スプレッド保護設定</div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] text-[var(--tv-text-muted)]">Lark/Feishu カスタム Bot Webhook URL（空欄時はサーバー設定を使用）</label>
                  <input
                    value={feishuUrl}
                    onChange={(e) => setFeishuUrl(e.target.value)}
                    placeholder="https://open.larksuite.com/open-apis/bot/v2/hook/..."
                    className="mt-1 w-full px-2.5 py-1.5 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] font-mono outline-none focus:border-[var(--tv-accent)]"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-[var(--tv-text-muted)]">署名シークレット Secret（{cfg?.has_feishu_secret ? "暗号化保存済・空欄で維持" : "任意"}）</label>
                  <input
                    type="password"
                    value={feishuSecret}
                    onChange={(e) => setFeishuSecret(e.target.value)}
                    placeholder="Lark/Feishu セキュリティ設定の署名シークレット"
                    className="mt-1 w-full px-2.5 py-1.5 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] font-mono outline-none focus:border-[var(--tv-accent)]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-5 pt-1">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={feishuEnabled} onChange={(e) => setFeishuEnabled(e.target.checked)} />
                  <span>約定・リスク停止を Lark/Feishu へ通知</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={dailyReportEnabled} onChange={(e) => setDailyReportEnabled(e.target.checked)} />
                  <span>毎朝 09:00 JST に日次損益レポートを自動配信</span>
                </label>
                <div className="flex items-center gap-1.5">
                  <span className="text-[var(--tv-text-muted)]">最大許容スプレッド保護 (bps):</span>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={maxSpreadBps}
                    onChange={(e) => setMaxSpreadBps(e.target.value)}
                    className="w-16 px-2 py-1 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] font-mono"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await api.patchQuantConfig({
                        feishu_enabled: feishuEnabled,
                        feishu_webhook_url: feishuUrl,
                        ...(feishuSecret.trim() ? { feishu_webhook_secret: feishuSecret.trim() } : {}),
                        daily_report_enabled: dailyReportEnabled,
                        max_spread_bps: Math.max(1, Number(maxSpreadBps) || 25),
                      });
                      setFeishuSecret("");
                      await loadDashboard(true);
                      showToast("通知およびリスク保護設定を保存しました");
                    } catch (err) {
                      setErrMsg(err instanceof Error ? err.message : "保存に失敗しました");
                    }
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-[var(--tv-accent)] text-white font-medium cursor-pointer"
                >
                  通知・リスク設定を保存
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const r = await api.testQuantFeishu();
                      showToast(r.detail);
                    } catch (err) {
                      setErrMsg(err instanceof Error ? err.message : "Lark/Feishu テスト送信に失敗しました");
                    }
                  }}
                  className="px-3.5 py-1.5 rounded-lg border border-[var(--tv-border)] hover:bg-[var(--tv-panel-hover)] cursor-pointer"
                >
                  Lark/Feishu テスト送信
                </button>
              </div>
            </div>

            {/* Telegram Bot 通知設定 */}
            <div className="rounded-xl border border-[var(--tv-border)] bg-[var(--tv-panel)] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-sm">Telegram Bot レポート通知</div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${
                    cfg?.has_telegram_token && cfg?.telegram_chat_id
                      ? cfg.telegram_enabled
                        ? "bg-[#26a69a]/15 text-[#26a69a]"
                        : "bg-amber-500/15 text-amber-300"
                      : "bg-white/5 text-[var(--tv-text-muted)]"
                  }`}
                >
                  {cfg?.has_telegram_token && cfg?.telegram_chat_id
                    ? cfg.telegram_enabled
                      ? "設定済・通知有効"
                      : "設定済（通知オフ）"
                    : "未設定"}
                </span>
              </div>
              <p className="text-[11px] text-[var(--tv-text-muted)] leading-relaxed">
                Telegram で <span className="font-mono text-[var(--tv-text)]">@BotFather</span> に <span className="font-mono text-[var(--tv-text)]">/newbot</span> を送信して Bot Token を取得し、作成した Bot へ <span className="font-mono text-[var(--tv-text)]">/start</span> を送った後、<span className="font-mono text-[var(--tv-text)]">@userinfobot</span> 等から Chat ID（グループは通常 <span className="font-mono text-[var(--tv-text)]">-100...</span>）を取得して入力してください。
              </p>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="text-[11px] text-[var(--tv-text-muted)]">
                    Bot Token（{cfg?.has_telegram_token ? "暗号化保存済・空欄で維持" : "必須"}）
                  </label>
                  <input
                    type="password"
                    value={telegramToken}
                    onChange={(e) => setTelegramToken(e.target.value)}
                    placeholder={cfg?.has_telegram_token ? "空欄で現在の Token を維持" : "例: 1234567890:AAH..."}
                    className="mt-1 w-full px-2.5 py-1.5 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] font-mono outline-none focus:border-[var(--tv-accent)]"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-[var(--tv-text-muted)]">Chat ID（個人またはグループ ID）</label>
                  <input
                    value={telegramChatId}
                    onChange={(e) => setTelegramChatId(e.target.value)}
                    placeholder="個人: 123456789 / グループ: -1001234567890"
                    className="mt-1 w-full px-2.5 py-1.5 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] font-mono outline-none focus:border-[var(--tv-accent)]"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-[var(--tv-text-muted)]">カスタム API プロキシ URL（任意・既定は公式）</label>
                  <input
                    value={telegramApiBase}
                    onChange={(e) => setTelegramApiBase(e.target.value)}
                    placeholder="https://api.telegram.org"
                    className="mt-1 w-full px-2.5 py-1.5 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] font-mono outline-none focus:border-[var(--tv-accent)]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-5 pt-1">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={telegramEnabled}
                    onChange={(e) => setTelegramEnabled(e.target.checked)}
                  />
                  <span>約定・リスク停止・日次レポートを Telegram に通知</span>
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={busyAction === "tg:save" || busyAction === "tg:test"}
                  onClick={async () => {
                    setBusyAction("tg:save");
                    try {
                      await api.patchQuantConfig({
                        telegram_enabled: telegramEnabled,
                        telegram_chat_id: telegramChatId.trim(),
                        telegram_api_base: telegramApiBase.trim(),
                        ...(telegramToken.trim() ? { telegram_bot_token: telegramToken.trim() } : {}),
                      });
                      setTelegramToken("");
                      await loadDashboard(true);
                      showToast("Telegram 通知設定を保存しました");
                    } catch (err) {
                      setErrMsg(err instanceof Error ? err.message : "Telegram 設定の保存に失敗しました");
                    } finally {
                      setBusyAction(null);
                    }
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-[var(--tv-accent)] text-white font-medium cursor-pointer disabled:opacity-50"
                >
                  {busyAction === "tg:save" ? "保存中..." : "Telegram 設定を保存"}
                </button>
                <button
                  type="button"
                  disabled={busyAction === "tg:test" || busyAction === "tg:save"}
                  onClick={async () => {
                    setBusyAction("tg:test");
                    try {
                      const hasUnsavedChanges =
                        telegramToken.trim() !== "" ||
                        telegramChatId.trim() !== (cfg?.telegram_chat_id ?? "") ||
                        telegramApiBase.trim() !== (cfg?.telegram_api_base ?? "") ||
                        telegramEnabled !== (cfg?.telegram_enabled ?? false);
                      if (hasUnsavedChanges) {
                        await api.patchQuantConfig({
                          telegram_enabled: telegramEnabled,
                          telegram_chat_id: telegramChatId.trim(),
                          telegram_api_base: telegramApiBase.trim(),
                          ...(telegramToken.trim() ? { telegram_bot_token: telegramToken.trim() } : {}),
                        });
                        setTelegramToken("");
                        await loadDashboard(true);
                      }
                      const r = await api.testQuantTelegram();
                      showToast(r.detail);
                    } catch (err) {
                      setErrMsg(err instanceof Error ? err.message : "Telegram テスト送信に失敗しました");
                    } finally {
                      setBusyAction(null);
                    }
                  }}
                  className="px-3.5 py-1.5 rounded-lg border border-[var(--tv-border)] hover:bg-[var(--tv-panel-hover)] cursor-pointer disabled:opacity-50"
                >
                  {busyAction === "tg:test" ? "送信テスト中..." : "Telegram テスト送信"}
                </button>
                {cfg?.has_telegram_token && (
                  <button
                    type="button"
                    disabled={busyAction === "tg:clear"}
                    onClick={async () => {
                      if (!window.confirm("保存済みの Telegram Bot Token を削除しますか？")) return;
                      setBusyAction("tg:clear");
                      try {
                        await api.patchQuantConfig({ telegram_bot_token: "" });
                        setTelegramToken("");
                        await loadDashboard(true);
                        showToast("Telegram Bot Token を削除しました");
                      } catch (err) {
                        setErrMsg(err instanceof Error ? err.message : "削除に失敗しました");
                      } finally {
                        setBusyAction(null);
                      }
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-[#ef5350]/40 text-[#ef5350] hover:bg-[#ef5350]/10 cursor-pointer disabled:opacity-50"
                  >
                    Token 削除
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 本番モード解除確認モーダル */}
      {unlockModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-[1px] flex items-center justify-center p-4" onClick={() => setUnlockModalOpen(false)}>
          <div className="w-full max-w-md rounded-xl border border-[#ef5350]/50 bg-[var(--tv-panel)] p-5 space-y-3.5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-2 text-[#ef5350] font-bold text-sm">
              <ShieldAlert className="w-5 h-5" />
              <span>本番トレードモードのロック解除（実資金確認）</span>
            </div>
            <p className="text-xs text-[var(--tv-text-muted)] leading-relaxed">
              ロックを解除すると、本番環境で作成された Bot が実際の OKX 資金を使用して自動発注を行います。まずはデモ口座で十分に検証し、少額から開始することを推奨します。
            </p>
            <div>
              <label className="text-[11px] text-[var(--tv-text-muted)]">続行するには <strong className="text-[var(--tv-text)]">本番確認</strong> と入力してください：</label>
              <input
                value={unlockPhrase}
                onChange={(e) => setUnlockPhrase(e.target.value)}
                placeholder="入力：本番確認"
                className="mt-1.5 w-full px-3 py-2 rounded-lg bg-[var(--tv-bg)] border border-[var(--tv-border)] text-xs outline-none focus:border-[#ef5350]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1 text-xs">
              <button type="button" onClick={() => setUnlockModalOpen(false)} className="px-3 py-1.5 rounded-lg border border-[var(--tv-border)] cursor-pointer">キャンセル</button>
              <button
                type="button"
                disabled={busyAction === "unlock_live"}
                onClick={() => void handleConfirmLiveUnlock()}
                className="px-3.5 py-1.5 rounded-lg bg-[#ef5350] text-white font-semibold cursor-pointer disabled:opacity-50"
              >
                本番ロックを解除
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
