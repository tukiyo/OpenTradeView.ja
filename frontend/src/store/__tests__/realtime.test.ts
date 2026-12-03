import { describe, expect, it, vi } from "vitest";
import { api } from "../../services/api";
import { useAppStore } from "../useAppStore";
import type { Bar, Quote } from "../../types/market";

describe("实时行情状态与增量 K 线 Store", () => {
  it("upsertQuote 记录涨跌跳动方向并更新 lastTickAt", () => {
    const store = useAppStore.getState();
    const baseQuote: Quote = {
      symbol: "BTC-USD",
      name: "BTC-USD",
      price: 95000,
      prev_close: 94000,
      change: 1000,
      change_percent: 1.06,
      market_type: "crypto",
      session: "24x7",
      session_label: "7×24",
      currency: "USD",
      updated_at: 1764700000,
    };
    store.upsertQuote(baseQuote);
    expect(useAppStore.getState().quotes["BTC-USD"]?.price).toBe(95000);
    expect(useAppStore.getState().quoteDirections["BTC-USD"]).toBeUndefined();

    store.upsertQuote({ ...baseQuote, price: 95120, updated_at: 1764700001 });
    expect(useAppStore.getState().quoteDirections["BTC-USD"]?.dir).toBe("up");

    store.upsertQuote({ ...baseQuote, price: 94980, updated_at: 1764700002 });
    expect(useAppStore.getState().quoteDirections["BTC-USD"]?.dir).toBe("down");
    expect(useAppStore.getState().streamStatus.lastTickAt).toBeGreaterThan(0);
  });

  it("upsertLiveBar 支持同时间戳原地更新与新周期柱追加并遵守 RTH 过滤", () => {
    const pane = useAppStore.getState().panes[0];
    const seed: Bar = {
      ts: 1764700200,
      open: 150,
      high: 151,
      low: 149.5,
      close: 150.5,
      volume: 100,
      session: "regular",
      trade_date: "2025-12-02",
    };
    useAppStore.setState((s) => ({
      panes: s.panes.map((p, idx) =>
        idx === 0 ? { ...p, symbol: "AAPL", interval: "5m", marketType: "us_equity", sessionMode: "rth", bars: [seed] } : p
      ),
    }));

    // RTH 模式下盘后实时 bar 应被过滤
    useAppStore.getState().upsertLiveBar("AAPL", "5m", {
      ...seed,
      ts: 1764700500,
      close: 152,
      session: "post",
    });
    expect(useAppStore.getState().panes[0].bars).toHaveLength(1);

    // 同 ts 覆盖最后一根
    useAppStore.getState().upsertLiveBar("AAPL", "5m", {
      ...seed,
      high: 152.5,
      close: 152.2,
      volume: 220,
    });
    expect(useAppStore.getState().panes[0].bars).toHaveLength(1);
    expect(useAppStore.getState().panes[0].bars[0].close).toBe(152.2);

    // 新 ts 追加一根新柱
    useAppStore.getState().upsertLiveBar("AAPL", "5m", {
      ...seed,
      ts: 1764700500,
      open: 152.2,
      high: 153,
      low: 152,
      close: 152.8,
      volume: 50,
    });
    expect(useAppStore.getState().panes[0].bars).toHaveLength(2);
    expect(useAppStore.getState().panes[0].bars[1].ts).toBe(1764700500);
    // 还原 pane symbol 避免影响其他测试
    useAppStore.setState((s) => ({
      panes: s.panes.map((p, idx) => (idx === 0 ? { ...p, symbol: pane.symbol, interval: pane.interval, bars: pane.bars } : p)),
    }));
  });

  it("setStreamStatus 可局部更新实时流连接状态", () => {
    useAppStore.getState().setStreamStatus({ connected: true, mode: "live", provider: "yahoo_ws" });
    const st = useAppStore.getState().streamStatus;
    expect(st.connected).toBe(true);
    expect(st.mode).toBe("live");
    expect(st.provider).toBe("yahoo_ws");
  });

  it("loadOlderPaneBars 支持去重前置拼接历史并同步 hasMoreHistory", async () => {
    const pane = useAppStore.getState().panes[0];
    const currentBars: Bar[] = [
      { ts: 1764700300, open: 10, high: 11, low: 9, close: 10.5, volume: 100, session: "regular", trade_date: "2025-12-02" },
      { ts: 1764700600, open: 10.5, high: 11.5, low: 10, close: 11, volume: 120, session: "regular", trade_date: "2025-12-02" },
    ];
    useAppStore.setState((s) => ({
      panes: s.panes.map((p, idx) =>
        idx === 0 ? { ...p, symbol: "NVDA", interval: "1d", bars: currentBars, hasMoreHistory: true, loadingOlderBars: false } : p
      ),
    }));

    const spy = vi.spyOn(api, "getBars").mockResolvedValueOnce({
      symbol: "NVDA",
      interval: "1d",
      session_mode: "eth",
      market_type: "us_equity",
      cache_hit: false,
      has_more: false,
      bars: [
        { ts: 1764600000, open: 8, high: 9, low: 7.5, close: 8.5, volume: 80, session: "regular", trade_date: "2025-12-01" },
        // 包含一条同时间戳边界数据，应被去重过滤
        { ts: 1764700300, open: 10, high: 11, low: 9, close: 10.5, volume: 100, session: "regular", trade_date: "2025-12-02" },
      ],
    });

    const added = await useAppStore.getState().loadOlderPaneBars(pane.id);
    expect(added).toBe(1);
    const updated = useAppStore.getState().panes[0];
    expect(updated.bars).toHaveLength(3);
    expect(updated.bars[0].ts).toBe(1764600000);
    expect(updated.hasMoreHistory).toBe(false);
    expect(updated.loadingOlderBars).toBe(false);
    spy.mockRestore();

    useAppStore.setState((s) => ({
      panes: s.panes.map((p, idx) => (idx === 0 ? { ...p, symbol: pane.symbol, interval: pane.interval, bars: pane.bars } : p)),
    }));
  });
});
