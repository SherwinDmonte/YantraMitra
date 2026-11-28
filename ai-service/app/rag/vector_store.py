"""ChromaDB access layer.

ChromaDB runs *embedded* inside the FastAPI process (PersistentClient) and stores
its data on disk in CHROMA_PERSIST_DIR. Only one process may open the store, so
the service must run with a single Uvicorn worker.

Embeddings are always produced by our own BGE model (Phase 6) and passed in
explicitly; ChromaDB's built-in default embedding function is never used.
"""

from functools import lru_cache

import chromadb
from chromadb.config import Settings as ChromaSettings

from app.core.config import get_settings


@lru_cache
def get_chroma_client() -> chromadb.ClientAPI:
    settings = get_settings()
    settings.chroma_persist_dir.mkdir(parents=True, exist_ok=True)
    return chromadb.PersistentClient(
        path=str(settings.chroma_persist_dir),
        settings=ChromaSettings(anonymized_telemetry=False),
    )


def get_collection(name: str | None = None):
    """Return (creating if needed) the chunk collection, using cosine distance."""
    settings = get_settings()
    return get_chroma_client().get_or_create_collection(
        name=name or settings.chroma_collection,
        embedding_function=None,
        metadata={"hnsw:space": "cosine"},
    )
