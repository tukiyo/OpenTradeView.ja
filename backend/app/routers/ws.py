"""WebSocket 实时行情订阅路由。"""

from fastapi import APIRouter, WebSocket, WebSocketDisconnect, status

from app.auth import is_auth_enabled

router = APIRouter(tags=["ws"])


@router.websocket("/ws/quotes")
async def ws_quotes(websocket: WebSocket):
    if is_auth_enabled():
        from app.auth import AUTH_COOKIE_NAME, _expected_token
        from app.config import settings
        import hmac

        token = websocket.cookies.get(AUTH_COOKIE_NAME) or websocket.query_params.get("token") or ""
        expected = _expected_token(settings.openview_access_password)
        if not token or not hmac.compare_digest(token, expected):
            await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
            return

    streamer = websocket.app.state.streamer
    await streamer.register(websocket)
    try:
        while True:
            msg = await websocket.receive_json()
            if msg.get("action") == "subscribe":
                symbols = msg.get("symbols") or []
                active_symbol = msg.get("active_symbol")
                interval = msg.get("interval")
                raw_panes = msg.get("active_panes") or []
                active_panes: list[tuple[str, str]] = []
                if isinstance(raw_panes, list):
                    for p in raw_panes:
                        if isinstance(p, dict) and p.get("symbol"):
                            active_panes.append((str(p["symbol"]), str(p.get("interval") or "5m")))
                streamer.update_subscription(
                    websocket,
                    symbols=symbols,
                    active_symbol=active_symbol,
                    interval=interval,
                    active_panes=active_panes or None,
                )
            elif msg.get("action") == "ping":
                await websocket.send_json({"type": "pong"})
    except WebSocketDisconnect:
        streamer.unregister(websocket)
    except Exception:
        streamer.unregister(websocket)
