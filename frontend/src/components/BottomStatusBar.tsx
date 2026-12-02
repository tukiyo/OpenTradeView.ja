import { Bell, Code2, Database, FlaskConical, ChevronDown, ChevronUp } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../services/api";
import { useActivePane, useAppStore } from "../store/useAppStore";

export function BottomStatusBar() {
  const pane = useActivePane();
  const { timezone, bottomDrawerOpen, bottomTab, setBottomDrawer } = useAppStore();
  const cacheHit = pane.cacheHit;
  const [clock, setClock] = useState("");
  const [cacheStats, setCacheStats] = useState<{ total_bars: number; symbols_cached: number } | null>(null);

  useEffect(() => {
    const updateClock = () => {
      const tz = timezone === "local" ? undefined : timezone;
      setClock(
        new Intl.DateTimeFormat("zh-CN", {
          timeZone: tz,
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: false,
        }).format(new Date())
      );
    };
    updateClock();
    const timer = window.setInterval(updateClock, 1000);
    return () => window.clearInterval(timer);
  }, [timezone]);

  useEffect(() => {
    const loadStats = () => {
      api.getCacheStatus().then((s) => setCacheStats(s)).catch(() => undefined);
    };
    loadStats();
    const timer = window.setInterval(loadStats, 30000);
    return () => window.clearInterval(timer);
  }, []);

  const tabs = [
    { id: "pine" as const, icon: Code2, label: "Pine 脚本编辑器 (M4)" },
    { id: "backtest" as const, icon: FlaskConical, label: "策略回测实验室 (M4)" },
    { id: "alerts" as const, icon: Bell, label: "24/7 告警与飞书推送 (M5)" },
  ];

  return (
    <div className="shrink-0 border-t border-[var(--tv-border)] bg-[var(--tv-panel)]">
      {bottomDrawerOpen && (
        <div className="h-44 border-b border-[var(--tv-border)] p-4 bg-[var(--tv-bg)] flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-[var(--tv-text)]">
              {tabs.find((t) => t.id === bottomTab)?.label}
            </span>
            <button
              onClick={() => setBottomDrawer(false)}
              className="text-xs text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] flex items-center gap-1 cursor-pointer"
            >
              收起 <ChevronDown className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="text-xs text-[var(--tv-text-muted)] leading-relaxed">
            {bottomTab === "pine" &&
              "将在 M4 里程碑集成 LuxAlgo/PineTS 运行时：支持在浏览器沙箱直接编写与执行 Pine Script v5/v6 自定义指标与快速策略，并实时叠加至当前图表。"}
            {bottomTab === "backtest" &&
              "将在 M4 里程碑接入 Python 量化回测引擎（quantjourney-bt / Backtesting.py）：支持参数扫描、手续费滑点建模、净值曲线与买卖点信号回显。"}
            {bottomTab === "alerts" &&
              "将在 M5 里程碑启用 VM 102 24/7 后台告警服务：支持价格穿越、画线突破与指标条件触发，并推送页面弹窗、声音与飞书机器人卡片。"}
          </div>
          <div className="text-[11px] text-[var(--tv-accent)]">当前处于 M1 核心看盘与本地数据引擎阶段</div>
        </div>
      )}

      <footer className="h-7 px-3 flex items-center justify-between text-[11px] text-[var(--tv-text-muted)]">
        {/* 左侧功能页签入口 */}
        <div className="flex items-center gap-3">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = bottomDrawerOpen && bottomTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setBottomDrawer(!active, tab.id)}
                className={`flex items-center gap-1 hover:text-[var(--tv-text)] cursor-pointer transition ${
                  active ? "text-[var(--tv-accent)] font-medium" : ""
                }`}
              >
                <Icon className="w-3 h-3" />
                <span>{tab.label}</span>
              </button>
            );
          })}
          <button
            onClick={() => setBottomDrawer(!bottomDrawerOpen)}
            className="p-0.5 hover:text-[var(--tv-text)] cursor-pointer"
            title="展开/收起底部面板"
          >
            {bottomDrawerOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </button>
        </div>

        {/* 右侧 23/5 时段图例、缓存状态与时钟 */}
        <div className="flex items-center gap-3">
          <div className="hidden md:flex items-center gap-2">
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-xs bg-[#6366f1]/45" /> 夜盘 21-04
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-xs bg-[#f59e0b]/40" /> 盘前 04-09:30
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-xs bg-[#8b5cf6]/40" /> 盘后 16-20
            </span>
          </div>

          <span className="inline-flex items-center gap-1" title="SQLite 本地归档统计">
            <Database className="w-3 h-3 text-[var(--tv-accent)]" />
            {cacheStats ? `${cacheStats.symbols_cached}标的 / ${cacheStats.total_bars}根` : "缓存就绪"}
            {cacheHit ? " (本地命中)" : " (已同步)"}
          </span>

          <span className="font-mono text-[var(--tv-text)]">
            {clock} ({timezone === "America/New_York" ? "ET" : timezone === "Asia/Shanghai" ? "UTC+8" : "本地"})
          </span>
        </div>
      </footer>
    </div>
  );
}
