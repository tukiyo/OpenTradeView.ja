import {
  BarChart3,
  Bell,
  CandlestickChart,
  Code2,
  Crosshair,
  Eye,
  EyeOff,
  FlaskConical,
  Infinity as InfinityIcon,
  Layers,
  List,
  Lock,
  Magnet,
  PenTool,
  Redo2,
  Ruler,
  Trash2,
  TrendingUp,
  Undo2,
  Unlock,
  X,
  ZoomIn,
} from "lucide-react";
import { useActivePane, useAppStore } from "../store/useAppStore";
import { AlertCenterPanel } from "./AlertCenterPanel";
import { BacktestLabPanel } from "./BacktestLabPanel";
import { TOOL_GROUPS } from "./LeftDrawingBar";
import { PaperTradingPanel } from "./PaperTradingPanel";
import { PineEditorPanel } from "./PineEditorPanel";
import { RightWatchlistPanel } from "./RightWatchlistPanel";

export function MobileBottomNav() {
  const pane = useActivePane();
  const {
    mobileSheet,
    bottomDrawerOpen,
    bottomTab,
    activeTool,
    magnetMode,
    stayInDrawingMode,
    allDrawingsLocked,
    allDrawingsVisible,
    drawingUndoStack,
    drawingRedoStack,
    selectedDrawingId,
    setMobileSheet,
    setBottomDrawer,
    setActiveTool,
    cycleMagnetMode,
    toggleStayInDrawingMode,
    toggleAllDrawingsLocked,
    toggleAllDrawingsVisible,
    undoDrawing,
    redoDrawing,
    deleteDrawing,
    clearPaneDrawings,
  } = useAppStore();

  const closeAllSheets = () => {
    setMobileSheet("none");
    setBottomDrawer(false);
  };

  const isChartTabActive = mobileSheet === "none" && !bottomDrawerOpen;
  const isRightSheetOpen =
    mobileSheet === "watchlist" ||
    mobileSheet === "market" ||
    mobileSheet === "fundamentals" ||
    mobileSheet === "objects";
  const isDrawingSheetOpen = mobileSheet === "drawing";
  const isQuantSheetOpen = bottomDrawerOpen;

  const { rightPanelTab, setRightPanelTab } = useAppStore();

  const rightSheetTitle =
    mobileSheet === "watchlist"
      ? "自选列表与分组"
      : mobileSheet === "market"
      ? "市场全景与工具"
      : mobileSheet === "fundamentals"
      ? `${pane.symbol} 财报与基本面`
      : `对象树 (${pane.drawings.length})`;

  const magnetBadge =
    magnetMode === "strong" ? "强磁吸" : magnetMode === "weak" ? "弱磁吸" : "磁吸关";

  return (
    <div className="lg:hidden">
      {/* 移动端弹出 Sheet 容器：自选 / 财报 / 对象树 */}
      {isRightSheetOpen && (
        <div
          className="fixed inset-0 z-50 flex flex-col justify-end bg-black/55 backdrop-blur-[1px]"
          onClick={closeAllSheets}
        >
          <div
            className="w-full h-[80dvh] rounded-t-2xl border-t border-[var(--tv-border)] bg-[var(--tv-panel)] shadow-2xl flex flex-col overflow-hidden safe-pb"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-2.5 border-b border-[var(--tv-border)] flex items-center justify-between shrink-0">
              <span className="text-sm font-semibold text-[var(--tv-text)]">{rightSheetTitle}</span>
              <button
                onClick={closeAllSheets}
                aria-label="关闭面板"
                className="p-1.5 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {mobileSheet === "market" && (
              <div className="px-2 py-1.5 border-b border-[var(--tv-border)] flex items-center gap-1 overflow-x-auto no-scrollbar text-[11px] bg-[var(--tv-bg)]/50 shrink-0">
                {[
                  { id: "heatmap" as const, label: "大盘云图" },
                  { id: "screener" as const, label: "筛选器" },
                  { id: "data_window" as const, label: "数据窗口" },
                  { id: "fundamentals" as const, label: "财报三表" },
                  { id: "news" as const, label: "新闻流" },
                  { id: "calendar" as const, label: "财报日历" },
                  { id: "notes" as const, label: "复盘笔记" },
                  { id: "alerts" as const, label: "警报" },
                  { id: "objects" as const, label: `对象(${pane.drawings.length})` },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setRightPanelTab(tab.id)}
                    className={`px-2.5 py-1 rounded shrink-0 cursor-pointer transition ${
                      rightPanelTab === tab.id
                        ? "bg-[var(--tv-accent)] text-white font-medium"
                        : "text-[var(--tv-text-muted)] bg-[var(--tv-panel)] border border-[var(--tv-border)]"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}
            <RightWatchlistPanel embedded onSelectSymbol={() => setMobileSheet("none")} />
          </div>
        </div>
      )}

      {/* 移动端弹出 Sheet 容器：专业画线工具箱 */}
      {isDrawingSheetOpen && (
        <div
          className="fixed inset-0 z-50 flex flex-col justify-end bg-black/55 backdrop-blur-[1px]"
          onClick={closeAllSheets}
        >
          <div
            className="w-full max-h-[78dvh] rounded-t-2xl border-t border-[var(--tv-border)] bg-[var(--tv-panel)] shadow-2xl flex flex-col overflow-hidden safe-pb"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-2.5 border-b border-[var(--tv-border)] flex items-center justify-between shrink-0">
              <span className="text-sm font-semibold text-[var(--tv-text)]">专业画线工具箱</span>
              <button
                onClick={closeAllSheets}
                aria-label="关闭画线面板"
                className="p-1.5 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* 顶部高频快捷操作 */}
            <div className="px-3 py-2 border-b border-[var(--tv-border)] grid grid-cols-5 gap-1.5 text-[11px] shrink-0">
              <button
                onClick={() => {
                  setActiveTool("crosshair");
                  setMobileSheet("none");
                }}
                className={`flex flex-col items-center justify-center gap-1 py-2 rounded border cursor-pointer ${
                  activeTool === "crosshair"
                    ? "bg-[var(--tv-accent)] text-white border-[var(--tv-accent)]"
                    : "border-[var(--tv-border)] bg-[var(--tv-bg)] text-[var(--tv-text)]"
                }`}
              >
                <Crosshair className="w-4 h-4" />
                <span>光标</span>
              </button>

              <button
                onClick={() => {
                  setActiveTool("measure");
                  setMobileSheet("none");
                }}
                className={`flex flex-col items-center justify-center gap-1 py-2 rounded border cursor-pointer ${
                  activeTool === "measure"
                    ? "bg-[var(--tv-accent)] text-white border-[var(--tv-accent)]"
                    : "border-[var(--tv-border)] bg-[var(--tv-bg)] text-[var(--tv-text)]"
                }`}
              >
                <Ruler className="w-4 h-4" />
                <span>标尺</span>
              </button>

              <button
                onClick={() => {
                  setActiveTool("zoom_box");
                  setMobileSheet("none");
                }}
                className={`flex flex-col items-center justify-center gap-1 py-2 rounded border cursor-pointer ${
                  activeTool === "zoom_box"
                    ? "bg-[var(--tv-accent)] text-white border-[var(--tv-accent)]"
                    : "border-[var(--tv-border)] bg-[var(--tv-bg)] text-[var(--tv-text)]"
                }`}
              >
                <ZoomIn className="w-4 h-4" />
                <span>放大</span>
              </button>

              <button
                onClick={cycleMagnetMode}
                className={`flex flex-col items-center justify-center gap-1 py-2 rounded border cursor-pointer ${
                  magnetMode !== "off"
                    ? "border-[var(--tv-accent)] text-[var(--tv-accent)] bg-[#2962ff1a]"
                    : "border-[var(--tv-border)] bg-[var(--tv-bg)] text-[var(--tv-text)]"
                }`}
              >
                <Magnet className="w-4 h-4" />
                <span>{magnetBadge}</span>
              </button>

              <button
                onClick={() => setMobileSheet("objects")}
                className="flex flex-col items-center justify-center gap-1 py-2 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)] text-[var(--tv-text)] cursor-pointer"
              >
                <Layers className="w-4 h-4" />
                <span>对象({pane.drawings.length})</span>
              </button>
            </div>

            {/* 第二行控制条：连续绘图 / 全锁 / 显隐 / 撤销 / 重做 */}
            <div className="px-3 py-1.5 border-b border-[var(--tv-border)] grid grid-cols-5 gap-1.5 text-[11px] shrink-0 bg-[var(--tv-bg)]/40">
              <button
                onClick={toggleStayInDrawingMode}
                className={`flex items-center justify-center gap-1 py-1.5 rounded border cursor-pointer ${
                  stayInDrawingMode
                    ? "border-[var(--tv-accent)] text-[var(--tv-accent)] bg-[#2962ff1a]"
                    : "border-[var(--tv-border)] bg-[var(--tv-bg)] text-[var(--tv-text)]"
                }`}
              >
                <InfinityIcon className="w-3.5 h-3.5" />
                <span>连续</span>
              </button>
              <button
                onClick={toggleAllDrawingsLocked}
                className={`flex items-center justify-center gap-1 py-1.5 rounded border cursor-pointer ${
                  allDrawingsLocked
                    ? "border-[#f59e0b] text-[#f59e0b] bg-[#f59e0b1a]"
                    : "border-[var(--tv-border)] bg-[var(--tv-bg)] text-[var(--tv-text)]"
                }`}
              >
                {allDrawingsLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                <span>{allDrawingsLocked ? "已锁" : "全锁"}</span>
              </button>
              <button
                onClick={toggleAllDrawingsVisible}
                className={`flex items-center justify-center gap-1 py-1.5 rounded border cursor-pointer ${
                  !allDrawingsVisible
                    ? "border-[#f59e0b] text-[#f59e0b] bg-[#f59e0b1a]"
                    : "border-[var(--tv-border)] bg-[var(--tv-bg)] text-[var(--tv-text)]"
                }`}
              >
                {allDrawingsVisible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                <span>{allDrawingsVisible ? "隐藏" : "显示"}</span>
              </button>
              <button
                disabled={drawingUndoStack.length === 0}
                onClick={() => void undoDrawing()}
                className="flex items-center justify-center gap-1 py-1.5 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)] text-[var(--tv-text)] disabled:opacity-35 cursor-pointer"
              >
                <Undo2 className="w-3.5 h-3.5" />
                <span>撤销</span>
              </button>
              <button
                disabled={drawingRedoStack.length === 0}
                onClick={() => void redoDrawing()}
                className="flex items-center justify-center gap-1 py-1.5 rounded border border-[var(--tv-border)] bg-[var(--tv-bg)] text-[var(--tv-text)] disabled:opacity-35 cursor-pointer"
              >
                <Redo2 className="w-3.5 h-3.5" />
                <span>重做</span>
              </button>
            </div>

            {/* 17 种专业画线工具分组网格 */}
            <div className="flex-1 overflow-y-auto p-3 space-y-3 text-xs">
              {TOOL_GROUPS.map((group) => {
                const Icon = group.icon;
                return (
                  <div key={group.key} className="space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--tv-text-muted)]">
                      <Icon className="w-3.5 h-3.5" />
                      <span>{group.title}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {group.items.map((item) => (
                        <button
                          key={item.id}
                          onClick={() => {
                            setActiveTool(item.id);
                            setMobileSheet("none");
                          }}
                          className={`px-3 py-2.5 rounded border text-left cursor-pointer transition ${
                            activeTool === item.id
                              ? "bg-[var(--tv-accent)] text-white border-[var(--tv-accent)] font-medium"
                              : "border-[var(--tv-border)] bg-[var(--tv-bg)] text-[var(--tv-text)] active:bg-[var(--tv-panel-hover)]"
                          }`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}

              {(selectedDrawingId || pane.drawings.length > 0) && (
                <div className="pt-2 border-t border-[var(--tv-border)]">
                  <button
                    onClick={() => {
                      if (selectedDrawingId) {
                        void deleteDrawing(selectedDrawingId);
                      } else if (
                        pane.drawings.length > 0 &&
                        window.confirm(`清空 ${pane.symbol} 全部 ${pane.drawings.length} 条画线？`)
                      ) {
                        void clearPaneDrawings(pane.id);
                      }
                    }}
                    className="w-full py-2.5 rounded border border-[#ef5350]/40 bg-[#ef5350]/10 text-[#ef5350] flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>
                      {selectedDrawingId
                        ? "删除当前选中画线"
                        : `清空 ${pane.symbol} 全部 ${pane.drawings.length} 条画线`}
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 移动端弹出 Sheet 容器：量化实验室 & 告警中心 */}
      {isQuantSheetOpen && (
        <div
          className="fixed inset-0 z-50 flex flex-col justify-end bg-black/55 backdrop-blur-[1px]"
          onClick={closeAllSheets}
        >
          <div
            className="w-full h-[84dvh] rounded-t-2xl border-t border-[var(--tv-border)] bg-[var(--tv-bg)] shadow-2xl flex flex-col overflow-hidden safe-pb"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-3 py-2 border-b border-[var(--tv-border)] bg-[var(--tv-panel)] flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar text-[11px]">
                {[
                  { id: "pine" as const, icon: Code2, label: "Pine 脚本" },
                  { id: "backtest" as const, icon: FlaskConical, label: "策略回测" },
                  { id: "alerts" as const, icon: Bell, label: "24/7 告警" },
                  { id: "paper" as const, icon: TrendingUp, label: "模拟交易" },
                ].map((tab) => {
                  const Icon = tab.icon;
                  const active = bottomTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      onClick={() => setBottomDrawer(true, tab.id)}
                      className={`flex items-center gap-1 px-2 py-1 rounded shrink-0 cursor-pointer transition ${
                        active
                          ? "bg-[var(--tv-accent)] text-white font-medium"
                          : "text-[var(--tv-text-muted)] hover:text-[var(--tv-text)]"
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              <button
                onClick={closeAllSheets}
                aria-label="关闭量化面板"
                className="p-1.5 rounded hover:bg-[var(--tv-panel-hover)] text-[var(--tv-text-muted)] shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 p-2.5 flex flex-col overflow-hidden">
              {bottomTab === "pine" && <PineEditorPanel />}
              {bottomTab === "backtest" && <BacktestLabPanel />}
              {bottomTab === "alerts" && <AlertCenterPanel />}
              {bottomTab === "paper" && <PaperTradingPanel />}
            </div>
          </div>
        </div>
      )}

      {/* 底部固定 5 项导航栏 */}
      <nav
        aria-label="移动端主导航"
        className="shrink-0 grid grid-cols-5 border-t border-[var(--tv-border)] bg-[var(--tv-panel)] z-40 safe-pb text-[11px]"
      >
        <button
          onClick={closeAllSheets}
          className={`h-12 flex flex-col items-center justify-center gap-0.5 cursor-pointer transition ${
            isChartTabActive ? "text-[var(--tv-accent)] font-semibold" : "text-[var(--tv-text-muted)]"
          }`}
        >
          <CandlestickChart className="w-4 h-4" />
          <span>图表</span>
        </button>

        <button
          onClick={() => setMobileSheet(mobileSheet === "watchlist" ? "none" : "watchlist")}
          className={`h-12 flex flex-col items-center justify-center gap-0.5 cursor-pointer transition ${
            mobileSheet === "watchlist" ? "text-[var(--tv-accent)] font-semibold" : "text-[var(--tv-text-muted)]"
          }`}
        >
          <List className="w-4 h-4" />
          <span>自选</span>
        </button>

        <button
          onClick={() => setMobileSheet(mobileSheet === "drawing" ? "none" : "drawing")}
          className={`relative h-12 flex flex-col items-center justify-center gap-0.5 cursor-pointer transition ${
            mobileSheet === "drawing" || activeTool !== "crosshair"
              ? "text-[var(--tv-accent)] font-semibold"
              : "text-[var(--tv-text-muted)]"
          }`}
        >
          <PenTool className="w-4 h-4" />
          <span>画线</span>
          {activeTool !== "crosshair" && (
            <span className="absolute top-2 right-[28%] w-1.5 h-1.5 rounded-full bg-[var(--tv-accent)]" />
          )}
        </button>

        <button
          onClick={() =>
            setMobileSheet(
              mobileSheet === "market" || mobileSheet === "fundamentals" || mobileSheet === "objects"
                ? "none"
                : "market"
            )
          }
          className={`h-12 flex flex-col items-center justify-center gap-0.5 cursor-pointer transition ${
            mobileSheet === "market" || mobileSheet === "fundamentals" || mobileSheet === "objects"
              ? "text-[var(--tv-accent)] font-semibold"
              : "text-[var(--tv-text-muted)]"
          }`}
        >
          <BarChart3 className="w-4 h-4" />
          <span>市场</span>
        </button>

        <button
          onClick={() => {
            if (isQuantSheetOpen) {
              setBottomDrawer(false);
            } else {
              setBottomDrawer(true);
            }
          }}
          className={`h-12 flex flex-col items-center justify-center gap-0.5 cursor-pointer transition ${
            isQuantSheetOpen ? "text-[var(--tv-accent)] font-semibold" : "text-[var(--tv-text-muted)]"
          }`}
        >
          <FlaskConical className="w-4 h-4" />
          <span>量化</span>
        </button>
      </nav>
    </div>
  );
}
