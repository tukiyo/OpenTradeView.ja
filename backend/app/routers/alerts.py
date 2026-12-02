"""告警规则管理、触发日志查询与飞书测试推送路由。"""

import json
import time
import uuid

from fastapi import APIRouter, HTTPException, Query, Request

from app.config import settings
from app.db import get_db
from app.models import (
    AlertCreateRequest,
    AlertLogModel,
    AlertModel,
    AlertUpdateRequest,
    FeishuTestRequest,
)
from app.services.alert_engine import (
    build_feishu_card,
    row_to_alert,
    send_feishu_notification,
)

router = APIRouter(prefix="/api/alerts", tags=["alerts"])


def _row_to_log(row) -> AlertLogModel:
    try:
        payload = json.loads(row["payload_json"]) if row["payload_json"] else {}
    except Exception:
        payload = {}
    return AlertLogModel(
        id=row["id"],
        alert_id=row["alert_id"],
        symbol=row["symbol"],
        message=row["message"],
        payload=payload,
        triggered_at=row["triggered_at"],
    )


@router.get("", response_model=list[AlertModel])
def list_alerts(request: Request):
    db_path = request.app.state.db_path
    with get_db(db_path) as conn:
        rows = conn.execute("SELECT * FROM alerts ORDER BY created_at DESC").fetchall()
    return [row_to_alert(r) for r in rows]


@router.get("/logs", response_model=list[AlertLogModel])
def list_alert_logs(request: Request, limit: int = Query(default=50, ge=1, le=200)):
    db_path = request.app.state.db_path
    with get_db(db_path) as conn:
        rows = conn.execute("SELECT * FROM alert_logs ORDER BY triggered_at DESC LIMIT ?", (limit,)).fetchall()
    return [_row_to_log(r) for r in rows]


@router.post("", response_model=AlertModel)
def create_alert(request: Request, body: AlertCreateRequest):
    db_path = request.app.state.db_path
    aid = str(uuid.uuid4())
    now = int(time.time())
    sym = body.symbol.strip().upper()
    with get_db(db_path) as conn:
        conn.execute(
            """
            INSERT INTO alerts (id, symbol, interval, condition_json, channels_json, status, last_triggered_at, created_at)
            VALUES (?, ?, ?, ?, ?, 'active', NULL, ?)
            """,
            (aid, sym, body.interval, body.condition.model_dump_json(), body.channels.model_dump_json(), now),
        )
        row = conn.execute("SELECT * FROM alerts WHERE id = ?", (aid,)).fetchone()
    return row_to_alert(row)


@router.put("/{alert_id}", response_model=AlertModel)
def update_alert(request: Request, alert_id: str, body: AlertUpdateRequest):
    db_path = request.app.state.db_path
    with get_db(db_path) as conn:
        existing = conn.execute("SELECT * FROM alerts WHERE id = ?", (alert_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="告警规则不存在")
        status = body.status if body.status is not None else existing["status"]
        cond_json = body.condition.model_dump_json() if body.condition is not None else existing["condition_json"]
        chan_json = body.channels.model_dump_json() if body.channels is not None else existing["channels_json"]
        conn.execute(
            "UPDATE alerts SET status = ?, condition_json = ?, channels_json = ? WHERE id = ?",
            (status, cond_json, chan_json, alert_id),
        )
        row = conn.execute("SELECT * FROM alerts WHERE id = ?", (alert_id,)).fetchone()
    return row_to_alert(row)


@router.delete("/{alert_id}")
def delete_alert(request: Request, alert_id: str):
    db_path = request.app.state.db_path
    with get_db(db_path) as conn:
        res = conn.execute("DELETE FROM alerts WHERE id = ?", (alert_id,))
        if res.rowcount == 0:
            raise HTTPException(status_code=404, detail="告警规则不存在")
    return {"deleted": alert_id}


@router.post("/{alert_id}/evaluate")
async def evaluate_alert_now(request: Request, alert_id: str):
    engine = request.app.state.alert_engine
    try:
        hit, log_item, detail = await engine.evaluate_single(alert_id, ignore_cooldown=True)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="告警规则不存在") from exc
    return {
        "triggered": hit,
        "detail": detail,
        "log": log_item.model_dump() if log_item else None,
    }


@router.post("/test-feishu")
async def test_feishu_webhook(body: FeishuTestRequest):
    url = body.webhook_url.strip() or settings.feishu_webhook_url
    secret = body.secret.strip() or settings.feishu_webhook_secret
    now = int(time.time())
    card = build_feishu_card(
        symbol="TEST",
        interval="5m",
        price=100.0,
        title="OpenView 飞书告警测试卡片",
        message=body.message,
        triggered_at=now,
    )
    ok, detail = await send_feishu_notification(url, secret, card)
    return {"ok": ok, "detail": detail}
