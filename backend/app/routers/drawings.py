"""图表画线对象 CRUD 持久化路由。"""

import json
import time
import uuid
from fastapi import APIRouter, HTTPException, Query, Request

from app.db import get_db
from app.models import DrawingCreateRequest, DrawingModel, DrawingUpdateRequest

router = APIRouter(prefix="/api/drawings", tags=["drawings"])


def _row_to_drawing(row) -> DrawingModel:
    return DrawingModel(
        id=str(row["id"]),
        symbol=str(row["symbol"]),
        layout_id=str(row["layout_id"]),
        tool_type=str(row["tool_type"]),
        points=json.loads(row["points_json"]),
        style=json.loads(row["style_json"]),
        locked=bool(row["locked"]),
        visible=bool(row["visible"]),
        created_at=int(row["created_at"]),
        updated_at=int(row["updated_at"]),
    )


@router.get("", response_model=list[DrawingModel])
def list_drawings(
    request: Request,
    symbol: str = Query(..., min_length=1, max_length=32),
    layout_id: str = Query(default="default", max_length=64),
):
    db_path = request.app.state.db_path
    sym = symbol.strip().upper()
    with get_db(db_path) as conn:
        rows = conn.execute(
            """
            SELECT id, symbol, layout_id, tool_type, points_json, style_json, locked, visible, created_at, updated_at
            FROM drawings
            WHERE symbol = ? AND layout_id = ?
            ORDER BY created_at ASC
            """,
            (sym, layout_id),
        ).fetchall()
    return [_row_to_drawing(r) for r in rows]


@router.post("", response_model=DrawingModel)
def create_drawing(request: Request, payload: DrawingCreateRequest):
    db_path = request.app.state.db_path
    drawing_id = payload.id or str(uuid.uuid4())
    sym = payload.symbol.strip().upper()
    now_ts = int(time.time())
    with get_db(db_path) as conn:
        conn.execute(
            """
            INSERT INTO drawings
            (id, symbol, layout_id, tool_type, points_json, style_json, locked, visible, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                drawing_id,
                sym,
                payload.layout_id,
                payload.tool_type,
                json.dumps(payload.points),
                json.dumps(payload.style),
                1 if payload.locked else 0,
                1 if payload.visible else 0,
                now_ts,
                now_ts,
            ),
        )
        row = conn.execute("SELECT * FROM drawings WHERE id = ?", (drawing_id,)).fetchone()
    return _row_to_drawing(row)


@router.put("/{drawing_id}", response_model=DrawingModel)
def update_drawing(request: Request, drawing_id: str, payload: DrawingUpdateRequest):
    db_path = request.app.state.db_path
    with get_db(db_path) as conn:
        existing = conn.execute("SELECT * FROM drawings WHERE id = ?", (drawing_id,)).fetchone()
        if existing is None:
            raise HTTPException(status_code=404, detail="画线对象不存在")

        points_json = json.dumps(payload.points) if payload.points is not None else existing["points_json"]
        style_json = json.dumps(payload.style) if payload.style is not None else existing["style_json"]
        locked = (1 if payload.locked else 0) if payload.locked is not None else existing["locked"]
        visible = (1 if payload.visible else 0) if payload.visible is not None else existing["visible"]
        now_ts = int(time.time())

        conn.execute(
            """
            UPDATE drawings
            SET points_json = ?, style_json = ?, locked = ?, visible = ?, updated_at = ?
            WHERE id = ?
            """,
            (points_json, style_json, locked, visible, now_ts, drawing_id),
        )
        row = conn.execute("SELECT * FROM drawings WHERE id = ?", (drawing_id,)).fetchone()
    return _row_to_drawing(row)


@router.delete("")
def clear_drawings(
    request: Request,
    symbol: str = Query(..., min_length=1, max_length=32),
    layout_id: str = Query(default="default", max_length=64),
):
    db_path = request.app.state.db_path
    sym = symbol.strip().upper()
    with get_db(db_path) as conn:
        cur = conn.execute(
            "DELETE FROM drawings WHERE symbol = ? AND layout_id = ?",
            (sym, layout_id),
        )
    return {"deleted_count": int(cur.rowcount)}


@router.delete("/{drawing_id}")
def delete_drawing(request: Request, drawing_id: str):
    db_path = request.app.state.db_path
    with get_db(db_path) as conn:
        cur = conn.execute("DELETE FROM drawings WHERE id = ?", (drawing_id,))
    if cur.rowcount == 0:
        raise HTTPException(status_code=404, detail="画线对象不存在")
    return {"deleted": drawing_id}
