"""共有非同期 HTTP コネクションプールおよび SSRF 対策アウトバウンド通信ユーティリティ（DNS 解決検証 + ホップ毎リダイレクト検証 + ストリーミング制限）。"""

from __future__ import annotations

import asyncio
import ipaddress
import socket
from urllib.parse import urljoin, urlparse

import httpx
from fastapi import HTTPException

_CLIENT: httpx.AsyncClient | None = None
_CLIENT_LOOP: asyncio.AbstractEventLoop | None = None


def get_http_client() -> httpx.AsyncClient:
    global _CLIENT, _CLIENT_LOOP
    try:
        cur_loop = asyncio.get_running_loop()
    except RuntimeError:
        cur_loop = None
    if _CLIENT is None or _CLIENT.is_closed or _CLIENT_LOOP is not cur_loop or (_CLIENT_LOOP is not None and _CLIENT_LOOP.is_closed()):
        _CLIENT = httpx.AsyncClient(
            timeout=15.0,
            follow_redirects=False,
            limits=httpx.Limits(max_connections=32, max_keepalive_connections=16),
        )
        _CLIENT_LOOP = cur_loop
    return _CLIENT


async def close_http_client() -> None:
    global _CLIENT, _CLIENT_LOOP
    client, loop = _CLIENT, _CLIENT_LOOP
    _CLIENT = None
    _CLIENT_LOOP = None
    if client is not None and not client.is_closed:
        try:
            cur_loop = asyncio.get_running_loop()
        except RuntimeError:
            cur_loop = None
        if loop is None or (loop is cur_loop and not loop.is_closed()):
            try:
                await client.aclose()
            except RuntimeError:
                pass


_SSRF_NETS = (
    ipaddress.ip_network("0.0.0.0/8"),
    ipaddress.ip_network("10.0.0.0/8"),
    ipaddress.ip_network("100.64.0.0/10"),
    ipaddress.ip_network("127.0.0.0/8"),
    ipaddress.ip_network("169.254.0.0/16"),
    ipaddress.ip_network("172.16.0.0/12"),
    ipaddress.ip_network("192.168.0.0/16"),
    ipaddress.ip_network("224.0.0.0/4"),
    ipaddress.ip_network("::1/128"),
    ipaddress.ip_network("fc00::/7"),
    ipaddress.ip_network("fe80::/10"),
    ipaddress.ip_network("ff00::/8"),
)


def _is_forbidden_ip(ip_str: str) -> bool:
    ip = ipaddress.ip_address(ip_str.strip("[]"))
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
        ip = ip.ipv4_mapped
    return any(ip in net for net in _SSRF_NETS) or ip.is_unspecified


def validate_safe_url(url: str, *, require_https: bool = False, resolve_dns: bool = True) -> str:
    """URL のプロトコルが正当であり、ローカル／プライベートネットワークや内部向け DNS 解決先でないことを検証する（SSRF & DNS Rebinding 対策）。"""
    raw = (url or "").strip()
    parsed = urlparse(raw)
    allowed_schemes = {"https"} if require_https else {"http", "https"}
    if parsed.scheme not in allowed_schemes:
        scheme_tip = "https" if require_https else "http または https"
        raise HTTPException(status_code=400, detail=f"{scheme_tip} プロトコルのリンクのみサポートしています")

    host = (parsed.hostname or "").strip().lower().rstrip(".")
    if not host or host in {"localhost", "0.0.0.0"} or host.endswith((".local", ".internal", ".localhost", ".lan")):
        raise HTTPException(status_code=400, detail="内部ネットワークまたはローカルアドレスへのアクセスは許可されていません")

    try:
        if _is_forbidden_ip(host):
            raise HTTPException(status_code=400, detail="内部ネットワークまたはローカルアドレスへのアクセスは許可されていません")
        return raw
    except ValueError:
        pass

    if not resolve_dns:
        return raw

    port = parsed.port or (443 if parsed.scheme == "https" else 80)
    try:
        infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    except OSError as exc:
        raise HTTPException(status_code=400, detail=f"ドメインの名前解決に失敗しました: {host}") from exc

    if not infos:
        raise HTTPException(status_code=400, detail=f"ドメインに有効な DNS レコードがありません: {host}")

    for info in infos:
        sockaddr = info[4]
        if not sockaddr:
            continue
        ip_str = str(sockaddr[0]).split("%")[0]
        try:
            if _is_forbidden_ip(ip_str):
                raise HTTPException(status_code=400, detail="対象ドメインが制限された内部アドレスに解決されたため、アクセスを拒否しました")
        except ValueError:
            continue
    return raw


async def safe_fetch_text(
    url: str,
    *,
    max_bytes: int = 200_000,
    max_redirects: int = 3,
    headers: dict[str, str] | None = None,
) -> tuple[str, str]:
    """外部リンクのプレーンテキストを安全に取得する（ホップ毎に DNS+IP 検証 + OOM 防止のストリーミング読み込み）。(final_url, text) を返す。"""
    client = get_http_client()
    current_url = validate_safe_url(url, require_https=False)

    for _ in range(max_redirects + 1):
        try:
            async with client.stream("GET", current_url, headers=headers, timeout=15.0) as resp:
                if resp.status_code in (301, 302, 303, 307, 308):
                    location = resp.headers.get("location")
                    if not location:
                        raise HTTPException(status_code=400, detail="リダイレクト先アドレスが見つかりません")
                    current_url = validate_safe_url(urljoin(current_url, location), require_https=False)
                    continue

                if resp.status_code != 200:
                    raise HTTPException(status_code=400, detail=f"対象 URL がステータスコード {resp.status_code} を返しました")

                cl = resp.headers.get("content-length")
                if cl and cl.isdigit() and int(cl) > max_bytes:
                    raise HTTPException(status_code=400, detail=f"スクリプトサイズが上限の {max_bytes // 1000}KB を超えています")

                chunks: list[bytes] = []
                total = 0
                async for chunk in resp.aiter_bytes():
                    total += len(chunk)
                    if total > max_bytes:
                        raise HTTPException(status_code=400, detail=f"スクリプトサイズが上限の {max_bytes // 1000}KB を超えています")
                    chunks.append(chunk)

                content_bytes = b"".join(chunks)
                try:
                    return current_url, content_bytes.decode("utf-8-sig")
                except UnicodeDecodeError as exc:
                    raise HTTPException(status_code=400, detail="対象ファイルは有効な UTF-8 テキストではありません") from exc
        except HTTPException:
            raise
        except httpx.TimeoutException as exc:
            raise HTTPException(status_code=504, detail="スクリプトの取得がタイムアウトしました。リンクを確認するか、しばらくしてから再試行してください") from exc
        except httpx.HTTPError as exc:
            raise HTTPException(status_code=502, detail=f"外部スクリプトの取得に失敗しました: {exc}") from exc

    raise HTTPException(status_code=400, detail="リダイレクト回数が多すぎます")
