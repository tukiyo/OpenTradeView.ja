import { Bell, ChevronDown, ChevronUp, Code2, Database, FlaskConical, Maximize2, Minimize2, TrendingUp } from "lucide-react";
import { useEffect, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { api } from "../services/api";
import { useActivePane, useAppStore } from "../store/useAppStore";
import { AlertCenterPanel } from "./AlertCenterPanel";
import { BacktestLabPanel } from "./BacktestLabPanel";
import { PaperTradingPanel } from "./PaperTradingPanel";
import { PineEditorPanel } from "./PineEditorPanel";

const TABS = [
  { id: "pine" as const, icon: Code2, label: "Pine スクリプトエディタ" },
  { id: "backtest" as const, icon: FlaskConical, label: "バックテストラボ" },
  { id: "alerts" as const, icon: Bell, label: "24/7 アラート・Webhook通知" },
  { id: "paper" as const, icon: TrendingUp, label: "ペーパートレード" },
];

export function BottomStatusBar() {
  const pane = useActivePane();
  const { timezone, bottomDrawerOpen, bottomTab, setBottomDrawer, streamStatus } = useAppStore(
    useShallow((s) => ({
      timezone: s.timezone, bottomDrawerOpen: s.bottomDrawerOpen, bottomTab: s.bottomTab,
      setBottomDrawer: s.setBottomDrawer, streamStatus: s.streamStatus,
    }))
  );
  const [clock, setClock] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [cacheStats, setCacheStats] = useState<{ total_bars: number; symbols_cached: number } | null>(null);

  useEffect(() => {
    const upd = () => setClock(new Intl.DateTimeFormat("ja-JP", { timeZone: timezone === "local" ? undefined : timezone, hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(new Date()));
    upd();
    const t = window.setInterval(upd, 1000);
    return () => window.clearInterval(t);
  }, [timezone]);

  useEffect(() => {
    const load = () => { api.getCacheStatus().then(setCacheStats).catch(() => undefined); };
    load();
    const t = window.setInterval(load, 30000);
    return () => window.clearInterval(t);
  }, []);

  const isLive = streamStatus.connected && streamStatus.mode === "live";
  const isPoll = streamStatus.connected && streamStatus.mode === "polling";

  return (
    <div className="hidden lg:block shrink-0 border-t border-[var(--tv-border)] bg-[var(--tv-panel)]">
      {bottomDrawerOpen && (
        <div className={`${expanded ? "h-[440px]" : "h-72"} border-b border-[var(--tv-border)] p-2.5 bg-[var(--tv-bg)] flex flex-col gap-2 transition-all`}>
          <div className="flex items-center justify-between shrink-0">
            <span className="text-xs font-semibold text-[var(--tv-text)]">{TABS.find((t) => t.id === bottomTab)?.label}</span>
            <div className="flex items-center gap-2">
              <button onClick={() => setExpanded(!expanded)} className="text-xs text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] flex items-center gap-1 cursor-pointer" title={expanded ? "標準サイズに戻す" : "ワークスペースを拡大"}>{expanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}</button>
              <button onClick={() => setBottomDrawer(false)} className="text-xs text-[var(--tv-text-muted)] hover:text-[var(--tv-text)] flex items-center gap-1 cursor-pointer">折りたたむ <ChevronDown className="w-3.5 h-3.5" /></button>
            </div>
          </div>
          {bottomTab === "pine" && <PineEditorPanel />}
          {bottomTab === "backtest" && <BacktestLabPanel />}
          {bottomTab === "alerts" && <AlertCenterPanel />}
          {bottomTab === "paper" && <PaperTradingPanel />}
        </div>
      )}

      <footer className="h-7 px-3 flex items-center justify-between text-[11px] text-[var(--tv-text-muted)]">
        <div className="flex items-center gap-3">
          {TABS.map((t) => {
            const active = bottomDrawerOpen && bottomTab === t.id;
            return (
              <button key={t.id} onClick={() => setBottomDrawer(!active, t.id)} className={`flex items-center gap-1 hover:text-[var(--tv-text)] cursor-pointer transition ${active ? "text-[var(--tv-accent)] font-medium" : ""}`}>
                <t.icon className="w-3 h-3" /><span>{t.label}</span>
              </button>
            );
          })}
          <button onClick={() => setBottomDrawer(!bottomDrawerOpen)} className="p-0.5 hover:text-[var(--tv-text)] cursor-pointer" title="下部パネルを展開/折りたたむ">
            {bottomDrawerOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </button>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden md:flex items-center gap-2">
            {[["bg-[#6366f1]/45", "夜間 21-04"], ["bg-[#f59e0b]/40", "プレ 04-09:30"], ["bg-[#8b5cf6]/40", "アフター 16-20"]].map(([c, l]) => (
              <span key={l} className="inline-flex items-center gap-1"><span className={`w-2 h-2 rounded-xs ${c}`} /> {l}</span>
            ))}
          </div>
          <span className="inline-flex items-center gap-1.5" data-testid="stream-status-badge" title={isLive ? "Yahoo Finance WebSocket リアルタイム配信に接続中" : isPoll ? "Yahoo リアルタイム配信が利用できないため、ポーリングで代替取得中" : "リアルタイム配信へ接続中"}>
            <span className={`w-2 h-2 rounded-full ${isLive ? "bg-emerald-400" : isPoll ? "bg-amber-400" : "bg-orange-400 animate-pulse"}`} />
            <span>{isLive ? "Yahoo リアルタイム" : isPoll ? "ポーリング代替" : "再接続中"}</span>
          </span>
          <span className="inline-flex items-center gap-1" title="SQLite ローカルアーカイブ統計">
            <Database className="w-3 h-3 text-[var(--tv-accent)]" />
            {cacheStats ? `${cacheStats.symbols_cached}銘柄 / ${cacheStats.total_bars}本` : "キャッシュ準備完了"}{pane.cacheHit ? " (ローカル参照)" : " (同期済)"}
          </span>
          <span className="font-mono text-[var(--tv-text)]">{clock} ({timezone === "Asia/Tokyo" ? "JST" : timezone === "America/New_York" ? "ET" : timezone === "Asia/Shanghai" ? "UTC+8" : "ローカル"})</span>
        </div>
      </footer>
    </div>
  );
}
