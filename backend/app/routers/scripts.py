"""Pine / Python 策略脚本持久化管理与外部导入路由。"""

import ipaddress
import json
import posixpath
import re
import time
import uuid
from urllib.parse import urlparse

import httpx
from fastapi import APIRouter, HTTPException, Request

from app.db import get_db
from app.models import (
    ScriptCreateRequest,
    ScriptImportUrlRequest,
    ScriptImportUrlResponse,
    ScriptModel,
    ScriptUpdateRequest,
)
from app.services.backtester import seed_default_scripts

router = APIRouter(prefix="/api/scripts", tags=["scripts"])

MAX_IMPORT_BYTES = 200_000
_GITHUB_BLOB_RE = re.compile(r"^/([^/]+)/([^/]+)/blob/([^/]+)/(.+)$")
_PINE_TITLE_RE = re.compile(
    r"""^\s*(?:indicator|strategy|library)\s*\(\s*(?:title\s*=\s*)?(["'])([^"'\r\n]+)\1""",
    re.MULTILINE,
)


def _is_forbidden_host(host: str) -> bool:
    clean = host.strip().lower().rstrip(".")
    if not clean:
        return True
    if clean in {"localhost", "0.0.0.0"} or clean.endswith((".local", ".internal", ".localhost", ".lan")):
        return True
    try:
        ip = ipaddress.ip_address(clean.strip("[]"))
        return (
            ip.is_private
            or ip.is_loopback
            or ip.is_link_local
            or ip.is_multicast
            or ip.is_reserved
            or ip.is_unspecified
        )
    except ValueError:
        return False


def normalize_pine_source_url(url: str) -> str:
    """校验外链安全性并将 GitHub blob 页面地址自动转换为 raw 直链。"""
    raw = url.strip()
    parsed = urlparse(raw)
    if parsed.scheme not in {"http", "https"}:
        raise HTTPException(status_code=400, detail="仅支持 http 或 https 协议的链接")
    host = parsed.hostname or ""
    if _is_forbidden_host(host):
        raise HTTPException(status_code=400, detail="不允许从内网或本地地址拉取脚本")

    lower_host = host.lower()
    if lower_host in {"github.com", "www.github.com"}:
        match = _GITHUB_BLOB_RE.match(parsed.path)
        if not match:
            raise HTTPException(
                status_code=400,
                detail="GitHub 链接请指向具体文件（含 /blob/<分支>/<文件路径>）或使用 raw.githubusercontent.com 直链",
            )
        owner, repo, branch, file_path = match.groups()
        return f"https://raw.githubusercontent.com/{owner}/{repo}/{branch}/{file_path}"

    return raw


def _extract_script_name(code: str, raw_url: str) -> str:
    title_match = _PINE_TITLE_RE.search(code)
    if title_match:
        title = title_match.group(2).strip()
        if title:
            return title[:120]
    basename = posixpath.basename(urlparse(raw_url).path or "")
    for suffix in (".pine", ".txt", ".pinescript"):
        if basename.lower().endswith(suffix):
            basename = basename[: -len(suffix)]
            break
    return (basename or "导入的 Pine 脚本")[:120]


def _row_to_script(row) -> ScriptModel:
    keys = set(row.keys())
    try:
        params = json.loads(row["params_json"]) if row["params_json"] else {}
    except Exception:
        params = {}
    try:
        inputs = json.loads(row["inputs_json"]) if ("inputs_json" in keys and row["inputs_json"]) else {}
    except Exception:
        inputs = {}
    return ScriptModel(
        id=row["id"],
        name=row["name"],
        engine=row["engine"],
        code=row["code"],
        params=params,
        source_url=row["source_url"] if "source_url" in keys and row["source_url"] else "",
        inputs=inputs if isinstance(inputs, dict) else {},
        mounted=bool(row["mounted"]) if "mounted" in keys else False,
        mount_order=int(row["mount_order"] or 0) if "mount_order" in keys else 0,
        updated_at=row["updated_at"],
    )


@router.get("", response_model=list[ScriptModel])
def list_scripts(request: Request):
    db_path = request.app.state.db_path
    seed_default_scripts(db_path)
    with get_db(db_path) as conn:
        rows = conn.execute(
            "SELECT * FROM scripts ORDER BY mounted DESC, mount_order ASC, updated_at DESC, name ASC"
        ).fetchall()
    return [_row_to_script(r) for r in rows]


@router.post("/import-url", response_model=ScriptImportUrlResponse)
async def import_script_from_url(body: ScriptImportUrlRequest):
    raw_url = normalize_pine_source_url(body.url)
    try:
        async with httpx.AsyncClient(
            timeout=15.0,
            follow_redirects=True,
            headers={"User-Agent": "OpenView-PineImporter/1.0"},
        ) as client:
            resp = await client.get(raw_url)
    except httpx.TimeoutException as exc:
        raise HTTPException(status_code=504, detail="拉取脚本超时，请检查链接或稍后重试") from exc
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail=f"拉取外部脚本失败: {exc}") from exc

    if resp.status_code != 200:
        raise HTTPException(status_code=400, detail=f"目标地址返回状态码 {resp.status_code}")

    final_host = (resp.url.host if resp.url else None) or ""
    if final_host and _is_forbidden_host(final_host):
        raise HTTPException(status_code=400, detail="重定向目标为受限内网地址，已拒绝导入")

    content_bytes = resp.content
    if len(content_bytes) > MAX_IMPORT_BYTES:
        raise HTTPException(status_code=400, detail=f"脚本体积超过 {MAX_IMPORT_BYTES // 1000}KB 上限")

    try:
        text = content_bytes.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise HTTPException(status_code=400, detail="目标文件不是有效的 UTF-8 文本") from exc

    stripped = text.lstrip()
    if not stripped:
        raise HTTPException(status_code=400, detail="导入的脚本内容为空")
    lower_head = stripped[:256].lower()
    if lower_head.startswith("<!doctype html") or lower_head.startswith("<html"):
        raise HTTPException(status_code=400, detail="目标返回了 HTML 网页而非纯文本 .pine 源码")

    normalized_code = text.replace("\r\n", "\n")
    name = _extract_script_name(normalized_code, raw_url)
    return ScriptImportUrlResponse(
        name=name,
        source_url=body.url.strip(),
        raw_url=raw_url,
        code=normalized_code,
        line_count=len(normalized_code.splitlines()),
    )


@router.post("", response_model=ScriptModel)
def create_script(request: Request, body: ScriptCreateRequest):
    db_path = request.app.state.db_path
    sid = str(uuid.uuid4())
    now = int(time.time())
    with get_db(db_path) as conn:
        conn.execute(
            """
            INSERT INTO scripts (id, name, engine, code, params_json, source_url, inputs_json, mounted, mount_order, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                sid,
                body.name.strip(),
                body.engine,
                body.code,
                json.dumps(body.params, ensure_ascii=False),
                body.source_url.strip(),
                json.dumps(body.inputs, ensure_ascii=False),
                1 if body.mounted else 0,
                int(body.mount_order),
                now,
            ),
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
        keys = set(existing.keys())
        name = body.name.strip() if body.name is not None else existing["name"]
        code = body.code if body.code is not None else existing["code"]
        params_json = (
            json.dumps(body.params, ensure_ascii=False)
            if body.params is not None
            else existing["params_json"]
        )
        source_url = (
            body.source_url.strip()
            if body.source_url is not None
            else (existing["source_url"] if "source_url" in keys else "")
        )
        inputs_json = (
            json.dumps(body.inputs, ensure_ascii=False)
            if body.inputs is not None
            else (existing["inputs_json"] if "inputs_json" in keys else "{}")
        )
        mounted = (
            (1 if body.mounted else 0)
            if body.mounted is not None
            else (int(existing["mounted"] or 0) if "mounted" in keys else 0)
        )
        mount_order = (
            int(body.mount_order)
            if body.mount_order is not None
            else (int(existing["mount_order"] or 0) if "mount_order" in keys else 0)
        )
        now = int(time.time())
        conn.execute(
            """
            UPDATE scripts
            SET name = ?, code = ?, params_json = ?, source_url = ?, inputs_json = ?, mounted = ?, mount_order = ?, updated_at = ?
            WHERE id = ?
            """,
            (name, code, params_json, source_url, inputs_json, mounted, mount_order, now, script_id),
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
