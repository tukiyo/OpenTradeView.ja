import { Bell, Pause, Play, Plus, Send, Trash2, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../services/api";
import { useActivePane, useAppStore } from "../store/useAppStore";
import type { AlertConditionKind, Interval } from "../types/market";
import { DRAWING_TOOL_LABELS } from "../utils/drawingMath";
import { formatUnixTime } from "../utils/time";

const CONDITION_OPTIONS: Array<{ kind: AlertConditionKind; label: string; group: "price" | "drawing" | "indicator" }> = [
  { kind: "price_cross_up", label: "价格上穿指定价位", group: "price" },
  { kind: "price_cross_down", label: "价格下破指定价位", group: "price" },
  { kind: "price_above", label: "价格高于指定价位", group: "price" },
  { kind: "price_below", label: "价格低于指定价位", group: "price" },
  { kind: "pct_change_above", label: "单根涨幅达到 (%)", group: "price" },
  { kind: "pct_change_below", label: "单根跌幅达到 (%)", group: "price" },
  { kind: "drawing_cross_up", label: "价格向上突破画线", group: "drawing" },
  { kind: "drawing_cross_down", label: "价格向下跌破画线", group: "drawing" },
  { kind: "rsi_above", label: "RSI 高于超买阈值", group: "indicator" },
  { kind: "rsi_below", label: "RSI 低于超卖阈值", group: "indicator" },
  { kind: "ma_cross_up", label: "SMA 快慢均线金叉", group: "indicator" },
  { kind: "ma_cross_down", label: "SMA 快慢均线死叉", group: "indicator" },
  { kind: "macd_cross_up", label: "MACD 金叉翻红", group: "indicator" },
  { kind: "macd_cross_down", label: "MACD 死叉翻绿", group: "indicator" },
];

export function AlertCenterPanel() {
  const pane = useActivePane();
  const {
    alerts,
    alertLogs,
    alertDraft,
    timezone,
    loadAlerts,
    createAlert,
    updateAlert,
    deleteAlert,
    evaluateAlertNow,
  } = useAppStore();

  const [symbol, setSymbol] = useState(pane.symbol);
  const [interval, setIntervalVal] = useState<Interval>(pane.interval);
  const [kind, setKind] = useState<AlertConditionKind>("price_cross_up");
  const [value, setValue] = useState("200");
  const [drawingId, setDrawingId] = useState("");
  const [period, setPeriod] = useState("14");
  const [fast, setFast] = useState("5");
  const [slow, setSlow] = useState("20");
  const [once, setOnce] = useState(false);
  const [cooldownSec, setCooldownSec] = useState("60");
  const [note, setNote] = useState("");

  const [popup, setPopup] = useState(true);
  const [sound, setSound] = useState(true);
  const [feishu, setFeishu] = useState(false);
  const [feishuUrl, setFeishuUrl] = useState("");
  const [feishuSecret, setFeishuSecret] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [mobileSection, setMobileSection] = useState<"create" | "rules" | "logs">("create");

  const lineDrawings = pane.drawings.filter((d) =>
    ["horizontal_line", "trend_line", "ray"].includes(d.tool_type)
  );

  useEffect(() => {
    void loadAlerts();
  }, [loadAlerts]);

  useEffect(() => {
    if (alertDraft) {
      setSymbol(alertDraft.symbol);
      setIntervalVal(alertDraft.interval);
      setKind(alertDraft.kind);
      setValue(String(alertDraft.value));
      setDrawingId(alertDraft.drawingId ?? "");
    } else if (pane.bars.length > 0) {
      setSymbol(pane.symbol);
      setIntervalVal(pane.interval);
      setValue(pane.bars[pane.bars.length - 1].close.toFixed(2));
    }
  }, [alertDraft, pane.symbol, pane.interval]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleCreate = async () => {
    setFeedback(null);
    if ((kind === "drawing_cross_up" || kind === "drawing_cross_down") && !drawingId) {
      setFeedback("请选择关联的水平线或趋势线对象");
      return;
    }
    try {
      await createAlert({
        symbol: symbol.trim().toUpperCase() || pane.symbol,
        interval,
        condition: {
          kind,
          value: Number(value) || 0,
          drawing_id: kind.startsWith("drawing_") ? drawingId || null : null,
          period: Math.max(2, Number(period) || 14),
          fast: Math.max(2, Number(fast) || 5),
          slow: Math.max(3, Number(slow) || 20),
          signal: 9,
          once,
          cooldown_sec: Math.max(5, Number(cooldownSec) || 60),
          note: note.trim(),
        },
        channels: {
          popup,
          sound,
          feishu,
          feishu_webhook_url: feishuUrl.trim(),
          feishu_webhook_secret: feishuSecret.trim(),
        },
      });
      setNote("");
      setFeedback("已创建 24/7 监控规则");
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "创建告警失败");
    }
  };

  const handleTestFeishu = async () => {
    setFeedback(null);
    try {
      const res = await api.testFeishu({
        webhook_url: feishuUrl.trim(),
        secret: feishuSecret.trim(),
        message: `来自 OpenView (${symbol}) 的飞书 Webhook 签名卡片测试通知`,
      });
      setFeedback(res.ok ? "飞书测试卡片发送成功" : `飞书发送失败：${res.detail}`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "飞书测试请求失败");
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-2 text-xs overflow-hidden">
      {/* 手机端分栏切换条 */}
      <div className="flex lg:hidden items-center gap-1 shrink-0 bg-[var(--tv-panel)] p-1 rounded border border-[var(--tv-border)]">
        {(
          [
            ["create", "新建告警"],
            ["rules", `规则 (${alerts.length})`],
            ["logs", `日志 (${alertLogs.length})`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setMobileSection(id)}
            className={`flex-1 py-1.5 rounded text-[11px] cursor-pointer transition ${
              mobileSection === id
                ? "bg-[var(--tv-accent)] text-white font-medium"
                : "text-[var(--tv-text-muted)]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* 左侧规则列表 */}
      <div
        className={`${
          mobileSection === "rules" ? "flex flex-1" : "hidden"
        } lg:flex lg:flex-none lg:w-72 shrink-0 border border-[var(--tv-border)] rounded bg-[var(--tv-panel)] flex-col overflow-hidden`}
      >
        <div className="px-2.5 py-1.5 border-b border-[var(--tv-border)] flex items-center justify-between">
          <span className="font-semibold text-[11px] flex items-center gap-1">
            <Bell className="w-3.5 h-3.5 text-[var(--tv-accent)]" />
            监控规则 ({alerts.length})
          </span>
        </div>
        <div className="flex-1 overflow-y-auto p-1.5 space-y-1.5">
          {alerts.length === 0 ? (
            <div className="p-3 text-center text-[11px] text-[var(--tv-text-muted)]">暂无告警规则，请在中间表单添加</div>
          ) : (
            alerts.map((al) => {
              const condLabel = CONDITION_OPTIONS.find((o) => o.kind === al.condition.kind)?.label ?? al.condition.kind;
              return (
                <div
                  key={al.id}
                  className="p-2 rounded border border-[var(--tv-border)]/70 bg-[var(--tv-bg)] space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-[var(--tv-text)]">
                        {al.symbol} · {al.interval}
                      </span>
                      <span
                        className={`px-1 rounded text-[10px] ${
                          al.status === "active"
                            ? "bg-[#26a69a]/20 text-[#26a69a]"
                            : al.status === "triggered"
                            ? "bg-[#f59e0b]/20 text-[#f59e0b]"
                            : "bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)]"
                        }`}
                      >
                        {al.status === "active" ? "监控中" : al.status === "triggered" ? "已触发" : "已暂停"}
                      </span>
                    </div>

                    <div className="flex items-center gap-0.5">
                      <button
                        onClick={() =>
                          void evaluateAlertNow(al.id).then((r) =>
                            setFeedback(r.triggered ? `立即触发：${r.detail}` : `评估结果：${r.detail}`)
                          )
                        }
                        className="p-1 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-accent)] cursor-pointer"
                        title="立即评估一次"
                      >
                        <Zap className="w-3 h-3" />
                      </button>
                      <button
                        onClick={() =>
                          void updateAlert(al.id, { status: al.status === "active" ? "paused" : "active" })
                        }
                        className="p-1 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] cursor-pointer"
                        title={al.status === "active" ? "暂停" : "恢复监控"}
                      >
                        {al.status === "active" ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                      </button>
                      <button
                        onClick={() => void deleteAlert(al.id)}
                        className="p-1 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] hover:text-[#ef5350] cursor-pointer"
                        title="删除规则"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  <div className="text-[11px] text-[var(--tv-text-muted)]">
                    {condLabel}
                    {!al.condition.kind.startsWith("drawing_") &&
                    !al.condition.kind.startsWith("ma_") &&
                    !al.condition.kind.startsWith("macd_")
                      ? ` (${al.condition.value})`
                      : ""}
                    {al.condition.note ? ` · ${al.condition.note}` : ""}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* 中间新建告警配置表单 */}
      <div
        className={`${
          mobileSection === "create" ? "flex" : "hidden"
        } lg:flex flex-1 min-w-0 min-h-0 border border-[var(--tv-border)] rounded bg-[var(--tv-panel)] p-2.5 flex-col justify-between overflow-y-auto gap-2`}
      >
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[11px]">新建 24/7 告警规则</span>
            {feedback && <span className="text-[11px] text-[var(--tv-accent)]">{feedback}</span>}
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 text-[11px]">
            <label className="space-y-0.5">
              <span className="text-[var(--tv-text-muted)]">标的</span>
              <input
                value={symbol}
                onChange={(e) => setSymbol(e.target.value.toUpperCase())}
                className="w-full px-2 py-1 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] outline-none"
              />
            </label>
            <label className="space-y-0.5">
              <span className="text-[var(--tv-text-muted)]">K线周期</span>
              <select
                value={interval}
                onChange={(e) => setIntervalVal(e.target.value as Interval)}
                className="w-full px-2 py-1 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] outline-none"
              >
                {["1m", "5m", "15m", "30m", "1h", "4h", "1d"].map((iv) => (
                  <option key={iv} value={iv}>
                    {iv}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-0.5 col-span-2">
              <span className="text-[var(--tv-text-muted)]">触发条件类型</span>
              <select
                value={kind}
                onChange={(e) => setKind(e.target.value as AlertConditionKind)}
                className="w-full px-2 py-1 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] outline-none"
              >
                {CONDITION_OPTIONS.map((op) => (
                  <option key={op.kind} value={op.kind}>
                    {op.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* 动态条件参数区 */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 text-[11px]">
            {kind.startsWith("drawing_") ? (
              <label className="space-y-0.5 col-span-2">
                <span className="text-[var(--tv-text-muted)]">关联当前图表画线对象</span>
                <select
                  value={drawingId}
                  onChange={(e) => setDrawingId(e.target.value)}
                  className="w-full px-2 py-1 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] outline-none"
                >
                  <option value="">-- 请选择水平线 / 趋势线 --</option>
                  {lineDrawings.map((d) => (
                    <option key={d.id} value={d.id}>
                      {DRAWING_TOOL_LABELS[d.tool_type]} ({d.points[0]?.price?.toFixed(2) ?? "--"})
                    </option>
                  ))}
                </select>
              </label>
            ) : kind.startsWith("ma_") || kind.startsWith("macd_") ? (
              <>
                <label className="space-y-0.5">
                  <span className="text-[var(--tv-text-muted)]">快线周期</span>
                  <input
                    type="number"
                    value={fast}
                    onChange={(e) => setFast(e.target.value)}
                    className="w-full px-2 py-1 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] font-mono outline-none"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[var(--tv-text-muted)]">慢线周期</span>
                  <input
                    type="number"
                    value={slow}
                    onChange={(e) => setSlow(e.target.value)}
                    className="w-full px-2 py-1 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] font-mono outline-none"
                  />
                </label>
              </>
            ) : (
              <label className="space-y-0.5">
                <span className="text-[var(--tv-text-muted)]">
                  {kind.startsWith("rsi_") ? "RSI 阈值" : kind.startsWith("pct_") ? "涨跌幅 %" : "目标价格"}
                </span>
                <input
                  type="number"
                  step="any"
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  className="w-full px-2 py-1 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] font-mono outline-none"
                />
              </label>
            )}

            {kind.startsWith("rsi_") && (
              <label className="space-y-0.5">
                <span className="text-[var(--tv-text-muted)]">RSI 周期</span>
                <input
                  type="number"
                  value={period}
                  onChange={(e) => setPeriod(e.target.value)}
                  className="w-full px-2 py-1 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] font-mono outline-none"
                />
              </label>
            )}

            <label className="space-y-0.5">
              <span className="text-[var(--tv-text-muted)]">冷却间隔(秒)</span>
              <input
                type="number"
                value={cooldownSec}
                onChange={(e) => setCooldownSec(e.target.value)}
                className="w-full px-2 py-1 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] font-mono outline-none"
              />
            </label>

            <label className="space-y-0.5">
              <span className="text-[var(--tv-text-muted)]">备注</span>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="如：突破前高压力位"
                className="w-full px-2 py-1 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] outline-none"
              />
            </label>
          </div>

          {/* 通知频道与飞书 Webhook */}
          <div className="flex flex-wrap items-center gap-3 text-[11px] pt-1">
            <label className="flex items-center gap-1 cursor-pointer">
              <input type="checkbox" checked={popup} onChange={(e) => setPopup(e.target.checked)} className="accent-[var(--tv-accent)]" />
              页面弹窗 Toast
            </label>
            <label className="flex items-center gap-1 cursor-pointer">
              <input type="checkbox" checked={sound} onChange={(e) => setSound(e.target.checked)} className="accent-[var(--tv-accent)]" />
              声音提醒
            </label>
            <label className="flex items-center gap-1 cursor-pointer">
              <input type="checkbox" checked={feishu} onChange={(e) => setFeishu(e.target.checked)} className="accent-[var(--tv-accent)]" />
              飞书机器人卡片
            </label>
            <label className="flex items-center gap-1 cursor-pointer">
              <input type="checkbox" checked={once} onChange={(e) => setOnce(e.target.checked)} className="accent-[var(--tv-accent)]" />
              仅触发一次
            </label>
          </div>

          {feishu && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-2 text-[11px]">
              <input
                value={feishuUrl}
                onChange={(e) => setFeishuUrl(e.target.value)}
                placeholder="飞书 Webhook URL（留空则使用服务端 FEISHU_WEBHOOK_URL）"
                className="px-2 py-1 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] outline-none"
              />
              <input
                type="password"
                value={feishuSecret}
                onChange={(e) => setFeishuSecret(e.target.value)}
                placeholder="签名密钥 Secret（留空则使用服务端 FEISHU_WEBHOOK_SECRET）"
                className="px-2 py-1 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] outline-none"
              />
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2">
          <button
            onClick={() => void handleTestFeishu()}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded border border-[var(--tv-border)] hover:bg-[var(--tv-panel-hover)] cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            <span>测试飞书卡片</span>
          </button>
          <button
            onClick={() => void handleCreate()}
            className="flex items-center gap-1 px-3 py-1.5 rounded bg-[var(--tv-accent)] text-white font-medium hover:opacity-90 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>创建告警规则</span>
          </button>
        </div>
      </div>

      {/* 右侧触发日志流水 */}
      <div
        className={`${
          mobileSection === "logs" ? "flex flex-1" : "hidden"
        } lg:flex lg:flex-none lg:w-64 shrink-0 border border-[var(--tv-border)] rounded bg-[var(--tv-panel)] flex-col overflow-hidden`}
      >
        <div className="px-2.5 py-1.5 border-b border-[var(--tv-border)] font-semibold text-[11px]">
          触发日志 ({alertLogs.length})
        </div>
        <div className="flex-1 overflow-y-auto p-1.5 space-y-1.5">
          {alertLogs.length === 0 ? (
            <div className="p-3 text-center text-[11px] text-[var(--tv-text-muted)]">尚无告警触发记录</div>
          ) : (
            alertLogs.map((lg) => (
              <div key={lg.id} className="p-1.5 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)]/60 space-y-0.5">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="font-semibold text-[var(--tv-accent)]">{lg.symbol}</span>
                  <span className="font-mono text-[var(--tv-text-muted)]">
                    {formatUnixTime(lg.triggered_at, timezone, true)}
                  </span>
                </div>
                <div className="text-[11px] text-[var(--tv-text)] leading-snug">{lg.message}</div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
