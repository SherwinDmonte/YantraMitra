"""YantraMitra AI service entry point.

Run from the ai-service/ folder — always ONE worker (embedded ChromaDB must not be
opened by several processes):
    .venv\\Scripts\\python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
"""

import threading
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.api.routes import health, internal
from app.core.config import get_settings
from app.core.errors import register_exception_handlers
from app.core.logging import configure_logging, get_logger
from app.core.middleware import BodySizeLimitMiddleware, RequestLoggingMiddleware
from app.rag.embeddings import embedder
from app.rag.reranker import reranker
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
    if settings.preload_models:
        # Warm the embedding model in the background so startup stays fast;
        # /health reports "loading" until it is ready.
        threading.Thread(target=_warm_models, name="warm-models", daemon=True).start()
    yield
    log.info("AI service shutting down")


def _warm_models() -> None:
    # Embedder first: ingestion needs it. The reranker (~1.1 GB on first download)
    # only matters for retrieval. Failures are logged; requests retry the load.
    for model in (embedder, reranker):
        try:
            model.load()
        except Exception:  # noqa: BLE001
            pass


def create_app() -> FastAPI:
    settings = get_settings()
    configure_logging(settings.log_level)

    app = FastAPI(
        title="YantraMitra AI Service",
        description=(
            "Internal RAG and troubleshooting service. Called only by the YantraMitra "
            "Express backend; every `/internal/*` route requires the `X-Internal-API-Key` header."
        ),
        version="1.0.0",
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
