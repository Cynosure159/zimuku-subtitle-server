import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .core.observability import configure_logging
from .db.session import create_db_and_tables
from .mcp.server import MCPHTTPApp, MCPPathRewriteMiddleware, create_session_manager, normalize_mcp_path

# 使用环境变量控制日志级别（支持 LOG_LEVEL 或 UVICORN_LOG_LEVEL）
log_level = os.environ.get("LOG_LEVEL", os.environ.get("UVICORN_LOG_LEVEL", "INFO")).upper()
configure_logging(log_level)
logger = logging.getLogger(__name__)
MCP_HTTP_PATH = normalize_mcp_path(os.environ.get("MCP_HTTP_PATH", "/mcp"))
ENABLE_MCP = os.environ.get("ZIMUKU_ENABLE_MCP", "true").strip().lower() not in {"false", "0", "no", "off"}
STATIC_DIR = Path(os.environ.get("ZIMUKU_STATIC_DIR", "/app/static"))


class ApiPrefixRewriteMiddleware:
    """单容器托管前端静态资源时，将 `/api/*` 前缀透明剥离路由至后端 API，无需额外 Nginx 反代。"""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http":
            path = scope.get("path", "")
            if path == "/api" or path.startswith("/api/"):
                rewritten = path[4:] or "/"
                scope = dict(scope)
                scope["path"] = rewritten
                raw_path = scope.get("raw_path")
                if raw_path is not None:
                    scope["raw_path"] = rewritten.encode("utf-8")
        await self.app(scope, receive, send)


def _get_mcp_session_manager(app: FastAPI) -> Any:
    return app.state.mcp_session_manager


@asynccontextmanager
async def lifespan(app: FastAPI):
    """初始化数据库、定时调度与（可选的）MCP session manager。"""
    logger.info("正在初始化数据库表...")
    try:
        create_db_and_tables()
        logger.info("数据库表初始化成功。")
    except Exception as e:
        logger.error(f"数据库表初始化失败: {e}")

    from .core.scraper.agent import ZimukuAgent
    from .services.scheduler_service import scheduler_service

    scheduler_service.start()

    if ENABLE_MCP:
        session_manager = create_session_manager()
        app.state.mcp_session_manager = session_manager
        async with session_manager.run():
            yield
        del app.state.mcp_session_manager
    else:
        yield

    scheduler_service.shutdown()
    await ZimukuAgent.close_shared_clients()
    logger.info("正在关闭应用...")


from .api import media, schedule, search, settings, system, tasks

app = FastAPI(
    title="Zimuku Subtitle Server", description="独立的字幕管理与刮削服务", version="0.1.0", lifespan=lifespan
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
if ENABLE_MCP:
    app.add_middleware(MCPPathRewriteMiddleware, mcp_path=MCP_HTTP_PATH)

_has_static_frontend = (STATIC_DIR / "index.html").is_file()
if _has_static_frontend:
    app.add_middleware(ApiPrefixRewriteMiddleware)


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logger.error(f"全局未捕获异常: {exc}", exc_info=True)
    return JSONResponse(
        status_code=500,
        content={"detail": "内部服务器错误"},
    )


app.include_router(search.router)
app.include_router(settings.router)
app.include_router(schedule.router)
app.include_router(tasks.router)
app.include_router(media.router)
app.include_router(system.router)


async def handle_mcp_request(scope, receive, send):
    manager = _get_mcp_session_manager(scope["app"])
    await MCPHTTPApp(manager, MCP_HTTP_PATH)(scope, receive, send)


if ENABLE_MCP:
    app.mount(MCP_HTTP_PATH, handle_mcp_request)


@app.get("/health", tags=["System"])
async def health_check():
    """健康检查"""
    return {"status": "ok"}


if _has_static_frontend:
    assets_dir = STATIC_DIR / "assets"
    if assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="frontend-assets")

    @app.get("/", include_in_schema=False)
    async def serve_spa_root():
        return FileResponse(STATIC_DIR / "index.html")

    @app.get("/{full_path:path}", include_in_schema=False)
    async def serve_spa_fallback(full_path: str):
        candidate = (STATIC_DIR / full_path).resolve()
        static_root = STATIC_DIR.resolve()
        try:
            candidate.relative_to(static_root)
            if candidate.is_file():
                return FileResponse(candidate)
        except ValueError:
            pass
        return FileResponse(STATIC_DIR / "index.html")
else:

    @app.get("/", include_in_schema=False)
    async def root():
        return {"message": "Welcome to Zimuku Subtitle Server API. Visit /docs for documentation."}
