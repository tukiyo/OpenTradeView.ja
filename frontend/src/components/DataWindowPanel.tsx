import { useMemo } from "react";
import { useActivePane, useAppStore } from "../store/useAppStore";
import {
  calcATR,
  calcBollinger,
  calcEMA,
  calcKDJ,
  calcMACD,
  calcRSI,
  calcSMA,
  calcVWAP,
  toHeikinAshi,
} from "../utils/indicators";
import { formatPrice, formatUnixTime, formatVolume } from "../utils/time";

const SESSION_LABELS: Record<string, string> = {
  overnight: "夜盘",
  pre: "盘前",
  regular: "常规盘",
  post: "盘后",
  maintenance: "系统维护",
  closed: "休市",
  "24x7": "24x7",
  futures: "期货连续",
};

function findAtTs(points: Array<{ time: number; value: number }>, ts: number): number | null {
  for (let i = points.length - 1; i >= 0; i--) {
    if (points[i].time === ts) return points[i].value;
    if (points[i].time < ts) break;
  }
  return null;
}

export function DataWindowPanel() {
  const pane = useActivePane();
  const { activeHoverTs, timezone, colorScheme, mountedScripts } = useAppStore();

  const sourceBars = useMemo(
    () => (pane.chartStyle === "heikin_ashi" ? toHeikinAshi(pane.bars) : pane.bars),
    [pane.bars, pane.chartStyle]
  );

  const targetBar = useMemo(() => {
    if (sourceBars.length === 0) return null;
    if (activeHoverTs !== null) {
      const hit = sourceBars.find((b) => b.ts === activeHoverTs);
      if (hit) return hit;
    }
    return sourceBars[sourceBars.length - 1];
  }, [sourceBars, activeHoverTs]);

  const indicatorRows = useMemo(() => {
    if (!targetBar || sourceBars.length === 0) return [];
    const ts = targetBar.ts;
    const rows: Array<{ label: string; value: string; color?: string }> = [];

    for (const ind of pane.indicators) {
      if (!ind.visible) continue;
      if (ind.kind === "MA") {
        const periods = [ind.params.p1 || 5, ind.params.p2 || 10, ind.params.p3 || 20, ind.params.p4 || 60];
        const colors = ["#f59e0b", "#38bdf8", "#a855f7", "#ef5350"];
        periods.forEach((p, idx) => {
          const val = findAtTs(calcSMA(sourceBars, p), ts);
          rows.push({
            label: `MA(${p})`,
            value: formatPrice(val),
            color: colors[idx % colors.length],
          });
        });
      } else if (ind.kind === "EMA") {
        const periods = [ind.params.p1 || 12, ind.params.p2 || 26, ind.params.p3 || 200];
        const colors = ["#22c55e", "#f97316", "#06b6d4"];
        periods.forEach((p, idx) => {
          const val = findAtTs(calcEMA(sourceBars, p), ts);
          rows.push({
            label: `EMA(${p})`,
            value: formatPrice(val),
            color: colors[idx % colors.length],
          });
        });
      } else if (ind.kind === "BOLL") {
        const b = calcBollinger(sourceBars, ind.params.period || 20, ind.params.mult || 2);
        rows.push({ label: "BOLL 上轨", value: formatPrice(findAtTs(b.upper, ts)), color: "#ec4899" });
        rows.push({ label: "BOLL 中轨", value: formatPrice(findAtTs(b.middle, ts)), color: "#f59e0b" });
        rows.push({ label: "BOLL 下轨", value: formatPrice(findAtTs(b.lower, ts)), color: "#38bdf8" });
      } else if (ind.kind === "VWAP") {
        rows.push({
          label: "VWAP",
          value: formatPrice(findAtTs(calcVWAP(sourceBars), ts)),
          color: "#eab308",
        });
      } else if (ind.kind === "MACD") {
        const m = calcMACD(sourceBars, ind.params.fast || 12, ind.params.slow || 26, ind.params.signal || 9);
        const dif = findAtTs(m.dif, ts);
        const dea = findAtTs(m.dea, ts);
        const hist = findAtTs(m.hist, ts);
        rows.push({ label: "MACD DIF", value: dif === null ? "--" : dif.toFixed(3), color: "#38bdf8" });
        rows.push({ label: "MACD DEA", value: dea === null ? "--" : dea.toFixed(3), color: "#f59e0b" });
        rows.push({ label: "MACD HIST", value: hist === null ? "--" : hist.toFixed(3), color: "#26a69a" });
      } else if (ind.kind === "RSI") {
        const val = findAtTs(calcRSI(sourceBars, ind.params.period || 14), ts);
        rows.push({
          label: `RSI(${ind.params.period || 14})`,
          value: val === null ? "--" : val.toFixed(2),
          color: "#a855f7",
        });
      } else if (ind.kind === "KDJ") {
        const k = calcKDJ(sourceBars, ind.params.n || 9, ind.params.m1 || 3, ind.params.m2 || 3);
        const kv = findAtTs(k.k, ts);
        const dv = findAtTs(k.d, ts);
        const jv = findAtTs(k.j, ts);
        rows.push({ label: "KDJ K", value: kv === null ? "--" : kv.toFixed(2), color: "#38bdf8" });
        rows.push({ label: "KDJ D", value: dv === null ? "--" : dv.toFixed(2), color: "#f59e0b" });
        rows.push({ label: "KDJ J", value: jv === null ? "--" : jv.toFixed(2), color: "#ec4899" });
      } else if (ind.kind === "ATR") {
        const val = findAtTs(calcATR(sourceBars, ind.params.period || 14), ts);
        rows.push({
          label: `ATR(${ind.params.period || 14})`,
          value: val === null ? "--" : val.toFixed(3),
          color: "#06b6d4",
        });
      }
    }
    return rows;
  }, [pane.indicators, sourceBars, targetBar]);

  const scriptGroups = useMemo(() => {
    if (!targetBar) return [];
    const ts = targetBar.ts;
    return mountedScripts
      .filter((s) => s.visible && s.plots.length > 0)
      .map((script) => ({
        id: script.id,
        name: script.shortTitle || script.name,
        plots: script.plots.map((pl) => {
          const hit = pl.data.find((p) => p.time === ts);
          return {
            title: pl.title,
            color: pl.color,
            display: pl.display,
            value:
              hit && hit.value !== null && Number.isFinite(hit.value) ? formatPrice(hit.value) : "--",
          };
        }),
      }));
  }, [mountedScripts, targetBar]);

  if (!targetBar) {
    return (
      <div className="flex-1 flex items-center justify-center p-4 text-xs text-[var(--tv-text-muted)]">
        暂无 K 线数据，请等待主图加载完成
      </div>
    );
  }

  const diff = targetBar.close - targetBar.open;
  const pct = targetBar.open > 0 ? (diff / targetBar.open) * 100 : 0;
  const isUp = diff >= 0;
  const upCls = colorScheme === "intl" ? "text-[#26a69a]" : "text-[#ef5350]";
  const downCls = colorScheme === "intl" ? "text-[#ef5350]" : "text-[#26a69a]";
  const valCls = isUp ? upCls : downCls;

  return (
    <div className="flex-1 overflow-y-auto p-2.5 space-y-3 text-xs" data-testid="data-window-panel">
      <div className="rounded border border-[var(--tv-border)] bg-[var(--tv-bg)]/60 p-2 space-y-1.5">
        <div className="flex items-center justify-between pb-1 border-b border-[var(--tv-border)]/70">
          <span className="font-semibold text-[var(--tv-text)]">
            {pane.symbol} · {pane.interval}
          </span>
          <span className="px-1.5 py-0.5 rounded bg-[var(--tv-panel)] border border-[var(--tv-border)] text-[10px] text-[var(--tv-text-muted)]">
            {SESSION_LABELS[targetBar.session] || targetBar.session}
          </span>
        </div>

        {[
          { k: "时间", v: formatUnixTime(targetBar.ts, timezone, true), cls: "text-[var(--tv-text)]" },
          { k: "开盘", v: formatPrice(targetBar.open), cls: valCls },
          { k: "最高", v: formatPrice(targetBar.high), cls: valCls },
          { k: "最低", v: formatPrice(targetBar.low), cls: valCls },
          { k: "收盘", v: formatPrice(targetBar.close), cls: valCls },
          {
            k: "涨跌",
            v: `${diff >= 0 ? "+" : ""}${diff.toFixed(2)} (${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%)`,
            cls: valCls,
          },
          { k: "成交量", v: formatVolume(targetBar.volume), cls: "text-[var(--tv-text)]" },
        ].map((row) => (
          <div key={row.k} className="flex items-center justify-between py-0.5">
            <span className="text-[var(--tv-text-muted)]">{row.k}</span>
            <span className={`font-mono ${row.cls}`}>{row.v}</span>
          </div>
        ))}
      </div>

      {/* 启用指标精确数值 */}
      <div>
        <div className="px-1 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--tv-text-muted)]">
          技术指标 ({indicatorRows.length})
        </div>
        {indicatorRows.length === 0 ? (
          <div className="px-2 py-2.5 text-[11px] text-[var(--tv-text-muted)] border border-dashed border-[var(--tv-border)] rounded">
            暂无可见内置指标数值
          </div>
        ) : (
          <div className="rounded border border-[var(--tv-border)] divide-y divide-[var(--tv-border)]/40 bg-[var(--tv-bg)]/40">
            {indicatorRows.map((row) => (
              <div key={row.label} className="px-2.5 py-1 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[var(--tv-text-muted)] truncate">
                  {row.color && (
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: row.color }} />
                  )}
                  <span className="truncate">{row.label}</span>
                </span>
                <span className="font-mono text-[var(--tv-text)] shrink-0">{row.value}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 已挂载 Pine 脚本精确数值（含 display=data_window） */}
      {scriptGroups.length > 0 && (
        <div className="space-y-2">
          <div className="px-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--tv-text-muted)]">
            Pine 脚本数据列 ({scriptGroups.length})
          </div>
          {scriptGroups.map((sg) => (
            <div key={sg.id} className="rounded border border-[var(--tv-border)] bg-[var(--tv-bg)]/40">
              <div className="px-2.5 py-1 border-b border-[var(--tv-border)]/70 font-semibold text-[11px] text-[var(--tv-text)] truncate">
                {sg.name}
              </div>
              <div className="divide-y divide-[var(--tv-border)]/40">
                {sg.plots.map((pl, idx) => (
                  <div key={`${pl.title}-${idx}`} className="px-2.5 py-1 flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-[11px] text-[var(--tv-text-muted)] truncate">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: pl.color || "#2962ff" }}
                      />
                      <span className="truncate">{pl.title}</span>
                      {pl.display === "data_window" && (
                        <span className="text-[9px] px-1 rounded bg-[var(--tv-panel)] border border-[var(--tv-border)]">
                          DW
                        </span>
                      )}
                    </span>
                    <span className="font-mono text-[11px] text-[var(--tv-text)] shrink-0">{pl.value}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
