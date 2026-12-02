import {
  Activity,
  BarChart2,
  Clock,
  RefreshCw,
  Search,
  Sun,
  Moon,
  ArrowUpDown,
} from "lucide-react";
import { useAppStore } from "../store/useAppStore";
import type { ChartStyle, Interval, TimezoneMode } from "../types/market";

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

export function TopToolbar() {
  const {
    symbol,
    interval,
    sessionMode,
    showSessionHighlight,
    chartStyle,
    timezone,
    theme,
    colorScheme,
    barsLoading,
    marketType,
    setInterval,
    setSessionMode,
    toggleSessionHighlight,
    setChartStyle,
    setTimezone,
    toggleTheme,
    toggleColorScheme,
    setSearchModalOpen,
    setIndicatorModalOpen,
    loadChartData,
  } = useAppStore();

  return (
    <header className="h-11 shrink-0 flex items-center justify-between px-2 border-b border-[var(--tv-border)] bg-[var(--tv-panel)] text-xs gap-2 overflow-x-auto">
      <div className="flex items-center gap-1.5 min-w-0">
        {/* 品牌 Logo */}
        <div className="flex items-center gap-1.5 px-2 py-1 rounded font-semibold tracking-wide text-[var(--tv-text)] shrink-0">
          <span className="w-2 h-2 rounded-full bg-[var(--tv-accent)]" />
          <span>OpenView</span>
        </div>

        <div className="h-5 w-px bg-[var(--tv-border)] mx-0.5" />

        {/* 标的搜索入口 */}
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

        {/* 周期快捷切换 */}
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

        {/* 图表类型 */}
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

        {/* 技术指标 */}
        <button
          onClick={() => setIndicatorModalOpen(true)}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text)] cursor-pointer shrink-0"
        >
          <Activity className="w-3.5 h-3.5 text-[var(--tv-accent)]" />
          <span>技术指标</span>
        </button>
      </div>

      {/* 右侧交易时段、时区、主题控制 */}
      <div className="flex items-center gap-1.5 shrink-0">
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
                title="显示夜盘 + 盘前 + 盘中 + 盘后（23/5 全时段）"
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
                title="仅显示美股常规交易时段 09:30–16:00 ET"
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
              title="切换夜盘/盘前/盘后背景色带"
            >
              时段着色
            </button>
          </>
        )}

        {/* 时区切换 */}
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

        {/* 红绿配色切换 */}
        <button
          onClick={toggleColorScheme}
          className="flex items-center gap-1 px-2 py-1 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] cursor-pointer"
          title="切换国际(绿涨红跌) / 东亚(红涨绿跌)"
        >
          <ArrowUpDown className="w-3.5 h-3.5" />
          <span>{colorScheme === "intl" ? "绿涨红跌" : "红涨绿跌"}</span>
        </button>

        {/* 刷新按钮 */}
        <button
          onClick={() => void loadChartData(true)}
          className="p-1.5 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] cursor-pointer"
          title="强制从 Yahoo 刷新最新数据"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${barsLoading ? "animate-spin text-[var(--tv-accent)]" : ""}`} />
        </button>

        {/* 主题切换 */}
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
