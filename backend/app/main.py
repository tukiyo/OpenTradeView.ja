"""OpenView FastAPI 应用入口。"""

from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from app.auth import is_request_authenticated, router as auth_router
from app.config import settings
from app.db import init_db
from app.providers.base import MarketDataProvider
from app.providers.yahoo import YahooProvider
from app.routers import alerts, backtest, drawings, layouts, market, market_hub, notes, paper, scripts, templates, watchlist, ws
from app.services.alert_engine import AlertEngine
from app.services.archiver import BackgroundArchiver
from app.services.bar_store import BarStoreService
from app.services.market_hub import MarketHubService
from app.services.streamer import QuoteStreamer

PUBLIC_API_PATHS = {"/api/health", "/api/auth/status", "/api/auth/login", "/api/auth/logout"}


def create_app(
    db_path: str | None = None,
    provider: MarketDataProvider | None = None,
    enable_background_tasks: bool | None = None,
) -> FastAPI:
    effective_db_path = db_path or settings.openview_db_path
    effective_provider = provider or YahooProvider()
    bg_enabled = (
        settings.openview_enable_background_tasks
        if enable_background_tasks is None
        else enable_background_tasks
    )

    bar_store = BarStoreService(provider=effective_provider, db_path=effective_db_path)
    archiver = BackgroundArchiver(
        bar_store=bar_store,
        interval_sec=settings.openview_archive_interval_sec,
        db_path=effective_db_path,
    )
    streamer = QuoteStreamer(
        provider=effective_provider,
        bar_store=bar_store,
        poll_interval_sec=settings.openview_stream_interval_sec,
        enable_yahoo_ws=settings.openview_enable_yahoo_ws and isinstance(effective_provider, YahooProvider),
        bar_sync_interval_sec=settings.openview_bar_sync_interval_sec,
    )
    alert_engine = AlertEngine(
        bar_store=bar_store,
        streamer=streamer,
        db_path=effective_db_path,
        interval_sec=settings.openview_alert_interval_sec,
    )
    market_hub_service = MarketHubService(provider=effective_provider, db_path=effective_db_path)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        init_db(effective_db_path)
        if bg_enabled:
            archiver.start()
            streamer.start()
            alert_engine.start()
        yield
        if bg_enabled:
            await alert_engine.stop()
            await archiver.stop()
            await streamer.stop()

    app = FastAPI(title="OpenView API", version="0.1.0", lifespan=lifespan)
    app.state.db_path = effective_db_path
    app.state.provider = effective_provider
    app.state.bar_store = bar_store
    app.state.archiver = archiver
    app.state.streamer = streamer
    app.state.alert_engine = alert_engine
    app.state.market_hub = market_hub_service

    origins = [o.strip() for o in settings.openview_cors_origins.split(",") if o.strip()]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins or ["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def auth_gate_middleware(request: Request, call_next):
        path = request.url.path
        if path.startswith("/api") and path not in PUBLIC_API_PATHS:
            if not is_request_authenticated(request):
                return JSONResponse(status_code=401, content={"detail": "需要访问密码验证"})
        return await call_next(request)

    @app.get("/api/health")
    def health_check():
        return {"status": "ok", "service": "openview-backend"}

    app.include_router(auth_router)
    app.include_router(market.router)
    app.include_router(watchlist.router)
    app.include_router(drawings.router)
    app.include_router(layouts.router)
    app.include_router(scripts.router)
    app.include_router(backtest.router)
    app.include_router(alerts.router)
    app.include_router(templates.router)
    app.include_router(paper.router)
    app.include_router(notes.router)
    app.include_router(market_hub.router)
    app.include_router(ws.router)

    # 若存在同目录构建的前端静态包则自动挂载（单容器部署模式）
    static_dir = Path(__file__).resolve().parents[2] / "frontend_dist"
    if static_dir.is_dir():
        app.mount("/", StaticFiles(directory=str(static_dir), html=True), name="static")

    return app


app = create_app()
