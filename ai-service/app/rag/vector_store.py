"""ChromaDB access layer.

ChromaDB runs *embedded* inside the FastAPI process (PersistentClient) and stores
its data on disk in CHROMA_PERSIST_DIR. Only one process may open the store, so
the service must run with a single Uvicorn worker.

Embeddings are always produced by our own BGE model and passed in explicitly;
ChromaDB's built-in default embedding function is never used.

Chunk ids are deterministic: "<document_id>:<chunk_index>".
"""

import threading
from functools import lru_cache

import chromadb
from chromadb.config import Settings as ChromaSettings

from app.core.config import get_settings

# Serialise writes from the ingestion worker and request threads.
write_lock = threading.Lock()
_GET_PAGE = 2000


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


def chunk_id(document_id: str, index: int) -> str:
    return f"{document_id}:{index}"


def upsert_chunks(
    ids: list[str],
    texts: list[str],
    embeddings: list[list[float]],
    metadatas: list[dict],
) -> None:
    collection = get_collection()
    with write_lock:
        for start in range(0, len(ids), 500):
            end = start + 500
            collection.upsert(
                ids=ids[start:end],
                documents=texts[start:end],
                embeddings=embeddings[start:end],
                metadatas=metadatas[start:end],
            )


def delete_document_chunks(document_id: str, user_id: str) -> int:
    """Delete every chunk of a document (scoped to its owner). Returns the number removed."""
    collection = get_collection()
    where = {"$and": [{"document_id": document_id}, {"user_id": user_id}]}
    with write_lock:
        existing = collection.get(where=where, include=[])
        if existing["ids"]:
            collection.delete(ids=existing["ids"])
    return len(existing["ids"])


def count_chunks(where: dict | None = None) -> int:
    collection = get_collection()
    if not where:
        return collection.count()
    return len(collection.get(where=where, include=[])["ids"])


def query_similar(embedding: list[float], where: dict, top_k: int) -> list[tuple[str, float]]:
    """Nearest chunks to a query vector as (chunk_id, similarity), best first.

    The collection uses cosine distance (0 = identical, 2 = opposite); similarity is
    1 - distance, so it is in [-1, 1] and higher is better.
    """
    collection = get_collection()
    result = collection.query(
        query_embeddings=[embedding], n_results=top_k, where=where, include=["distances"]
    )
    ids = result["ids"][0] if result["ids"] else []
    distances = result["distances"][0] if result.get("distances") else []
    return [(cid, round(1.0 - float(d), 6)) for cid, d in zip(ids, distances, strict=True)]


def get_by_ids(ids: list[str]) -> dict[str, tuple[str, dict]]:
    """chunk_id -> (text, metadata) for the given ids (missing ids are skipped)."""
    if not ids:
        return {}
    data = get_collection().get(ids=ids, include=["documents", "metadatas"])
    return {
        cid: (text or "", meta or {})
        for cid, text, meta in zip(data["ids"], data["documents"], data["metadatas"], strict=True)
    }


def get_chunks(where: dict, include_text: bool = True) -> dict:
    """All chunks matching `where` (paged internally). Returns ids, documents, metadatas."""
    collection = get_collection()
    include = ["documents", "metadatas"] if include_text else ["metadatas"]
    result = {"ids": [], "documents": [], "metadatas": []}
    offset = 0
    while True:
        page = collection.get(where=where, include=include, limit=_GET_PAGE, offset=offset)
        result["ids"].extend(page["ids"])
        result["metadatas"].extend(page["metadatas"] or [])
        if include_text:
            result["documents"].extend(page["documents"] or [])
        if len(page["ids"]) < _GET_PAGE:
            return result
        offset += _GET_PAGE
