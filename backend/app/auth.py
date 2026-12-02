"""可选访问密码鉴权模块。

当 OPENVIEW_ACCESS_PASSWORD 为空时默认全部放行（单人局域网免登录直开）；
当配置了非空密码时，要求客户端通过 /api/auth/login 获取 Cookie 或 Bearer Token。
"""

import hashlib
import hmac
import secrets
from fastapi import APIRouter, HTTPException, Request, Response, status
from pydantic import BaseModel

from app.config import settings

AUTH_COOKIE_NAME = "openview_token"
_SIGNING_SECRET = secrets.token_hex(32)

router = APIRouter(prefix="/api/auth", tags=["auth"])


class LoginRequest(BaseModel):
    password: str


def is_auth_enabled() -> bool:
    return bool(settings.openview_access_password.strip())


def _expected_token(password: str) -> str:
    digest = hmac.new(
        _SIGNING_SECRET.encode("utf-8"),
        password.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return digest


def extract_token_from_request(request: Request) -> str | None:
    auth_header = request.headers.get("Authorization", "")
    if auth_header.lower().startswith("bearer "):
        return auth_header[7:].strip()
    cookie_token = request.cookies.get(AUTH_COOKIE_NAME)
    if cookie_token:
        return cookie_token
    query_token = request.query_params.get("token")
    if query_token:
        return query_token
    return None


def is_request_authenticated(request: Request) -> bool:
    if not is_auth_enabled():
        return True
    token = extract_token_from_request(request)
    if not token:
        return False
    expected = _expected_token(settings.openview_access_password)
    return hmac.compare_digest(token, expected)


@router.get("/status")
def auth_status(request: Request) -> dict[str, bool]:
    enabled = is_auth_enabled()
    return {
        "auth_required": enabled,
        "authenticated": True if not enabled else is_request_authenticated(request),
    }


@router.post("/login")
def auth_login(payload: LoginRequest, response: Response) -> dict[str, str | bool]:
    if not is_auth_enabled():
        return {"authenticated": True, "token": ""}
    if not hmac.compare_digest(payload.password, settings.openview_access_password):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="访问密码错误")
    token = _expected_token(settings.openview_access_password)
    response.set_cookie(
        key=AUTH_COOKIE_NAME,
        value=token,
        httponly=True,
        samesite="lax",
        max_age=7 * 24 * 3600,
    )
    return {"authenticated": True, "token": token}


@router.post("/logout")
def auth_logout(response: Response) -> dict[str, bool]:
    response.delete_cookie(AUTH_COOKIE_NAME)
    return {"authenticated": not is_auth_enabled()}
