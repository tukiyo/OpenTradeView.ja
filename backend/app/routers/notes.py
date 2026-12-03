"""标的复盘交易笔记 CRUD 路由。"""

import time
import uuid
from fastapi import APIRouter, HTTPException, Query, Request

from app.db import get_db
from app.models import SymbolNoteCreateRequest, SymbolNoteModel, SymbolNoteUpdateRequest

router = APIRouter(prefix="/api/notes", tags=["notes"])


def _row_to_note(r) -> SymbolNoteModel:
    return SymbolNoteModel(
        id=str(r["id"]),
        symbol=str(r["symbol"]),
        title=str(r["title"]),
        content=str(r["content"]),
        created_at=int(r["created_at"]),
        updated_at=int(r["updated_at"]),
    )


@router.get("", response_model=list[SymbolNoteModel])
def list_notes(
    request: Request,
    symbol: str | None = Query(default=None),
    q: str | None = Query(default=None),
):
    db_path = request.app.state.db_path
    clauses: list[str] = []
    params: list[str] = []
    if symbol and symbol.strip():
        clauses.append("symbol = ?")
        params.append(symbol.strip().upper())
    if q and q.strip():
        like_q = f"%{q.strip()}%"
        clauses.append("(title LIKE ? OR content LIKE ? OR symbol LIKE ?)")
        params.extend([like_q, like_q, like_q])
    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    with get_db(db_path) as conn:
        rows = conn.execute(
            f"""
            SELECT id, symbol, title, content, created_at, updated_at
            FROM symbol_notes
            {where_sql}
            ORDER BY updated_at DESC, rowid DESC
            """,
            params,
        ).fetchall()
    return [_row_to_note(r) for r in rows]


@router.post("", response_model=SymbolNoteModel)
def create_note(request: Request, payload: SymbolNoteCreateRequest):
    db_path = request.app.state.db_path
    nid = f"note-{uuid.uuid4().hex[:10]}"
    now_ts = int(time.time())
    sym = payload.symbol.strip().upper()
    title = payload.title.strip() or f"{sym} 复盘记录"
    content = payload.content
    with get_db(db_path) as conn:
        conn.execute(
            """
            INSERT INTO symbol_notes (id, symbol, title, content, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (nid, sym, title, content, now_ts, now_ts),
        )
        row = conn.execute(
            "SELECT id, symbol, title, content, created_at, updated_at FROM symbol_notes WHERE id = ?",
            (nid,),
        ).fetchone()
    return _row_to_note(row)


@router.put("/{note_id}", response_model=SymbolNoteModel)
def update_note(request: Request, note_id: str, payload: SymbolNoteUpdateRequest):
    db_path = request.app.state.db_path
    now_ts = int(time.time())
    with get_db(db_path) as conn:
        row = conn.execute(
            "SELECT id, symbol, title, content, created_at, updated_at FROM symbol_notes WHERE id = ?",
            (note_id,),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="笔记不存在")
        new_title = payload.title.strip() if payload.title is not None else str(row["title"])
        if not new_title:
            raise HTTPException(status_code=400, detail="笔记标题不能为空")
        new_content = payload.content if payload.content is not None else str(row["content"])
        conn.execute(
            "UPDATE symbol_notes SET title = ?, content = ?, updated_at = ? WHERE id = ?",
            (new_title, new_content, now_ts, note_id),
        )
        updated = conn.execute(
            "SELECT id, symbol, title, content, created_at, updated_at FROM symbol_notes WHERE id = ?",
            (note_id,),
        ).fetchone()
    return _row_to_note(updated)


@router.delete("/{note_id}")
def delete_note(request: Request, note_id: str):
    db_path = request.app.state.db_path
    with get_db(db_path) as conn:
        cur = conn.execute("DELETE FROM symbol_notes WHERE id = ?", (note_id,))
    if cur.rowcount == 0:
        raise HTTPException(status_code=404, detail="笔记不存在")
    return {"deleted": note_id}
