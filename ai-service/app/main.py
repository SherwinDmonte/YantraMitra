"""YantraMitra AI service entry point.

Run from the ai-service/ folder — always ONE worker (embedded ChromaDB must not be
opened by several processes):
    .venv\\Scripts\\python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
"""

from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.api.routes import health, internal
from app.core.config import get_settings
from app.core.errors import register_exception_handlers
from app.core.logging import configure_logging, get_logger
from app.core.middleware import BodySizeLimitMiddleware, RequestLoggingMiddleware
from app.rag.vector_store import get_collection

log = get_logger("main")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    # Open the embedded ChromaDB store once, at startup.
    collection = get_collection()
    log.info(
        "AI service ready | ChromaDB '%s' (%d chunks) | Gemini model %s (%s) | Tavily %s",
        collection.name,
        collection.count(),
        settings.gemini_model,
        "key set" if settings.gemini_configured else "NO KEY",
        "key set" if settings.tavily_configured else "not configured",
    )
    yield
    log.info("AI service shutting down")


def create_app() -> FastAPI:
    settings = get_settings()
    configure_logging(settings.log_level)

    app = FastAPI(
        title="YantraMitra AI Service",
        description=(
            "Internal RAG and troubleshooting service. Called only by the YantraMitra "
            "Express backend; every `/internal/*` route requires the `X-Internal-API-Key` header."
        ),
        version="0.1.0",
        lifespan=lifespan,
    )

    # No CORS middleware on purpose: browsers never call this service directly.
    app.add_middleware(BodySizeLimitMiddleware, max_bytes=settings.max_request_bytes)
    app.add_middleware(RequestLoggingMiddleware)
    register_exception_handlers(app)

    app.include_router(health.router)
    app.include_router(internal.router)
    return app


app = create_app()
