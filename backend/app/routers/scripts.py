"""Pine / Python 策略脚本持久化管理路由。"""

import json
import time
import uuid

from fastapi import APIRouter, HTTPException, Request

from app.db import get_db
from app.models import ScriptCreateRequest, ScriptModel, ScriptUpdateRequest
from app.services.backtester import seed_default_scripts

router = APIRouter(prefix="/api/scripts", tags=["scripts"])


def _row_to_script(row) -> ScriptModel:
    try:
        params = json.loads(row["params_json"]) if row["params_json"] else {}
    except Exception:
        params = {}
    return ScriptModel(
        id=row["id"],
        name=row["name"],
        engine=row["engine"],
        code=row["code"],
        params=params,
        updated_at=row["updated_at"],
    )


@router.get("", response_model=list[ScriptModel])
def list_scripts(request: Request):
    db_path = request.app.state.db_path
    seed_default_scripts(db_path)
    with get_db(db_path) as conn:
        rows = conn.execute("SELECT * FROM scripts ORDER BY updated_at DESC, name ASC").fetchall()
    return [_row_to_script(r) for r in rows]


@router.post("", response_model=ScriptModel)
def create_script(request: Request, body: ScriptCreateRequest):
    db_path = request.app.state.db_path
    sid = str(uuid.uuid4())
    now = int(time.time())
    with get_db(db_path) as conn:
        conn.execute(
            "INSERT INTO scripts (id, name, engine, code, params_json, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
            (sid, body.name.strip(), body.engine, body.code, json.dumps(body.params, ensure_ascii=False), now),
        )
        row = conn.execute("SELECT * FROM scripts WHERE id = ?", (sid,)).fetchone()
    return _row_to_script(row)


@router.put("/{script_id}", response_model=ScriptModel)
def update_script(request: Request, script_id: str, body: ScriptUpdateRequest):
    db_path = request.app.state.db_path
    with get_db(db_path) as conn:
        existing = conn.execute("SELECT * FROM scripts WHERE id = ?", (script_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="脚本不存在")
        name = body.name.strip() if body.name is not None else existing["name"]
        code = body.code if body.code is not None else existing["code"]
        params_json = (
            json.dumps(body.params, ensure_ascii=False)
            if body.params is not None
            else existing["params_json"]
        )
        now = int(time.time())
        conn.execute(
            "UPDATE scripts SET name = ?, code = ?, params_json = ?, updated_at = ? WHERE id = ?",
            (name, code, params_json, now, script_id),
        )
        row = conn.execute("SELECT * FROM scripts WHERE id = ?", (script_id,)).fetchone()
    return _row_to_script(row)


@router.delete("/{script_id}")
def delete_script(request: Request, script_id: str):
    db_path = request.app.state.db_path
    with get_db(db_path) as conn:
        res = conn.execute("DELETE FROM scripts WHERE id = ?", (script_id,))
        if res.rowcount == 0:
            raise HTTPException(status_code=404, detail="脚本不存在")
    return {"deleted": script_id}
