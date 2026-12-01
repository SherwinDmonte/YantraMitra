"""Hybrid knowledge-base retrieval: dense + BM25 -> RRF -> boosts -> rerank -> threshold.

Pipeline (strategy "hybrid_rerank"):
1. Query understanding  - codes, entities, search / rerank texts (query_builder)
2. Dense retrieval       - BGE query vector -> ChromaDB nearest chunks (filtered)
3. Keyword retrieval     - BM25 over the same filtered chunks
4. Fusion               - Reciprocal Rank Fusion of the two ranked lists
5. Adjustments          - exact error-code / identifier boost, model compatibility
6. Reranking            - cross-encoder over the top fused candidates
7. Threshold            - drop weak evidence; flag "insufficient evidence"

The other strategies stop earlier ("dense", "bm25", "hybrid") and exist so the
stages can be compared on the evaluation set.
"""

import time
from dataclasses import dataclass, field
from datetime import datetime

from app.core.config import get_settings
from app.core.logging import get_logger
from app.rag import filters, fusion, vector_store
from app.rag.bm25_index import bm25_manager
from app.rag.embeddings import embedder
from app.rag.error_codes import metadata_to_codes
from app.rag.query_builder import QueryPlan, build_query
from app.rag.reranker import reranker
from app.schemas.common import (
    EvidenceChunk,
    MachineContext,
    MetadataFilter,
    RetrievalScores,
    SourceMetadata,
    SourceOrigin,
)
from app.schemas.retrieval import RetrievalResponse, RetrievalStats

log = get_logger("retrieval")

# Text sent to the reranker per passage (section heading + chunk text), in chars.
_RERANK_PASSAGE_CHARS = 1200


@dataclass
class Candidate:
    chunk_id: str
    text: str = ""
    metadata: dict = field(default_factory=dict)
    scores: RetrievalScores = field(default_factory=RetrievalScores)
    code_match: bool = False
    dropped: str | None = None  # reason, for debug output

    @property
    def fused(self) -> float:
        return self.scores.rrf_score or 0.0


def _date(value) -> datetime | None:
    """Best-effort ISO date ('2021-05-01', '2021-05-01T10:00:00+00:00'); anything else -> None."""
    if not value or not isinstance(value, str):
        return None
    try:
        return datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
    except ValueError:
        return None


def source_metadata(m: dict) -> SourceMetadata:
    return SourceMetadata(
        origin=SourceOrigin.WEB if m.get("source_type") == "web" else SourceOrigin.KNOWLEDGE_BASE,
        title=(m.get("title") or "Untitled document")[:300],
        document_id=m.get("document_id"),
        url=m.get("source_url"),
        publisher=m.get("publisher"),
        page_start=m.get("page_start"),
        page_end=m.get("page_end"),
        section=(m.get("section") or None) and m["section"][:300],
        revision=m.get("revision"),
        is_official=bool(m.get("is_official")),
        source_class=m.get("source_class"),
        document_date=_date(m.get("document_date")),
        retrieved_at=_date(m.get("retrieved_at")),
    )


def _evidence(c: Candidate) -> EvidenceChunk:
    m = c.metadata
    source = source_metadata(m)
    return EvidenceChunk(
        chunk_id=c.chunk_id,
        text=c.text,
        source=source,
        error_codes=metadata_to_codes(m.get("error_codes")),
        scores=c.scores,
    )


def _debug_row(c: Candidate) -> dict:
    m = c.metadata
    return {
        "chunkId": c.chunk_id,
        "title": m.get("title"),
        "url": m.get("source_url"),
        "pages": [m.get("page_start"), m.get("page_end")],
        "section": m.get("section"),
        "scores": c.scores.model_dump(by_alias=True, exclude_none=True),
        "dropped": c.dropped,
        "preview": c.text[:160],
    }


def retrieve(
    query: str,
    filter_: MetadataFilter | None,
    *,
    machine: MachineContext | None = None,
    error_codes: list[str] | None = None,
    strategy: str = "hybrid_rerank",
    top_k: int | None = None,
    debug: bool = False,
    web_documents: list | None = None,
    include_kb: bool = True,
) -> RetrievalResponse:
    """Rank evidence for a query.

    `web_documents` (verified WebDocuments from app.web.discovery, or a Future that
    resolves to them, so the web search can run in parallel) are scored in
    memory and fused with the knowledge-base lists; `include_kb=False` ranks web
    evidence only (then `filter_` may be None).
    """
    settings = get_settings()
    top_k = top_k or settings.final_top_k
    timings: dict[str, float] = {}
    started = time.perf_counter()
    include_kb = include_kb and filter_ is not None
    web_documents = web_documents or []

    def lap(name: str, since: float) -> float:
        now = time.perf_counter()
        timings[name] = round((now - since) * 1000, 1)
        return now

    # 1. Query understanding ------------------------------------------------------
    t = time.perf_counter()
    codes = [c for c in (error_codes or []) if c.strip()]
    known_makers = (
        bm25_manager.known_values(filter_.user_id, "manufacturer") if include_kb else set()
    )
    known_models = bm25_manager.known_values(filter_.user_id, "model") if include_kb else set()
    plan: QueryPlan = build_query(query, machine, codes, known_makers, known_models)
    target_maker = plan.entities.manufacturer
    target_model = plan.entities.model
    t = lap("query_ms", t)

    stats = RetrievalStats(strategy=strategy)
    candidates: dict[str, Candidate] = {}

    def candidate(cid: str) -> Candidate:
        return candidates.setdefault(cid, Candidate(cid))

    ranked_lists: list[list[str]] = []

    def add_list(pairs: list[tuple[str, float]], kind: str) -> None:
        for cid, (rank, score) in fusion.ranks(pairs).items():
            if kind == "dense":
                candidate(cid).scores.dense_rank = rank
                candidate(cid).scores.dense_score = round(score, 4)
            else:
                candidate(cid).scores.bm25_rank = rank
                candidate(cid).scores.bm25_score = round(score, 4)
        ranked_lists.append([cid for cid, _ in pairs])

    vector = None
    if strategy != "bm25":
        vector = embedder.embed([plan.search_text], "query")[0]

    # 2. Dense retrieval ---------------------------------------------------------
    if strategy != "bm25" and include_kb:
        dense = vector_store.query_similar(
            vector, filters.chroma_where(filter_), settings.dense_top_k
        )
        add_list(dense, "dense")
        stats.dense_candidates = len(dense)
        t = lap("dense_ms", t)

    # 3. Keyword retrieval -------------------------------------------------------
    if strategy != "dense" and include_kb:
        bm25 = bm25_manager.search(
            filter_.user_id,
            plan.search_text,
            top_k=settings.bm25_top_k,
            where=filters.predicate(filter_),
            error_codes=plan.error_codes,
        )
        add_list(bm25, "bm25")
        stats.bm25_candidates = len(bm25)
        t = lap("bm25_ms", t)

    # 3b. Web evidence: scored in memory, fused as two more ranked lists -----------
    # Runs after the knowledge-base stages so a web search started in parallel (a Future)
    # has had the most time to finish.
    web_store: dict[str, tuple[str, dict]] = {}
    if hasattr(web_documents, "result"):
        web_documents = web_documents.result() or []
    stats.web_documents = len(web_documents)
    if web_documents:
        from app.web import web_index

        index = web_index.build(
            web_documents,
            plan.search_text,
            vector,
            plan.error_codes,
            plan.entities.manufacturer or "",
            plan.entities.model or "",
            top_k=max(settings.dense_top_k, settings.bm25_top_k),
        )
        web_store = index.store
        if strategy != "bm25":
            add_list(index.dense, "dense")
        if strategy != "dense":
            add_list(index.bm25, "bm25")
        stats.web_candidates = len({cid for cid, _ in index.dense} | {cid for cid, _ in index.bm25})
        t = lap("web_ms", t)

    # 4. Fusion (a single list "fuses" to its own rank order) ---------------------
    for cid, score in fusion.rrf(ranked_lists, settings.rrf_k).items():
        candidates[cid].scores.rrf_score = round(score, 6)
    stats.fused_candidates = len(candidates)

    # 5. Load text/metadata and apply boosts + compatibility ----------------------
    stored = vector_store.get_by_ids([cid for cid in candidates if cid not in web_store])
    stored.update(web_store)
    boost = 1.0 / (settings.rrf_k + 1)  # worth one extra first-place vote
    for cid, c in list(candidates.items()):
        if cid not in stored:  # deleted between search and fetch
            del candidates[cid]
            continue
        c.text, c.metadata = stored[cid]
        c.code_match = fusion.has_error_code(c.text, c.metadata, plan.error_codes)
        ident_match = fusion.has_identifier(c.text, plan.entities.identifiers)
        c.scores.exact_match = c.code_match or ident_match
        c.scores.compatibility = fusion.compatibility(c.metadata, target_maker, target_model)
        if c.metadata.get("source_type") == "web":
            c.scores.trust = c.metadata.get("trust", 1.0)
        adjusted = c.fused + (boost if c.code_match else 0) + (boost / 2 if ident_match else 0)
        c.scores.rrf_score = round(adjusted * c.scores.compatibility * (c.scores.trust or 1.0), 6)
    ordered = sorted(candidates.values(), key=lambda c: c.fused, reverse=True)
    t = lap("fusion_ms", t)

    # 6. Reranking -----------------------------------------------------------------
    reranked = False
    if strategy == "hybrid_rerank" and ordered:
        pool = ordered[: settings.rerank_top_n]
        passages = [
            f"{c.metadata.get('section') or ''}\n{c.text}".strip()[:_RERANK_PASSAGE_CHARS]
            for c in pool
        ]
        try:
            probabilities = reranker.score(plan.search_text, passages)
            reranked = True
        except Exception:  # noqa: BLE001 - fall back to fused order rather than fail
            log.exception("Reranker unavailable; returning fused order")
            probabilities = []
        if reranked:
            for c, p in zip(pool, probabilities, strict=True):
                c.scores.rerank_score = round(p, 4)
                bonus = settings.code_match_bonus if c.code_match else 0.0
                weight = c.scores.compatibility * (c.scores.trust or 1.0)
                c.scores.final_score = round(min(1.0, p * weight + bonus), 4)
            for c in ordered[settings.rerank_top_n :]:
                c.dropped = "below rerank cut-off"
            pool.sort(key=lambda c: c.scores.final_score, reverse=True)
            ordered = pool
            stats.reranked = len(pool)
        t = lap("rerank_ms", t)

    if not reranked:
        for c in ordered:
            c.scores.final_score = c.scores.rrf_score

    # 7. Thresholds ------------------------------------------------------------------
    # a) dense-similarity floor (any strategy with dense scores; exact matches exempt)
    # b) per-chunk relevance floor and c) minimum best score - reranker probabilities only
    results: list[Candidate] = []
    for c in ordered:
        if c.dropped:
            continue
        dense = c.scores.dense_score
        if dense is not None and dense < settings.min_dense_similarity and not c.code_match:
            c.dropped = "below dense similarity floor"
        elif reranked and c.scores.final_score < settings.relevance_threshold:
            c.dropped = "below relevance threshold"
        elif len(results) >= top_k:
            c.dropped = "beyond top_k"
        else:
            results.append(c)
    if reranked and results and results[0].scores.final_score < settings.min_top_score:
        for c in results:
            c.dropped = "best evidence below minimum top score"
        results = []

    stats.reranker_used = reranked
    stats.returned = len(results)
    stats.insufficient_evidence = not results
    stats.latency_ms = round((time.perf_counter() - started) * 1000, 1)

    debug_info = None
    if debug:
        debug_info = {
            "plan": plan.as_dict(),
            "filters": filters.chroma_where(filter_) if include_kb else None,
            "timings": timings,
            "settings": {
                "rrfK": settings.rrf_k,
                "denseTopK": settings.dense_top_k,
                "bm25TopK": settings.bm25_top_k,
                "rerankTopN": settings.rerank_top_n,
                "relevanceThreshold": settings.relevance_threshold,
                "minTopScore": settings.min_top_score,
                "minDenseSimilarity": settings.min_dense_similarity,
                "codeMatchBonus": settings.code_match_bonus,
            },
            "candidates": [
                _debug_row(c)
                for c in sorted(
                    candidates.values(),
                    key=lambda c: (c.scores.final_score or 0, c.fused),
                    reverse=True,
                )
            ],
        }

    log.info(
        "retrieve strategy=%s dense=%d bm25=%d fused=%d returned=%d reranked=%s %.0f ms",
        strategy,
        stats.dense_candidates,
        stats.bm25_candidates,
        stats.fused_candidates,
        stats.returned,
        reranked,
        stats.latency_ms,
    )
    return RetrievalResponse(
        query=query, chunks=[_evidence(c) for c in results], stats=stats, debug=debug_info
    )
