import {
  Activity,
  ArrowUpDown,
  BarChart2,
  Bell,
  Bookmark,
  Calendar,
  Clock,
  LayoutGrid,
  Moon,
  RefreshCw,
  Rewind,
  Save,
  Search,
  Sun,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { useActivePane, useAppStore } from "../store/useAppStore";
import type { ChartStyle, Interval, SplitMode, TimezoneMode } from "../types/market";

const INTERVALS: Array<{ value: Interval; label: string }> = [
  { value: "1m", label: "1分" },
  { value: "5m", label: "5分" },
  { value: "15m", label: "15分" },
  { value: "30m", label: "30分" },
  { value: "1h", label: "1时" },
  { value: "4h", label: "4时" },
  { value: "1d", label: "日线" },
  { value: "1wk", label: "周线" },
  { value: "1mo", label: "月线" },
];

const CHART_STYLES: Array<{ value: ChartStyle; label: string }> = [
  { value: "candles", label: "K线" },
  { value: "hollow", label: "空心K线" },
  { value: "heikin_ashi", label: "平均K线" },
  { value: "line", label: "折线" },
  { value: "area", label: "面积图" },
];

const SPLIT_PRESETS: Array<{ mode: SplitMode; label: string }> = [
  { mode: "1", label: "单图" },
  { mode: "2h", label: "左右2图" },
  { mode: "2v", label: "上下2图" },
  { mode: "3", label: "左1右2" },
  { mode: "4", label: "4宫格" },
  { mode: "6", label: "6分屏" },
  { mode: "8", label: "8分屏" },
];

export function TopToolbar() {
  const pane = useActivePane();
  const {
    splitMode,
    syncOptions,
    layoutId,
    layoutName,
    savedLayouts,
    layoutToast,
    showSessionHighlight,
    timezone,
    theme,
    colorScheme,
    showEventMarkers,
    replay,
    alerts,
    setInterval,
    setSessionMode,
    toggleSessionHighlight,
    toggleEventMarkers,
    startReplaySelection,
    exitReplay,
    openAlertCreator,
    setChartStyle,
    setTimezone,
    toggleTheme,
    toggleColorScheme,
    setSearchModalOpen,
    setIndicatorModalOpen,
    loadPaneData,
    setSplitMode,
    setSyncOption,
    saveCurrentLayout,
    applyLayoutById,
    deleteLayoutById,
  } = useAppStore();

  const [splitMenuOpen, setSplitMenuOpen] = useState(false);
  const [layoutMenuOpen, setLayoutMenuOpen] = useState(false);
  const [newLayoutName, setNewLayoutName] = useState("");

  const { symbol, interval, sessionMode, chartStyle, barsLoading, marketType } = pane;

  return (
    <header className="relative h-11 shrink-0 flex items-center justify-between px-2 border-b border-[var(--tv-border)] bg-[var(--tv-panel)] text-xs gap-2 z-40">
      <div className="flex items-center gap-1.5 min-w-0 overflow-x-auto">
        <div className="flex items-center gap-1.5 px-2 py-1 rounded font-semibold tracking-wide text-[var(--tv-text)] shrink-0">
          <span className="w-2 h-2 rounded-full bg-[var(--tv-accent)]" />
          <span>OpenView</span>
        </div>

        <div className="h-5 w-px bg-[var(--tv-border)] mx-0.5" />

        <button
          onClick={() => setSearchModalOpen(true)}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded hover:bg-[var(--tv-panel-hover)] font-semibold text-sm text-[var(--tv-text)] transition cursor-pointer shrink-0"
          title="搜索标的 (Cmd+K 或 /)"
        >
          <Search className="w-3.5 h-3.5 text-[var(--tv-text-muted)]" />
          <span>{symbol}</span>
          <span className="text-[10px] px-1 rounded bg-[var(--tv-bg)] text-[var(--tv-text-muted)] border border-[var(--tv-border)]">
            Cmd+K
          </span>
        </button>

        <div className="h-5 w-px bg-[var(--tv-border)] mx-0.5" />

        <div className="flex items-center gap-0.5 shrink-0">
          {INTERVALS.map((item) => (
            <button
              key={item.value}
              onClick={() => setInterval(item.value)}
              className={`px-2 py-1 rounded transition cursor-pointer ${
                interval === item.value
                  ? "bg-[var(--tv-accent)] text-white font-medium"
                  : "text-[var(--tv-text-muted)] hover:bg-[var(--tv-panel-hover)] hover:text-[var(--tv-text)]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="h-5 w-px bg-[var(--tv-border)] mx-0.5" />

        <div className="flex items-center gap-1 shrink-0">
          <BarChart2 className="w-3.5 h-3.5 text-[var(--tv-text-muted)]" />
          <select
            value={chartStyle}
            onChange={(e) => setChartStyle(e.target.value as ChartStyle)}
            className="bg-transparent text-[var(--tv-text)] hover:bg-[var(--tv-panel-hover)] rounded px-1.5 py-1 outline-none cursor-pointer"
          >
            {CHART_STYLES.map((st) => (
              <option key={st.value} value={st.value} className="bg-[var(--tv-panel)] text-[var(--tv-text)]">
                {st.label}
              </option>
            ))}
          </select>
        </div>

        <div className="h-5 w-px bg-[var(--tv-border)] mx-0.5" />

        <button
          onClick={() => setIndicatorModalOpen(true)}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text)] cursor-pointer shrink-0"
        >
          <Activity className="w-3.5 h-3.5 text-[var(--tv-accent)]" />
          <span>技术指标</span>
        </button>

        <button
          onClick={() => {
            if (replay.active || replay.selectingCutPoint) {
              exitReplay();
            } else {
              startReplaySelection();
            }
          }}
          className={`flex items-center gap-1 px-2.5 py-1 rounded cursor-pointer shrink-0 transition ${
            replay.active || replay.selectingCutPoint
              ? "bg-[var(--tv-accent)] text-white font-medium"
              : "hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text)]"
          }`}
          title="Bar Replay K 线回放模拟交易"
        >
          <Rewind className="w-3.5 h-3.5" />
          <span>回放</span>
        </button>

        <button
          onClick={toggleEventMarkers}
          className={`flex items-center gap-1 px-2 py-1 rounded border cursor-pointer shrink-0 transition ${
            showEventMarkers
              ? "border-[var(--tv-accent)] text-[var(--tv-accent)] bg-[#2962ff1a]"
              : "border-[var(--tv-border)] text-[var(--tv-text-muted)]"
          }`}
          title="在图表底部显示财报(E)/分红(D)/拆股(S)事件徽章"
        >
          <Calendar className="w-3.5 h-3.5" />
          <span>事件</span>
        </button>

        <button
          onClick={() => openAlertCreator()}
          className="flex items-center gap-1 px-2 py-1 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text)] cursor-pointer shrink-0"
          title="创建或管理 24/7 行情告警"
        >
          <Bell className="w-3.5 h-3.5 text-[#f59e0b]" />
          <span>告警</span>
          {alerts.filter((a) => a.status === "active").length > 0 && (
            <span className="px-1 rounded-full bg-[#f59e0b]/25 text-[#f59e0b] text-[10px] font-mono">
              {alerts.filter((a) => a.status === "active").length}
            </span>
          )}
        </button>
      </div>

      {/* 右侧分屏布局、时段、时区与主题 */}
      <div className="flex items-center gap-1.5 shrink-0">
        {layoutToast && (
          <span className="px-2 py-0.5 rounded bg-[#26a69a]/20 text-[#26a69a] text-[11px]">{layoutToast}</span>
        )}

        {/* 多图分屏与同步面板 */}
        <div className="relative">
          <button
            onClick={() => {
              setSplitMenuOpen(!splitMenuOpen);
              setLayoutMenuOpen(false);
            }}
            className={`flex items-center gap-1 px-2 py-1 rounded border cursor-pointer transition ${
              splitMode !== "1"
                ? "border-[var(--tv-accent)] text-[var(--tv-accent)] bg-[#2962ff1a]"
                : "border-[var(--tv-border)] text-[var(--tv-text)] hover:bg-[var(--tv-panel-hover)]"
            }`}
            title="选择多图分屏与同步选项"
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>{SPLIT_PRESETS.find((p) => p.mode === splitMode)?.label}</span>
          </button>

          {splitMenuOpen && (
            <div className="absolute right-0 top-9 w-64 rounded-lg border border-[var(--tv-border)] bg-[var(--tv-panel)] shadow-2xl p-3 space-y-3 z-50">
              <div>
                <div className="text-[11px] font-semibold text-[var(--tv-text-muted)] mb-1.5">选择视图分屏（1–8图）</div>
                <div className="grid grid-cols-4 gap-1.5">
                  {SPLIT_PRESETS.map((p) => (
                    <button
                      key={p.mode}
                      onClick={() => setSplitMode(p.mode)}
                      className={`py-1.5 rounded text-[11px] border cursor-pointer transition ${
                        splitMode === p.mode
                          ? "bg-[var(--tv-accent)] text-white border-[var(--tv-accent)]"
                          : "border-[var(--tv-border)] text-[var(--tv-text)] hover:bg-[var(--tv-panel-hover)]"
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="border-t border-[var(--tv-border)] pt-2.5 space-y-1.5">
                <div className="text-[11px] font-semibold text-[var(--tv-text-muted)]">在所有图表中同步：</div>
                {(
                  [
                    ["symbol", "交易代码 (Symbol)"],
                    ["interval", "K线周期 (Interval)"],
                    ["crosshair", "十字光标 (Crosshair)"],
                    ["timeRange", "时间可视范围 (Time)"],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="flex items-center justify-between text-xs cursor-pointer py-0.5">
                    <span>{label}</span>
                    <input
                      type="checkbox"
                      checked={syncOptions[key]}
                      onChange={(e) => setSyncOption(key, e.target.checked)}
                      className="accent-[var(--tv-accent)] cursor-pointer"
                    />
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* 布局保存与管理 */}
        <div className="relative">
          <div className="flex items-center rounded border border-[var(--tv-border)] overflow-hidden">
            <button
              onClick={() => void saveCurrentLayout()}
              className="flex items-center gap-1 px-2 py-1 hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text)] cursor-pointer"
              title="立即保存当前分屏与指标布局到 SQLite"
            >
              <Save className="w-3.5 h-3.5 text-[var(--tv-accent)]" />
              <span className="max-w-20 truncate">{layoutName}</span>
            </button>
            <button
              onClick={() => {
                setLayoutMenuOpen(!layoutMenuOpen);
                setSplitMenuOpen(false);
              }}
              className="px-1.5 py-1 border-l border-[var(--tv-border)] hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] cursor-pointer"
              title="切换或另存布局"
            >
              <Bookmark className="w-3 h-3" />
            </button>
          </div>

          {layoutMenuOpen && (
            <div className="absolute right-0 top-9 w-64 rounded-lg border border-[var(--tv-border)] bg-[var(--tv-panel)] shadow-2xl p-3 space-y-2.5 z-50">
              <div className="text-[11px] font-semibold text-[var(--tv-text-muted)]">另存为新布局</div>
              <div className="flex gap-1.5">
                <input
                  value={newLayoutName}
                  onChange={(e) => setNewLayoutName(e.target.value)}
                  placeholder="如：美股日内四屏"
                  className="flex-1 px-2 py-1 rounded bg-[var(--tv-bg)] border border-[var(--tv-border)] text-xs outline-none focus:border-[var(--tv-accent)]"
                />
                <button
                  onClick={() => {
                    const clean = newLayoutName.trim();
                    if (!clean) return;
                    const slug = `layout-${Date.now()}`;
                    setNewLayoutName("");
                    void saveCurrentLayout(slug, clean);
                  }}
                  className="px-2.5 py-1 rounded bg-[var(--tv-accent)] text-white text-xs cursor-pointer"
                >
                  保存
                </button>
              </div>

              <div className="border-t border-[var(--tv-border)] pt-2 space-y-1 max-h-48 overflow-y-auto">
                <div className="text-[11px] font-semibold text-[var(--tv-text-muted)] mb-1">已保存工作区</div>
                {savedLayouts.length === 0 && (
                  <div className="text-[11px] text-[var(--tv-text-muted)] py-2">尚未保存任何布局</div>
                )}
                {savedLayouts.map((ly) => (
                  <div
                    key={ly.id}
                    className={`flex items-center justify-between px-2 py-1 rounded cursor-pointer ${
                      ly.id === layoutId ? "bg-[#2962ff24] text-[var(--tv-accent)]" : "hover:bg-[var(--tv-panel-hover)]"
                    }`}
                  >
                    <button
                      onClick={() => {
                        setLayoutMenuOpen(false);
                        void applyLayoutById(ly.id);
                      }}
                      className="flex-1 text-left truncate cursor-pointer"
                    >
                      {ly.name} ({ly.config.splitMode})
                    </button>
                    {ly.id !== "default" && (
                      <button
                        onClick={() => void deleteLayoutById(ly.id)}
                        className="p-0.5 text-[var(--tv-text-muted)] hover:text-[#ef5350] cursor-pointer"
                        title="删除布局"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {marketType === "us_equity" && (
          <>
            <div className="flex items-center bg-[var(--tv-bg)] rounded p-0.5 border border-[var(--tv-border)]">
              <button
                onClick={() => setSessionMode("eth")}
                className={`px-2 py-0.5 rounded cursor-pointer transition ${
                  sessionMode === "eth"
                    ? "bg-[var(--tv-accent)] text-white"
                    : "text-[var(--tv-text-muted)] hover:text-[var(--tv-text)]"
                }`}
              >
                ETH 23×5
              </button>
              <button
                onClick={() => setSessionMode("rth")}
                className={`px-2 py-0.5 rounded cursor-pointer transition ${
                  sessionMode === "rth"
                    ? "bg-[var(--tv-accent)] text-white"
                    : "text-[var(--tv-text-muted)] hover:text-[var(--tv-text)]"
                }`}
              >
                RTH 常规
              </button>
            </div>

            <button
              onClick={toggleSessionHighlight}
              className={`px-2 py-1 rounded border cursor-pointer transition ${
                showSessionHighlight
                  ? "border-[var(--tv-accent)] text-[var(--tv-accent)] bg-[#2962ff1a]"
                  : "border-[var(--tv-border)] text-[var(--tv-text-muted)]"
              }`}
            >
              时段着色
            </button>
          </>
        )}

        <div className="flex items-center gap-1 px-1.5 py-1 rounded hover:bg-[var(--tv-panel-hover)]">
          <Clock className="w-3.5 h-3.5 text-[var(--tv-text-muted)]" />
          <select
            value={timezone}
            onChange={(e) => setTimezone(e.target.value as TimezoneMode)}
            className="bg-transparent text-[var(--tv-text)] outline-none cursor-pointer"
          >
            <option value="America/New_York" className="bg-[var(--tv-panel)]">
              美东 ET
            </option>
            <option value="Asia/Shanghai" className="bg-[var(--tv-panel)]">
              北京 UTC+8
            </option>
            <option value="local" className="bg-[var(--tv-panel)]">
              本地时间
            </option>
          </select>
        </div>

        <button
          onClick={toggleColorScheme}
          className="flex items-center gap-1 px-2 py-1 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] cursor-pointer"
          title="切换绿涨红跌 / 红涨绿跌"
        >
          <ArrowUpDown className="w-3.5 h-3.5" />
          <span>{colorScheme === "intl" ? "绿涨红跌" : "红涨绿跌"}</span>
        </button>

        <button
          onClick={() => void loadPaneData(pane.id, true)}
          className="p-1.5 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] cursor-pointer"
          title="刷新当前分屏最新数据"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${barsLoading ? "animate-spin text-[var(--tv-accent)]" : ""}`} />
        </button>

        <button
          onClick={toggleTheme}
          className="p-1.5 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] cursor-pointer"
          title="切换深色 / 浅色主题"
        >
          {theme === "dark" ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
        </button>
      </div>
    </header>
  );
}
