"""Public liveness endpoint (no secrets, no external calls).

The service only listens on 127.0.0.1, so this is reachable from this computer only.
"""

from datetime import UTC, datetime

from fastapi import APIRouter

from app.core.config import get_settings
from app.rag.vector_store import get_collection

router = APIRouter(tags=["health"])


@router.get("/health", summary="Liveness and component status")
def health() -> dict:
    settings = get_settings()
    try:
        collection = get_collection()
        chroma = {"status": "ok", "collection": collection.name, "chunks": collection.count()}
    except Exception as exc:  # noqa: BLE001 - report any storage failure in the health payload
        chroma = {"status": "error", "detail": str(exc)}

    return {
        "success": True,
        "service": "yantramitra-ai-service",
        "version": "0.1.0",
        "status": "ok" if chroma["status"] == "ok" else "degraded",
        "components": {
            "chromadb": chroma,
            # Implemented in later phases; reported so the status page is honest.
            "bm25_index": {"status": "not_built", "phase": 6},
            "embedding_model": {
                "status": "not_loaded",
                "model": settings.embedding_model,
                "phase": 6,
            },
            "reranker_model": {
                "status": "not_loaded",
                "model": settings.reranker_model,
                "phase": 7,
            },
            "gemini": {"configured": settings.gemini_configured, "model": settings.gemini_model},
            "tavily": {"configured": settings.tavily_configured},
        },
        "timestamp": datetime.now(UTC).isoformat(),
    }
