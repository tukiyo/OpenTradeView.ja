"""自选股列表增删改排序路由。"""

import time
from fastapi import APIRouter, HTTPException, Request

from app.db import get_db
from app.models import WatchlistCreateRequest, WatchlistItemModel, WatchlistReorderRequest
from app.sessions import detect_market_type

router = APIRouter(prefix="/api/watchlist", tags=["watchlist"])

CATEGORY_MAP = {
    "us_equity": "美股/ETF",
    "futures": "期货/贵金属/外汇",
    "forex": "期货/贵金属/外汇",
    "crypto": "加密货币",
}


@router.get("", response_model=list[WatchlistItemModel])
def list_watchlist(request: Request):
    db_path = request.app.state.db_path
    with get_db(db_path) as conn:
        rows = conn.execute(
            "SELECT symbol, name, category, sort_order, added_at FROM watchlist ORDER BY sort_order ASC, added_at ASC"
        ).fetchall()
    return [
        WatchlistItemModel(
            symbol=str(r["symbol"]),
            name=str(r["name"]),
            category=str(r["category"]),
            sort_order=int(r["sort_order"]),
            added_at=int(r["added_at"]),
        )
        for r in rows
    ]


@router.post("", response_model=WatchlistItemModel)
def add_watchlist_item(request: Request, payload: WatchlistCreateRequest):
    db_path = request.app.state.db_path
    sym = payload.symbol.strip().upper()
    name = payload.name.strip() or sym
    category = payload.category.strip()
    if not category or category == "自选":
        category = CATEGORY_MAP.get(detect_market_type(sym), "美股/ETF")

    now_ts = int(time.time())
    with get_db(db_path) as conn:
        max_row = conn.execute("SELECT COALESCE(MAX(sort_order), -1) AS max_order FROM watchlist").fetchone()
        next_order = int(max_row["max_order"]) + 1 if max_row else 0
        conn.execute(
            """
            INSERT INTO watchlist (symbol, name, category, sort_order, added_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(symbol) DO UPDATE SET name=excluded.name, category=excluded.category
            """,
            (sym, name, category, next_order, now_ts),
        )
        row = conn.execute(
            "SELECT symbol, name, category, sort_order, added_at FROM watchlist WHERE symbol = ?",
            (sym,),
        ).fetchone()
    return WatchlistItemModel(
        symbol=str(row["symbol"]),
        name=str(row["name"]),
        category=str(row["category"]),
        sort_order=int(row["sort_order"]),
        added_at=int(row["added_at"]),
    )


@router.delete("/{symbol}")
def delete_watchlist_item(request: Request, symbol: str):
    db_path = request.app.state.db_path
    sym = symbol.strip().upper()
    with get_db(db_path) as conn:
        cur = conn.execute("DELETE FROM watchlist WHERE symbol = ?", (sym,))
    if cur.rowcount == 0:
        raise HTTPException(status_code=404, detail=f"自选标的 {sym} 不存在")
    return {"deleted": sym}


@router.put("/reorder")
def reorder_watchlist(request: Request, payload: WatchlistReorderRequest):
    db_path = request.app.state.db_path
    with get_db(db_path) as conn:
        for idx, sym in enumerate(payload.symbols):
            conn.execute(
                "UPDATE watchlist SET sort_order = ? WHERE symbol = ?",
                (idx, sym.strip().upper()),
            )
    return {"updated": len(payload.symbols)}
