import { ExternalLink, RefreshCw } from "lucide-react";
import { useState } from "react";
import { useActivePane, useAppStore } from "../store/useAppStore";
import type { FinancialPeriod } from "../types/market";
import { formatPrice, formatUnixTime } from "../utils/time";

type StatementTab = "income" | "balance" | "cashflow";

const STATEMENT_LABELS: Record<
  StatementTab,
  { title: string; primaryKey: string; primaryLabel: string; secondaryKey: string; secondaryLabel: string; fields: Array<[string, string]> }
> = {
  income: {
    title: "利润表",
    primaryKey: "revenue",
    primaryLabel: "营业收入",
    secondaryKey: "net_income",
    secondaryLabel: "净利润",
    fields: [
      ["revenue", "营业收入"],
      ["gross_profit", "毛利润"],
      ["operating_income", "营业利润"],
      ["net_income", "净利润"],
      ["eps", "稀释 EPS"],
    ],
  },
  balance: {
    title: "资产负债表",
    primaryKey: "total_assets",
    primaryLabel: "总资产",
    secondaryKey: "total_liabilities",
    secondaryLabel: "总负债",
    fields: [
      ["total_assets", "总资产"],
      ["total_liabilities", "总负债"],
      ["equity", "股东权益"],
      ["cash", "现金等价物"],
      ["total_debt", "总债务"],
    ],
  },
  cashflow: {
    title: "现金流量表",
    primaryKey: "operating_cf",
    primaryLabel: "经营现金流",
    secondaryKey: "free_cf",
    secondaryLabel: "自由现金流",
    fields: [
      ["operating_cf", "经营现金流"],
      ["investing_cf", "投资现金流"],
      ["financing_cf", "筹资现金流"],
      ["free_cf", "自由现金流"],
    ],
  },
};

function formatBigNum(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return "--";
  const abs = Math.abs(val);
  const sign = val < 0 ? "-" : "";
  if (abs >= 1e12) return `${sign}${(abs / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${sign}${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}${(abs / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${sign}${(abs / 1e3).toFixed(1)}K`;
  return val.toFixed(2);
}

function StatementSvgChart({
  periods,
  primaryKey,
  secondaryKey,
  primaryLabel,
  secondaryLabel,
}: {
  periods: FinancialPeriod[];
  primaryKey: string;
  secondaryKey: string;
  primaryLabel: string;
  secondaryLabel: string;
}) {
  const slice = periods.slice(-5);
  if (slice.length === 0) {
    return null;
  }

  const vals: number[] = [];
  for (const p of slice) {
    const v1 = p.metrics[primaryKey];
    const v2 = p.metrics[secondaryKey];
    if (typeof v1 === "number") vals.push(Math.abs(v1));
    if (typeof v2 === "number") vals.push(Math.abs(v2));
  }
  const maxVal = Math.max(1, ...vals);

  const width = 224;
  const height = 88;
  const plotH = 62;
  const groupW = width / slice.length;

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-end gap-3 text-[10px] text-[var(--tv-text-muted)]">
        <span className="inline-flex items-center gap-1">
          <span className="w-2 h-2 rounded-xs bg-[#2962ff]" />
          {primaryLabel}
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-2 h-2 rounded-xs bg-[#26a69a]" />
          {secondaryLabel}
        </span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-22 overflow-visible">
        <line x1={0} y1={plotH} x2={width} y2={plotH} stroke="var(--tv-border)" strokeWidth={1} />
        {slice.map((p, idx) => {
          const v1 = p.metrics[primaryKey] ?? 0;
          const v2 = p.metrics[secondaryKey] ?? 0;
          const h1 = Math.max(2, (Math.abs(v1) / maxVal) * (plotH - 6));
          const h2 = Math.max(2, (Math.abs(v2) / maxVal) * (plotH - 6));
          const cx = idx * groupW + groupW / 2;
          const barW = Math.min(12, Math.max(6, groupW * 0.28));
          const label = p.period.length > 7 ? p.period.slice(2, 7) : p.period;
          return (
            <g key={p.period}>
              <rect
                x={cx - barW - 1}
                y={plotH - h1}
                width={barW}
                height={h1}
                rx={1.5}
                fill={v1 >= 0 ? "#2962ff" : "#ef5350"}
              >
                <title>{`${p.period} ${primaryLabel}: ${formatBigNum(v1)}`}</title>
              </rect>
              <rect
                x={cx + 1}
                y={plotH - h2}
                width={barW}
                height={h2}
                rx={1.5}
                fill={v2 >= 0 ? "#26a69a" : "#f59e0b"}
              >
                <title>{`${p.period} ${secondaryLabel}: ${formatBigNum(v2)}`}</title>
              </rect>
              <text
                x={cx}
                y={height - 4}
                textAnchor="middle"
                fontSize="8.5"
                fill="var(--tv-text-muted)"
              >
                {label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function FundamentalsPanel() {
  const pane = useActivePane();
  const {
    summary,
    fundamentals,
    fundamentalsPeriod,
    fundamentalsLoading,
    fundamentalsError,
    eventsBySymbol,
    timezone,
    setFundamentalsPeriod,
    loadFundamentals,
  } = useAppStore();

  const [stmtTab, setStmtTab] = useState<StatementTab>("income");
  const symbol = pane.symbol;
  const events = eventsBySymbol[symbol] ?? [];

  const activePeriods =
    stmtTab === "income"
      ? fundamentals?.income ?? []
      : stmtTab === "balance"
      ? fundamentals?.balance ?? []
      : fundamentals?.cashflow ?? [];
  const meta = STATEMENT_LABELS[stmtTab];

  const ratings = fundamentals?.ratings;
  const ratingTotal =
    (ratings?.strong_buy ?? 0) +
    (ratings?.buy ?? 0) +
    (ratings?.hold ?? 0) +
    (ratings?.sell ?? 0) +
    (ratings?.strong_sell ?? 0);

  return (
    <div className="flex-1 overflow-y-auto p-2.5 space-y-3 text-xs">
      {/* 头部：年报/季报切换 */}
      <div className="flex items-center justify-between">
        <span className="font-semibold text-[var(--tv-text)]">{symbol} 财务与事件</span>
        <div className="flex items-center gap-1">
          <div className="flex items-center bg-[var(--tv-bg)] rounded border border-[var(--tv-border)] p-0.5">
            <button
              onClick={() => setFundamentalsPeriod("annual")}
              className={`px-1.5 py-0.5 rounded text-[10px] cursor-pointer ${
                fundamentalsPeriod === "annual"
                  ? "bg-[var(--tv-accent)] text-white"
                  : "text-[var(--tv-text-muted)]"
              }`}
            >
              年报
            </button>
            <button
              onClick={() => setFundamentalsPeriod("quarterly")}
              className={`px-1.5 py-0.5 rounded text-[10px] cursor-pointer ${
                fundamentalsPeriod === "quarterly"
                  ? "bg-[var(--tv-accent)] text-white"
                  : "text-[var(--tv-text-muted)]"
              }`}
            >
              季报
            </button>
          </div>
          <button
            onClick={() => void loadFundamentals(symbol, fundamentalsPeriod)}
            className="p-1 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] cursor-pointer"
            title="刷新财务数据"
          >
            <RefreshCw className={`w-3 h-3 ${fundamentalsLoading ? "animate-spin text-[var(--tv-accent)]" : ""}`} />
          </button>
        </div>
      </div>

      {/* 核心估值摘要 */}
      <div className="rounded border border-[var(--tv-border)] bg-[var(--tv-bg)]/50 p-2 grid grid-cols-2 gap-1.5 text-[11px]">
        <div className="flex justify-between">
          <span className="text-[var(--tv-text-muted)]">静态 PE</span>
          <span className="font-mono">{summary?.pe_ratio ? summary.pe_ratio.toFixed(2) : "--"}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[var(--tv-text-muted)]">远期 PE</span>
          <span className="font-mono">{summary?.forward_pe ? summary.forward_pe.toFixed(2) : "--"}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[var(--tv-text-muted)]">股息率</span>
          <span className="font-mono">
            {summary?.dividend_yield ? `${(summary.dividend_yield * 100).toFixed(2)}%` : "--"}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-[var(--tv-text-muted)]">Beta</span>
          <span className="font-mono">{summary?.beta ? summary.beta.toFixed(2) : "--"}</span>
        </div>
      </div>

      {fundamentalsError && (
        <div className="p-2 rounded bg-[#ef5350]/10 text-[#ef5350] text-[11px]">{fundamentalsError}</div>
      )}

      {/* 财务三表 + SVG 柱状图 */}
      <div className="rounded border border-[var(--tv-border)] bg-[var(--tv-bg)]/40 p-2 space-y-2">
        <div className="flex items-center gap-1 border-b border-[var(--tv-border)] pb-1.5">
          {(["income", "balance", "cashflow"] as StatementTab[]).map((tab) => (
            <button
              key={tab}
              onClick={() => setStmtTab(tab)}
              className={`flex-1 py-1 rounded text-[10px] cursor-pointer transition ${
                stmtTab === tab
                  ? "bg-[var(--tv-accent)] text-white font-medium"
                  : "text-[var(--tv-text-muted)] hover:bg-[var(--tv-panel-hover)]"
              }`}
            >
              {STATEMENT_LABELS[tab].title}
            </button>
          ))}
        </div>

        {fundamentalsLoading && !fundamentals ? (
          <div className="py-4 text-center text-[11px] text-[var(--tv-text-muted)]">正在加载财务三表...</div>
        ) : activePeriods.length === 0 ? (
          <div className="py-3 text-center text-[11px] text-[var(--tv-text-muted)]">
            该标的暂无公开{meta.title}数据
          </div>
        ) : (
          <>
            <StatementSvgChart
              periods={activePeriods}
              primaryKey={meta.primaryKey}
              secondaryKey={meta.secondaryKey}
              primaryLabel={meta.primaryLabel}
              secondaryLabel={meta.secondaryLabel}
            />
            <div className="overflow-x-auto">
              <table className="w-full text-[10px] font-mono">
                <thead>
                  <tr className="text-[var(--tv-text-muted)] border-b border-[var(--tv-border)]">
                    <th className="text-left py-1 font-sans">科目</th>
                    {activePeriods.slice(-3).map((p) => (
                      <th key={p.period} className="text-right py-1">
                        {p.period.slice(2, 7)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {meta.fields.map(([key, label]) => (
                    <tr key={key} className="border-b border-[var(--tv-border)]/30">
                      <td className="py-1 font-sans text-[var(--tv-text-muted)]">{label}</td>
                      {activePeriods.slice(-3).map((p) => (
                        <td key={`${p.period}-${key}`} className="text-right py-1">
                          {key === "eps"
                            ? p.metrics[key] !== null && p.metrics[key] !== undefined
                              ? p.metrics[key]!.toFixed(2)
                              : "--"
                            : formatBigNum(p.metrics[key])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* 分析师评级与目标价 */}
      {ratings && (ratingTotal > 0 || ratings.target_mean !== null) && (
        <div className="rounded border border-[var(--tv-border)] bg-[var(--tv-bg)]/40 p-2 space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[11px]">分析师评级</span>
            {ratings.recommendation && (
              <span className="px-1.5 py-0.5 rounded bg-[var(--tv-accent)]/20 text-[var(--tv-accent)] text-[10px] uppercase">
                {ratings.recommendation.replace("_", " ")}
              </span>
            )}
          </div>

          {ratingTotal > 0 && (
            <>
              <div className="h-2 w-full rounded overflow-hidden flex bg-[var(--tv-bg)]">
                {[
                  { v: ratings.strong_buy, c: "#16a34a" },
                  { v: ratings.buy, c: "#26a69a" },
                  { v: ratings.hold, c: "#f59e0b" },
                  { v: ratings.sell, c: "#f97316" },
                  { v: ratings.strong_sell, c: "#ef5350" },
                ].map((seg, i) =>
                  seg.v > 0 ? (
                    <div
                      key={i}
                      style={{ width: `${(seg.v / ratingTotal) * 100}%`, backgroundColor: seg.c }}
                    />
                  ) : null
                )}
              </div>
              <div className="flex justify-between text-[10px] text-[var(--tv-text-muted)] font-mono">
                <span>强买 {ratings.strong_buy}</span>
                <span>买 {ratings.buy}</span>
                <span>持 {ratings.hold}</span>
                <span>卖 {ratings.sell + ratings.strong_sell}</span>
              </div>
            </>
          )}

          {ratings.target_mean !== null && (
            <div className="grid grid-cols-3 gap-1 pt-1 border-t border-[var(--tv-border)]/40 text-[10px]">
              <div>
                <div className="text-[var(--tv-text-muted)]">低目标</div>
                <div className="font-mono">{formatPrice(ratings.target_low)}</div>
              </div>
              <div className="text-center">
                <div className="text-[var(--tv-text-muted)]">均价目标</div>
                <div className="font-mono text-[var(--tv-accent)] font-semibold">{formatPrice(ratings.target_mean)}</div>
              </div>
              <div className="text-right">
                <div className="text-[var(--tv-text-muted)]">高目标</div>
                <div className="font-mono">{formatPrice(ratings.target_high)}</div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 公司事件 E / D / S */}
      {events.length > 0 && (
        <div className="rounded border border-[var(--tv-border)] bg-[var(--tv-bg)]/40 p-2 space-y-1.5">
          <div className="font-semibold text-[11px]">近期公司事件 (E/D/S)</div>
          <div className="space-y-1 max-h-36 overflow-y-auto">
            {events
              .slice(-8)
              .reverse()
              .map((ev, idx) => (
                <div key={`${ev.ts}-${ev.event_type}-${idx}`} className="flex items-start justify-between gap-2 text-[10px]">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`px-1 rounded font-bold shrink-0 ${
                        ev.event_type === "E"
                          ? "bg-[#3b82f6]/20 text-[#3b82f6]"
                          : ev.event_type === "D"
                          ? "bg-[#26a69a]/20 text-[#26a69a]"
                          : "bg-[#f59e0b]/20 text-[#f59e0b]"
                      }`}
                    >
                      {ev.event_type}
                    </span>
                    <span className="truncate text-[var(--tv-text)]" title={ev.detail}>
                      {ev.title}
                    </span>
                  </div>
                  <span className="font-mono text-[var(--tv-text-muted)] shrink-0">{ev.date}</span>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* 关联新闻 */}
      <div className="rounded border border-[var(--tv-border)] bg-[var(--tv-bg)]/40 p-2 space-y-1.5">
        <div className="font-semibold text-[11px]">相关资讯</div>
        {!fundamentals || fundamentals.news.length === 0 ? (
          <div className="text-[11px] text-[var(--tv-text-muted)] py-2">暂无近期相关新闻</div>
        ) : (
          <div className="space-y-2">
            {fundamentals.news.slice(0, 8).map((n, idx) => (
              <a
                key={`${n.published_at}-${idx}`}
                href={n.link || "#"}
                target="_blank"
                rel="noreferrer"
                className="block group rounded p-1 -mx-1 hover:bg-[var(--tv-panel-hover)] transition"
              >
                <div className="flex items-start justify-between gap-1 text-[11px] text-[var(--tv-text)] group-hover:text-[var(--tv-accent)] leading-snug">
                  <span className="line-clamp-2">{n.title}</span>
                  {n.link && <ExternalLink className="w-3 h-3 shrink-0 mt-0.5 opacity-60" />}
                </div>
                <div className="flex items-center justify-between text-[10px] text-[var(--tv-text-muted)] mt-0.5">
                  <span className="truncate">{n.publisher || "Yahoo Finance"}</span>
                  <span>{n.published_at ? formatUnixTime(n.published_at, timezone, true) : ""}</span>
                </div>
              </a>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
