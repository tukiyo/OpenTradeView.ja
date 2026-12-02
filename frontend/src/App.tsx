import { useEffect } from "react";
import { MultiChartGrid } from "./chart/MultiChartGrid";
import { BottomStatusBar } from "./components/BottomStatusBar";
import { DrawingPropertyBar } from "./components/DrawingPropertyBar";
import { IndicatorModal } from "./components/IndicatorModal";
import { LeftDrawingBar } from "./components/LeftDrawingBar";
import { PasswordGate } from "./components/PasswordGate";
import { RightWatchlistPanel } from "./components/RightWatchlistPanel";
import { SymbolSearchModal } from "./components/SymbolSearchModal";
import { TopToolbar } from "./components/TopToolbar";
import { createQuoteSocket } from "./services/api";
import { useActivePane, useAppStore } from "./store/useAppStore";
import type { Bar } from "./types/market";

export default function App() {
  const activePane = useActivePane();
  const {
    authChecked,
    authRequired,
    authenticated,
    panes,
    watchlist,
    selectedDrawingId,
    checkAuth,
    loadWatchlist,
    bootstrapDefaultLayout,
    upsertQuote,
    upsertLiveBar,
    setSearchModalOpen,
    setActiveTool,
    deleteDrawing,
  } = useAppStore();

  useEffect(() => {
    void checkAuth();
  }, [checkAuth]);

  useEffect(() => {
    if (!authChecked) return;
    if (authRequired && !authenticated) return;
    void loadWatchlist();
    void bootstrapDefaultLayout();
  }, [authChecked, authRequired, authenticated, loadWatchlist, bootstrapDefaultLayout]);

  // WebSocket 实时订阅自选列表与所有可见分屏标的
  useEffect(() => {
    if (!authChecked || (authRequired && !authenticated)) return;
    const sock = createQuoteSocket((msg) => {
      if (msg.type === "quote" && msg.data) {
        upsertQuote(msg.data);
      } else if (msg.type === "bar" && msg.symbol && msg.interval && msg.bar) {
        upsertLiveBar(msg.symbol, msg.interval, msg.bar as Bar);
      }
    });

    const symbols = Array.from(new Set([...watchlist.map((w) => w.symbol), ...panes.map((p) => p.symbol)]));
    sock.subscribe(symbols, activePane.symbol, activePane.interval);
    return () => sock.close();
  }, [authChecked, authRequired, authenticated, watchlist, panes, activePane.symbol, activePane.interval, upsertQuote, upsertLiveBar]);

  // 全局快捷键
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput = target?.tagName === "INPUT" || target?.tagName === "TEXTAREA";

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchModalOpen(true);
        return;
      }
      if (!inInput && e.key === "/") {
        e.preventDefault();
        setSearchModalOpen(true);
        return;
      }
      if (e.key === "Escape") {
        setActiveTool("crosshair");
        setSearchModalOpen(false);
        return;
      }
      if (!inInput && (e.key === "Delete" || e.key === "Backspace") && selectedDrawingId) {
        void deleteDrawing(selectedDrawingId);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedDrawingId, setSearchModalOpen, setActiveTool, deleteDrawing]);

  if (!authChecked) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-[var(--tv-bg)] text-xs text-[var(--tv-text-muted)]">
        正在初始化 OpenView 看盘终端...
      </div>
    );
  }

  if (authRequired && !authenticated) {
    return <PasswordGate />;
  }

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-[var(--tv-bg)] text-[var(--tv-text)]">
      <TopToolbar />
      <main className="relative flex-1 min-h-0 flex overflow-hidden">
        <LeftDrawingBar />
        <div className="relative flex-1 min-w-0 h-full flex">
          <MultiChartGrid />
          <DrawingPropertyBar />
        </div>
        <RightWatchlistPanel />
      </main>
      <BottomStatusBar />
      <SymbolSearchModal />
      <IndicatorModal />
    </div>
  );
}
