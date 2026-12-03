import { ChevronDown, ChevronUp, LayoutGrid } from "lucide-react";
import { useState } from "react";
import type { MountedScriptOverlay, PineTableDrawing } from "../types/market";

interface PineTableOverlayProps {
  scripts: MountedScriptOverlay[];
}

function getPositionClass(pos: string): string {
  switch (pos) {
    case "top_left":
      return "top-14 left-2";
    case "top_center":
      return "top-14 left-1/2 -translate-x-1/2";
    case "top_right":
      return "top-12 right-[74px]";
    case "middle_left":
      return "top-1/2 -translate-y-1/2 left-2";
    case "middle_center":
      return "top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2";
    case "middle_right":
      return "top-1/2 -translate-y-1/2 right-[74px]";
    case "bottom_left":
      return "bottom-8 left-2";
    case "bottom_center":
      return "bottom-8 left-1/2 -translate-x-1/2";
    case "bottom_right":
      return "bottom-8 right-[74px]";
    default:
      return "top-12 right-[74px]";
  }
}

function mapFontSizeClass(sz?: string): string {
  switch (sz) {
    case "tiny":
      return "text-[10px] leading-tight";
    case "small":
      return "text-[11px] leading-tight";
    case "normal":
      return "text-xs leading-snug";
    case "large":
    case "huge":
      return "text-sm leading-snug";
    default:
      return "text-[10px] sm:text-[11px] leading-tight";
  }
}

function TableCard({ table, scriptName }: { table: PineTableDrawing; scriptName: string }) {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className={`pointer-events-auto absolute z-20 ${getPositionClass(
        table.position
      )} max-w-[calc(100%-5.2rem)] shadow-xl rounded overflow-hidden backdrop-blur-[3px] transition-all`}
      style={{
        backgroundColor: table.bgcolor && table.bgcolor !== "na" ? table.bgcolor : "rgba(15, 23, 42, 0.92)",
        border: `${Math.max(1, table.frame_width || 1)}px solid ${
          table.frame_color && table.frame_color !== "na" ? table.frame_color : "rgba(51, 65, 85, 0.7)"
        }`,
      }}
    >
      {/* 移动端与窄屏可折叠标题条 */}
      <button
        type="button"
        onClick={() => setCollapsed((v) => !v)}
        className="w-full flex items-center justify-between gap-2 px-2 py-1 text-[10px] text-slate-300 bg-black/25 hover:bg-black/40 border-b border-white/10 cursor-pointer"
        title="折叠/展开仪表盘"
      >
        <span className="flex items-center gap-1 truncate font-medium">
          <LayoutGrid className="w-3 h-3 text-[#38bdf8] shrink-0" />
          <span className="truncate">{scriptName}</span>
        </span>
        {collapsed ? <ChevronDown className="w-3 h-3 shrink-0" /> : <ChevronUp className="w-3 h-3 shrink-0" />}
      </button>

      {!collapsed && (
        <div className="overflow-x-auto max-h-[45vh] overflow-y-auto">
          <table className="border-collapse font-mono">
            <tbody>
              {table.cells.map((row, rIdx) => (
                <tr key={rIdx}>
                  {row.map((cell, cIdx) => {
                    if (cell?._merged) return null;
                    const borderCss =
                      (table.border_width ?? 1) > 0
                        ? `${table.border_width || 1}px solid ${
                            table.border_color && table.border_color !== "na"
                              ? table.border_color
                              : "rgba(51, 65, 85, 0.45)"
                          }`
                        : "none";
                    return (
                      <td
                        key={cIdx}
                        colSpan={cell._merge_parent?.colspan ?? 1}
                        rowSpan={cell._merge_parent?.rowspan ?? 1}
                        title={cell.tooltip || undefined}
                        className={`px-1.5 py-0.5 whitespace-nowrap ${mapFontSizeClass(cell.text_size)}`}
                        style={{
                          backgroundColor:
                            cell.bgcolor && cell.bgcolor !== "na" ? cell.bgcolor : "transparent",
                          color: cell.text_color && cell.text_color !== "na" ? cell.text_color : "#e2e8f0",
                          textAlign:
                            (cell.text_halign as "left" | "center" | "right" | undefined) || "center",
                          verticalAlign:
                            (cell.text_valign as "top" | "middle" | "bottom" | undefined) || "middle",
                          border: borderCss,
                        }}
                      >
                        {cell.text}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/**
 * 渲染当前激活窗格上所有可见 Pine 脚本输出的 9 宫格浮动仪表盘（table.new / table.cell）。
 */
export function PineTableOverlay({ scripts }: PineTableOverlayProps) {
  const visibleTables: Array<{ scriptId: string; scriptName: string; table: PineTableDrawing }> = [];
  for (const sc of scripts) {
    if (!sc.visible) continue;
    for (const tbl of sc.tables) {
      visibleTables.push({
        scriptId: sc.id,
        scriptName: sc.shortTitle || sc.name,
        table: tbl,
      });
    }
  }

  if (visibleTables.length === 0) return null;

  return (
    <>
      {visibleTables.map((item) => (
        <TableCard
          key={`${item.scriptId}-${item.table.id}`}
          table={item.table}
          scriptName={item.scriptName}
        />
      ))}
    </>
  );
}
