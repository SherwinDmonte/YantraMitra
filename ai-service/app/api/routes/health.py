from datetime import UTC, datetime

from fastapi import APIRouter

from app.core.config import get_settings
from app.rag.vector_store import get_collection

router = APIRouter(tags=["health"])


@router.get("/health")
def health() -> dict:
    """Liveness check. Phase 5 extends this with model, BM25 and API-key status."""
    settings = get_settings()
    try:
        collection = get_collection()
        chroma = {"status": "ok", "collection": collection.name, "chunks": collection.count()}
    except Exception as exc:  # noqa: BLE001 - report any storage failure in the health payload
        chroma = {"status": "error", "detail": str(exc)}

    return {
        "success": True,
        "service": "yantramitra-ai-service",
        "status": "ok" if chroma["status"] == "ok" else "degraded",
        "chromadb": chroma,
        "chroma_persist_dir": str(settings.chroma_persist_dir),
        "timestamp": datetime.now(UTC).isoformat(),
    }
