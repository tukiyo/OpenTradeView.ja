"""技术指标组合模板持久化路由。"""

import json
import time
import uuid

from fastapi import APIRouter, HTTPException, Request

from app.db import get_db
from app.models import IndicatorTemplateCreateRequest, IndicatorTemplateModel

router = APIRouter(prefix="/api/indicator-templates", tags=["indicator-templates"])


def _row_to_template(row) -> IndicatorTemplateModel:
    try:
        indicators = json.loads(row["indicators_json"]) if row["indicators_json"] else []
    except Exception:
        indicators = []
    return IndicatorTemplateModel(
        id=str(row["id"]),
        name=str(row["name"]),
        indicators=indicators if isinstance(indicators, list) else [],
        updated_at=int(row["updated_at"]),
    )


@router.get("", response_model=list[IndicatorTemplateModel])
def list_indicator_templates(request: Request):
    db_path = request.app.state.db_path
    with get_db(db_path) as conn:
        rows = conn.execute(
            "SELECT id, name, indicators_json, updated_at FROM indicator_templates ORDER BY updated_at DESC, name ASC"
        ).fetchall()
    return [_row_to_template(r) for r in rows]


@router.post("", response_model=IndicatorTemplateModel)
def create_indicator_template(request: Request, body: IndicatorTemplateCreateRequest):
    db_path = request.app.state.db_path
    tid = str(uuid.uuid4())
    now = int(time.time())
    with get_db(db_path) as conn:
        conn.execute(
            "INSERT INTO indicator_templates (id, name, indicators_json, updated_at) VALUES (?, ?, ?, ?)",
            (tid, body.name.strip(), json.dumps(body.indicators, ensure_ascii=False), now),
        )
        row = conn.execute("SELECT * FROM indicator_templates WHERE id = ?", (tid,)).fetchone()
    return _row_to_template(row)


@router.delete("/{template_id}")
def delete_indicator_template(request: Request, template_id: str):
    db_path = request.app.state.db_path
    with get_db(db_path) as conn:
        res = conn.execute("DELETE FROM indicator_templates WHERE id = ?", (template_id,))
        if res.rowcount == 0:
            raise HTTPException(status_code=404, detail="指标模板不存在")
    return {"deleted": template_id}
