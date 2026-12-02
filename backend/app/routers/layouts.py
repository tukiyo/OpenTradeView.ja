"""多图分屏与界面布局持久化路由。"""

import json
import time
from fastapi import APIRouter, HTTPException, Request

from app.db import get_db
from app.models import LayoutModel, LayoutSaveRequest

router = APIRouter(prefix="/api/layouts", tags=["layouts"])


def _row_to_layout(row) -> LayoutModel:
    return LayoutModel(
        id=str(row["id"]),
        name=str(row["name"]),
        config=json.loads(row["config_json"]),
        updated_at=int(row["updated_at"]),
    )


@router.get("", response_model=list[LayoutModel])
def list_layouts(request: Request):
    db_path = request.app.state.db_path
    with get_db(db_path) as conn:
        rows = conn.execute(
            "SELECT id, name, config_json, updated_at FROM layouts ORDER BY updated_at DESC"
        ).fetchall()
    return [_row_to_layout(r) for r in rows]


@router.get("/{layout_id}", response_model=LayoutModel)
def get_layout(request: Request, layout_id: str):
    db_path = request.app.state.db_path
    with get_db(db_path) as conn:
        row = conn.execute(
            "SELECT id, name, config_json, updated_at FROM layouts WHERE id = ?",
            (layout_id,),
        ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail=f"布局 {layout_id} 不存在")
    return _row_to_layout(row)


@router.put("/{layout_id}", response_model=LayoutModel)
def save_layout(request: Request, layout_id: str, payload: LayoutSaveRequest):
    db_path = request.app.state.db_path
    clean_id = layout_id.strip()
    if not clean_id:
        raise HTTPException(status_code=400, detail="布局 ID 不能为空")
    now_ts = int(time.time())
    with get_db(db_path) as conn:
        conn.execute(
            """
            INSERT INTO layouts (id, name, config_json, updated_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                name = excluded.name,
                config_json = excluded.config_json,
                updated_at = excluded.updated_at
            """,
            (clean_id, payload.name.strip(), json.dumps(payload.config), now_ts),
        )
        row = conn.execute(
            "SELECT id, name, config_json, updated_at FROM layouts WHERE id = ?",
            (clean_id,),
        ).fetchone()
    return _row_to_layout(row)


@router.delete("/{layout_id}")
def delete_layout(request: Request, layout_id: str):
    if layout_id == "default":
        raise HTTPException(status_code=400, detail="默认布局不可删除")
    db_path = request.app.state.db_path
    with get_db(db_path) as conn:
        cur = conn.execute("DELETE FROM layouts WHERE id = ?", (layout_id,))
    if cur.rowcount == 0:
        raise HTTPException(status_code=404, detail=f"布局 {layout_id} 不存在")
    return {"deleted": layout_id}
