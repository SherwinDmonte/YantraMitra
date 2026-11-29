"""Temporary, in-memory index over web chunks for one request.

Web content is never written to ChromaDB (provenance stays with the request, and
the knowledge base only holds documents the user chose to add). The chunks are
scored the same way as knowledge-base chunks so they can be fused with them:

- BM25 over all web chunks (same tokenizer as the knowledge base)
- BGE dense similarity, computed only for promising chunks (the BM25 top-N plus any
  chunk with the requested error code) - a 300-page web PDF stays fast
- embeddings are cached in memory by text hash, so repeat questions are cheap
"""

import hashlib
import threading
from collections import OrderedDict
from dataclasses import dataclass

from rank_bm25 import BM25Okapi

from app.rag.embeddings import embedder
from app.rag.error_codes import codes_to_metadata
from app.rag.fusion import has_error_code
from app.rag.tokenizer import query_tokens, tokenize
from app.web.discovery import WebDocument

_EMBED_CANDIDATES = 40  # web chunks embedded per request
_CACHE_SIZE = 5000

_vectors: "OrderedDict[str, list[float]]" = OrderedDict()
_vectors_lock = threading.Lock()


@dataclass
class WebIndex:
    store: dict[str, tuple[str, dict]]  # chunk_id -> (text, metadata)
    dense: list[tuple[str, float]]  # best first
    bm25: list[tuple[str, float]]


def _doc_key(url: str) -> str:
    return hashlib.sha256(url.encode()).hexdigest()[:12]


def _embed_cached(texts: list[str]) -> list[list[float]]:
    keys = [hashlib.sha256(t.encode()).hexdigest() for t in texts]
    with _vectors_lock:
        missing = [i for i, k in enumerate(keys) if k not in _vectors]
    if missing:
        fresh = embedder.embed([texts[i] for i in missing], "passage")
        with _vectors_lock:
            for i, vector in zip(missing, fresh, strict=True):
                _vectors[keys[i]] = vector
            while len(_vectors) > _CACHE_SIZE:
                _vectors.popitem(last=False)
    with _vectors_lock:
        return [_vectors[k] for k in keys]


def _metadata(doc: WebDocument, chunk, manufacturer: str, model: str) -> dict:
    return {
        "document_id": None,
        "title": doc.title,
        "source_type": "web",
        "source_url": doc.url,
        "publisher": doc.source.domain,
        "source_class": doc.source.category,
        "trust": doc.source.trust,
        "is_official": doc.source.is_official,
        "page_start": chunk.page_start,
        "page_end": chunk.page_end,
        "section": chunk.section,
        "error_codes": codes_to_metadata(chunk.error_codes),
        "document_date": doc.extracted.document_date,
        "retrieved_at": doc.retrieved_at,
        # Verified against the target machine in web.compat.
        "manufacturer": manufacturer,
        "model": model,
    }


def build(
    documents: list[WebDocument],
    query: str,
    query_vector: list[float] | None,
    error_codes: list[str],
    manufacturer: str,
    model: str,
    top_k: int = 30,
) -> WebIndex:
    store: dict[str, tuple[str, dict]] = {}
    ids: list[str] = []
    corpus: list[list[str]] = []
    for doc in documents:
        key = _doc_key(doc.url)
        for chunk in doc.extracted.chunks:
            cid = f"web:{key}:{chunk.index}"
            meta = _metadata(doc, chunk, manufacturer, model)
            store[cid] = (chunk.text, meta)
            ids.append(cid)
            corpus.append(tokenize(f"{chunk.section or ''}\n{chunk.text}"))
    if not ids:
        return WebIndex(store, [], [])

    # BM25 over every web chunk.
    tokens = query_tokens(query, error_codes)
    scores = BM25Okapi(corpus).get_scores(tokens) if tokens else [0.0] * len(ids)
    bm25 = sorted(
        ((cid, float(s)) for cid, s in zip(ids, scores, strict=True) if s > 0),
        key=lambda p: p[1],
        reverse=True,
    )

    dense: list[tuple[str, float]] = []
    if query_vector is not None:
        chosen = [cid for cid, _ in bm25[:_EMBED_CANDIDATES]]
        chosen += [
            cid
            for cid in ids
            if cid not in chosen and has_error_code(store[cid][0], store[cid][1], error_codes)
        ]
        if len(ids) <= _EMBED_CANDIDATES:  # small pages: embed everything
            chosen = ids
        texts = [
            f"{store[c][1]['title']} > {store[c][1].get('section') or ''}\n{store[c][0]}"
            for c in chosen
        ]
        vectors = _embed_cached(texts)
        dense = sorted(
            (
                (cid, round(sum(a * b for a, b in zip(v, query_vector, strict=True)), 6))
                for cid, v in zip(chosen, vectors, strict=True)
            ),
            key=lambda p: p[1],
            reverse=True,
        )
    return WebIndex(store, dense[:top_k], bm25[:top_k])
