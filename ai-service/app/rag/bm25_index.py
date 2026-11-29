"""BM25 keyword index (rank_bm25), kept separate from ChromaDB.

ChromaDB is the single source of truth for chunk text and metadata; this module
builds BM25Okapi indexes from it.

- One index per user (users only ever search their own documents), built lazily
  on first use and cached in memory.
- Ingest / delete / re-index mark that user's index stale; it is rebuilt on the next
  search. Rebuilding from ChromaDB is cheap at local-project scale.
- A snapshot is pickled to BM25_CACHE_DIR so a restart can reuse it; the snapshot
  is only trusted if the user's chunk ids still match exactly.
"""

import hashlib
import pickle
import threading
import time
from collections.abc import Callable
from dataclasses import dataclass

from rank_bm25 import BM25Okapi

from app.core.config import get_settings
from app.core.logging import get_logger
from app.rag import vector_store
from app.rag.tokenizer import TOKENIZER_VERSION, query_tokens, tokenize

log = get_logger("bm25")


def _dict_predicate(where: dict) -> Callable[[dict], bool]:
    return lambda meta: all(meta.get(k) == v for k, v in where.items())


@dataclass
class UserIndex:
    ids: list[str]
    metadatas: list[dict]
    tokens: list[list[str]]
    bm25: BM25Okapi | None  # None when the user has no chunks
    fingerprint: str
    built_at: float


def _fingerprint(ids: list[str]) -> str:
    # The tokenizer version is part of the fingerprint so snapshots tokenised by an
    # older tokenize() are rebuilt rather than reused.
    payload = f"tok{TOKENIZER_VERSION}\n" + "\n".join(sorted(ids))
    return hashlib.sha256(payload.encode()).hexdigest()[:16]


def _snapshot_path(user_id: str):
    safe = hashlib.sha256(user_id.encode()).hexdigest()[:24]
    return get_settings().bm25_cache_dir / f"{safe}.pkl"


class BM25IndexManager:
    def __init__(self) -> None:
        self._indexes: dict[str, UserIndex] = {}
        self._stale: set[str] = set()
        self._lock = threading.Lock()

    def invalidate(self, user_id: str) -> None:
        with self._lock:
            self._stale.add(user_id)

    def get(self, user_id: str) -> UserIndex:
        with self._lock:
            index = self._indexes.get(user_id)
            if index is not None and user_id not in self._stale:
                return index
            index = self._build(user_id)
            self._indexes[user_id] = index
            self._stale.discard(user_id)
            return index

    def _build(self, user_id: str) -> UserIndex:
        start = time.perf_counter()
        data = vector_store.get_chunks({"user_id": user_id})
        ids = data["ids"]
        fingerprint = _fingerprint(ids)

        cached = self._load_snapshot(user_id, fingerprint)
        if cached is not None:
            return cached

        metadatas = data["metadatas"]
        tokens = [
            tokenize(f"{(m or {}).get('section') or ''}\n{text}")
            for text, m in zip(data["documents"], metadatas, strict=True)
        ]
        bm25 = BM25Okapi(tokens) if tokens else None
        index = UserIndex(ids, metadatas, tokens, bm25, fingerprint, time.time())
        self._save_snapshot(user_id, index)
        log.info(
            "Built BM25 index for user %s: %d chunks in %.0f ms",
            user_id[-6:],
            len(ids),
            (time.perf_counter() - start) * 1000,
        )
        return index

    def _load_snapshot(self, user_id: str, fingerprint: str) -> UserIndex | None:
        path = _snapshot_path(user_id)
        try:
            with path.open("rb") as fh:
                index: UserIndex = pickle.load(fh)  # our own file, written below
            if index.fingerprint == fingerprint:
                return index
        except (OSError, pickle.UnpicklingError, AttributeError, EOFError):
            pass
        return None

    def _save_snapshot(self, user_id: str, index: UserIndex) -> None:
        try:
            path = _snapshot_path(user_id)
            path.parent.mkdir(parents=True, exist_ok=True)
            tmp = path.with_suffix(".tmp")
            with tmp.open("wb") as fh:
                pickle.dump(index, fh, protocol=pickle.HIGHEST_PROTOCOL)
            tmp.replace(path)
        except OSError:
            log.warning("Could not write BM25 snapshot for user %s", user_id[-6:])

    def search(
        self,
        user_id: str,
        query: str,
        top_k: int = 30,
        where: dict | Callable[[dict], bool] | None = None,
        error_codes: list[str] | None = None,
    ) -> list[tuple[str, float]]:
        """Return (chunk_id, score) pairs, best first.

        `where` is either a dict of exact metadata values or a predicate on a chunk's
        metadata (see app.rag.filters). The corpus is restricted *before* scoring, so
        only matching chunks are scored. Ids equal ChromaDB ids, so lists fuse directly.
        """
        index = self.get(user_id)
        if index.bm25 is None:
            return []
        tokens = query_tokens(query, error_codes)
        if not tokens:
            return []
        if where is None:
            candidates = list(range(len(index.ids)))
        else:
            keep = where if callable(where) else _dict_predicate(where)
            candidates = [i for i, meta in enumerate(index.metadatas) if keep(meta or {})]
        if not candidates:
            return []
        # IDF statistics stay those of the user's whole corpus; only scoring is restricted.
        scores = index.bm25.get_batch_scores(tokens, candidates)
        ranked = [
            (index.ids[i], float(score))
            for i, score in zip(candidates, scores, strict=True)
            if score > 0
        ]
        ranked.sort(key=lambda pair: pair[1], reverse=True)
        return ranked[:top_k]

    def known_values(self, user_id: str, field: str) -> set[str]:
        """Distinct values of a metadata field in the user's chunks (e.g. their manufacturers)."""
        return {m[field] for m in self.get(user_id).metadatas if m and m.get(field)}

    def status(self) -> dict:
        with self._lock:
            return {
                "status": "ready",
                "users_indexed": len(self._indexes),
                "chunks_indexed": sum(len(i.ids) for i in self._indexes.values()),
                "stale_users": len(self._stale),
            }


bm25_manager = BM25IndexManager()
