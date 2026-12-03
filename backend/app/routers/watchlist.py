"""自选股列表增删改排序及分组/旗标管理路由。"""

import time
import uuid
from fastapi import APIRouter, HTTPException, Query, Request

from app.db import get_db
from app.models import (
    WatchlistCreateRequest,
    WatchlistGroupCreateRequest,
    WatchlistGroupModel,
    WatchlistGroupUpdateRequest,
    WatchlistItemModel,
    WatchlistReorderRequest,
    WatchlistUpdateRequest,
)
from app.sessions import detect_market_type

router = APIRouter(prefix="/api/watchlist", tags=["watchlist"])

CATEGORY_MAP = {
    "us_equity": "美股/ETF",
    "futures": "期货/贵金属/外汇",
    "forex": "期货/贵金属/外汇",
    "crypto": "加密货币",
}


def _row_to_watchlist_item(r) -> WatchlistItemModel:
    flag = r["flag_color"] if "flag_color" in r.keys() else None
    group_id = r["group_id"] if "group_id" in r.keys() and r["group_id"] else "default"
    return WatchlistItemModel(
        symbol=str(r["symbol"]),
        name=str(r["name"]),
        category=str(r["category"]),
        sort_order=int(r["sort_order"]),
        added_at=int(r["added_at"]),
        group_id=str(group_id),
        flag_color=flag if flag in {"red", "orange", "green", "blue"} else None,
    )


@router.get("", response_model=list[WatchlistItemModel])
def list_watchlist(
    request: Request,
    group_id: str | None = Query(default=None),
    flag_color: str | None = Query(default=None),
):
    db_path = request.app.state.db_path
    clauses: list[str] = []
    params: list[str] = []
    if group_id and group_id != "all":
        clauses.append("group_id = ?")
        params.append(group_id)
    if flag_color and flag_color != "all":
        clauses.append("flag_color = ?")
        params.append(flag_color)
    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    with get_db(db_path) as conn:
        rows = conn.execute(
            f"SELECT symbol, name, category, sort_order, added_at, group_id, flag_color FROM watchlist {where_sql} ORDER BY sort_order ASC, added_at ASC",
            params,
        ).fetchall()
    return [_row_to_watchlist_item(r) for r in rows]


@router.get("/groups", response_model=list[WatchlistGroupModel])
def list_watchlist_groups(request: Request):
    db_path = request.app.state.db_path
    with get_db(db_path) as conn:
        rows = conn.execute(
            "SELECT id, name, sort_order, created_at FROM watchlist_groups ORDER BY sort_order ASC, created_at ASC"
        ).fetchall()
    return [
        WatchlistGroupModel(
            id=str(r["id"]),
            name=str(r["name"]),
            sort_order=int(r["sort_order"]),
            created_at=int(r["created_at"]),
        )
        for r in rows
    ]


@router.post("/groups", response_model=WatchlistGroupModel)
def create_watchlist_group(request: Request, payload: WatchlistGroupCreateRequest):
    db_path = request.app.state.db_path
    gid = f"grp-{uuid.uuid4().hex[:8]}"
    now_ts = int(time.time())
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="分组名称不能为空")
    with get_db(db_path) as conn:
        max_row = conn.execute("SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM watchlist_groups").fetchone()
        next_order = int(max_row["max_order"]) + 1 if max_row else 1
        conn.execute(
            "INSERT INTO watchlist_groups (id, name, sort_order, created_at) VALUES (?, ?, ?, ?)",
            (gid, name, next_order, now_ts),
        )
    return WatchlistGroupModel(id=gid, name=name, sort_order=next_order, created_at=now_ts)


@router.put("/groups/{group_id}", response_model=WatchlistGroupModel)
def update_watchlist_group(request: Request, group_id: str, payload: WatchlistGroupUpdateRequest):
    db_path = request.app.state.db_path
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="分组名称不能为空")
    with get_db(db_path) as conn:
        cur = conn.execute("UPDATE watchlist_groups SET name = ? WHERE id = ?", (name, group_id))
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail=f"分组 {group_id} 不存在")
        row = conn.execute(
            "SELECT id, name, sort_order, created_at FROM watchlist_groups WHERE id = ?", (group_id,)
        ).fetchone()
    return WatchlistGroupModel(
        id=str(row["id"]),
        name=str(row["name"]),
        sort_order=int(row["sort_order"]),
        created_at=int(row["created_at"]),
    )


@router.delete("/groups/{group_id}")
def delete_watchlist_group(request: Request, group_id: str):
    if group_id == "default":
        raise HTTPException(status_code=400, detail="默认自选分组不可删除")
    db_path = request.app.state.db_path
    with get_db(db_path) as conn:
        conn.execute("UPDATE watchlist SET group_id = 'default' WHERE group_id = ?", (group_id,))
        cur = conn.execute("DELETE FROM watchlist_groups WHERE id = ?", (group_id,))
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail=f"分组 {group_id} 不存在")
    return {"deleted": group_id}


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


@router.post("", response_model=WatchlistItemModel)
def add_watchlist_item(request: Request, payload: WatchlistCreateRequest):
    db_path = request.app.state.db_path
    sym = payload.symbol.strip().upper()
    name = payload.name.strip() or sym
    raw_category = payload.category.strip()

    now_ts = int(time.time())
    with get_db(db_path) as conn:
        grp_id = payload.group_id.strip() or "default"
        grp_row = conn.execute("SELECT id, name FROM watchlist_groups WHERE id = ?", (grp_id,)).fetchone()
        if not grp_row:
            grp_id = "default"

        if raw_category and raw_category != "自选":
            category = raw_category
        elif grp_id != "default" and grp_row:
            category = str(grp_row["name"])
        else:
            category = CATEGORY_MAP.get(detect_market_type(sym), "美股/ETF")

        max_row = conn.execute("SELECT COALESCE(MAX(sort_order), -1) AS max_order FROM watchlist").fetchone()
        next_order = int(max_row["max_order"]) + 1 if max_row else 0
        conn.execute(
            """
            INSERT INTO watchlist (symbol, name, category, sort_order, added_at, group_id, flag_color)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(symbol) DO UPDATE SET name=excluded.name, category=excluded.category
            """,
            (sym, name, category, next_order, now_ts, grp_id, payload.flag_color),
        )
        row = conn.execute(
            "SELECT symbol, name, category, sort_order, added_at, group_id, flag_color FROM watchlist WHERE symbol = ?",
            (sym,),
        ).fetchone()
    return _row_to_watchlist_item(row)


@router.patch("/{symbol}", response_model=WatchlistItemModel)
def update_watchlist_item(request: Request, symbol: str, payload: WatchlistUpdateRequest):
    db_path = request.app.state.db_path
    sym = symbol.strip().upper()
    fields = payload.model_fields_set
    with get_db(db_path) as conn:
        row = conn.execute(
            "SELECT symbol, name, category, sort_order, added_at, group_id, flag_color FROM watchlist WHERE symbol = ?",
            (sym,),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail=f"自选标的 {sym} 不存在")

        new_group_id = str(row["group_id"] or "default")
        new_category = str(row["category"] or "美股/ETF")
        if "group_id" in fields and payload.group_id is not None:
            candidate = payload.group_id.strip() or "default"
            grp_row = conn.execute("SELECT id, name FROM watchlist_groups WHERE id = ?", (candidate,)).fetchone()
            if not grp_row:
                raise HTTPException(status_code=404, detail=f"分组 {candidate} 不存在")
            new_group_id = candidate
            if candidate == "default":
                new_category = CATEGORY_MAP.get(detect_market_type(sym), "美股/ETF")
            else:
                new_category = str(grp_row["name"])

        new_flag = row["flag_color"]
        if "flag_color" in fields:
            new_flag = None if not payload.flag_color else payload.flag_color

        conn.execute(
            "UPDATE watchlist SET group_id = ?, category = ?, flag_color = ? WHERE symbol = ?",
            (new_group_id, new_category, new_flag, sym),
        )
        updated = conn.execute(
            "SELECT symbol, name, category, sort_order, added_at, group_id, flag_color FROM watchlist WHERE symbol = ?",
            (sym,),
        ).fetchone()
    return _row_to_watchlist_item(updated)


@router.delete("/{symbol}")
def delete_watchlist_item(request: Request, symbol: str):
    db_path = request.app.state.db_path
    sym = symbol.strip().upper()
    with get_db(db_path) as conn:
        cur = conn.execute("DELETE FROM watchlist WHERE symbol = ?", (sym,))
    if cur.rowcount == 0:
        raise HTTPException(status_code=404, detail=f"自选标的 {sym} 不存在")
    return {"deleted": sym}
