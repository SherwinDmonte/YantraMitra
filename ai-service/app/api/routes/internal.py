"""Internal endpoints called only by the Express backend.

Every route here requires the X-Internal-API-Key header. Request bodies are
validated against the Pydantic contracts (unknown fields are rejected).
"""

from fastapi import APIRouter, Depends, Path, Query

from app.core.config import get_settings
from app.core.errors import ServiceError
from app.core.security import require_internal_key
from app.rag import vector_store
from app.rag.embeddings import embedder
from app.rag.reranker import reranker
from app.schemas.common import ErrorResponse
from app.schemas.generation import GenerateRequest, GenerateResponse, ReportRequest, ReportResponse
from app.schemas.ingestion import (
    DeleteDocumentResponse,
    IngestionStatus,
    IngestRequest,
    IngestResponse,
)
from app.schemas.retrieval import (
    EmbedRequest,
    EmbedResponse,
    HybridRetrievalRequest,
    KnowledgeBaseRetrievalRequest,
    RerankRequest,
    RerankResponse,
    RerankResult,
    RetrievalResponse,
)
from app.schemas.web import WebSearchRequest, WebSearchResponse
from app.services import chat as chat_service
from app.services import gemini, retrieval
from app.services import report as report_service
from app.services.ingestion import ingestion_service
from app.web import cache as web_cache
from app.web import discovery

_ERRORS = {
    401: {"model": ErrorResponse, "description": "Missing or invalid internal API key"},
    422: {"model": ErrorResponse, "description": "Request validation failed"},
    501: {"model": ErrorResponse, "description": "Not implemented yet"},
}

router = APIRouter(
    prefix="/internal", dependencies=[Depends(require_internal_key)], responses=_ERRORS
)


@router.get("/status", tags=["status"], summary="Authenticated status incl. Gemini connectivity")
def status(refresh: bool = Query(default=False, description="Bypass the 5-minute cache")) -> dict:
    settings = get_settings()
    return {
        "success": True,
        "authenticated": True,
        "gemini": gemini.check_status(force=refresh),
        "tavily": {"configured": settings.tavily_configured},
    }


# ---------------------------------------------------------------- knowledge base (Phase 6)


@router.post("/ingest", tags=["documents"], response_model=IngestResponse, status_code=202)
def ingest(body: IngestRequest) -> IngestResponse:
    """Queue a PDF for processing. Status updates are pushed to Express as they happen."""
    job = ingestion_service.submit(body)
    return IngestResponse(
        document_id=job.document_id,
        status=IngestionStatus.QUEUED,
        message="Document queued for processing",
    )


@router.get("/documents/{document_id}/status", tags=["documents"])
def document_status(document_id: str = Path(min_length=1, max_length=64)) -> dict:
    """Polling fallback for the ingestion status (jobs since the last service start)."""
    job = ingestion_service.status(document_id)
    if job is None:
        raise ServiceError(404, "job_not_found", "No processing job for this document")
    return {"success": True, "job": job.as_dict()}


@router.delete(
    "/documents/{document_id}", tags=["documents"], response_model=DeleteDocumentResponse
)
def delete_document(
    document_id: str = Path(min_length=1, max_length=64),
    user_id: str = Query(min_length=1, max_length=64, alias="userId"),
) -> DeleteDocumentResponse:
    """Remove every ChromaDB chunk of the document and refresh that user's BM25 index."""
    deleted = ingestion_service.delete(document_id, user_id)
    return DeleteDocumentResponse(document_id=document_id, deleted_chunks=deleted)


@router.post("/embed", tags=["retrieval"], response_model=EmbedResponse)
def embed(body: EmbedRequest) -> EmbedResponse:
    vectors = embedder.embed(body.texts, body.input_type)
    return EmbedResponse(model=embedder.model_name, dimension=len(vectors[0]), embeddings=vectors)


@router.get("/debug/chunks", tags=["documents"], summary="Inspect stored chunks (debugging)")
def inspect_chunks(
    user_id: str = Query(min_length=1, max_length=64, alias="userId"),
    document_id: str | None = Query(default=None, max_length=64, alias="documentId"),
    limit: int = Query(default=20, ge=1, le=200),
) -> dict:
    """ChromaDB has no dashboard, so this shows what was stored for a user/document."""
    where = {"user_id": user_id}
    if document_id:
        where = {"$and": [where, {"document_id": document_id}]}
    data = vector_store.get_chunks(where)
    order = sorted(
        range(len(data["ids"])),
        key=lambda i: (
            data["metadatas"][i].get("document_id"),
            data["metadatas"][i].get("chunk_index", 0),
        ),
    )
    return {
        "success": True,
        "total": len(data["ids"]),
        "chunks": [
            {"id": data["ids"][i], "metadata": data["metadatas"][i], "text": data["documents"][i]}
            for i in order[:limit]
        ],
    }


# ---------------------------------------------------------------- retrieval (Phase 7)


@router.post(
    "/retrieve/kb",
    tags=["retrieval"],
    response_model=RetrievalResponse,
    response_model_exclude_none=True,
    summary="Knowledge-base retrieval with a selectable strategy",
)
def retrieve_kb(body: KnowledgeBaseRetrievalRequest) -> RetrievalResponse:
    """`strategy`: dense | bm25 | hybrid | hybrid_rerank (default). Used for evaluation."""
    return retrieval.retrieve(
        body.query,
        body.filters,
        error_codes=body.error_codes,
        strategy=body.strategy,
        top_k=body.top_k,
        debug=body.debug,
    )


@router.post(
    "/retrieve/hybrid",
    tags=["retrieval"],
    response_model=RetrievalResponse,
    response_model_exclude_none=True,
    summary="Full hybrid retrieval for a troubleshooting request",
)
def retrieve_hybrid(body: HybridRetrievalRequest) -> RetrievalResponse:
    """Dense + BM25 + RRF + exact-match boost + compatibility + rerank + threshold.

    With `includeWeb` (requires `machine`), verified live web documents are fused with
    the knowledge base. If web search is unavailable the knowledge base is still used
    and `stats.webStatus` says why.
    """
    web_docs, web_status, web_info = [], None, None
    if body.include_web:
        if body.machine is None:
            raise ServiceError(422, "machine_required", "includeWeb needs the machine context")
        web_docs, web_status, web_info = _discover_safely(
            body.machine, body.error_code, body.query, max_queries=3, max_results=5
        )
    response = retrieval.retrieve(
        body.query,
        body.filters,
        machine=body.machine,
        error_codes=[body.error_code] if body.error_code else [],
        top_k=body.top_k,
        debug=body.debug,
        web_documents=web_docs,
    )
    response.stats.web_status = web_status
    response.stats.web_documents = len(web_docs)
    if body.debug and web_info is not None and response.debug is not None:
        response.debug["web"] = web_info
    return response


def _discover_safely(machine, error_code, problem, max_queries, max_results):
    """(documents, status, debug info) - never raises, so the knowledge base still answers."""
    try:
        found = discovery.discover(machine, error_code, problem, max_queries, max_results)
    except ServiceError as exc:
        status = "not_configured" if exc.code == "tavily_not_configured" else "unavailable"
        return [], status, {"error": exc.code}
    status = "budget_exhausted" if found.budget_exhausted and not found.documents else "ok"
    info = {
        "queries": found.queries,
        "searchesMade": found.searches_made,
        "searchesCached": found.searches_cached,
        "accepted": [d.url for d in found.documents],
        "rejected": found.rejected,
    }
    return found.documents, status, info


@router.post("/rerank", tags=["retrieval"], response_model=RerankResponse)
def rerank(body: RerankRequest) -> RerankResponse:
    """Score arbitrary passages against a query with the cross-encoder (e.g. web results)."""
    try:
        scores = reranker.score(body.query, [p.text for p in body.passages])
    except Exception as exc:  # model download / load failure
        raise ServiceError(
            503, "reranker_unavailable", "The reranker model is not available"
        ) from exc
    order = sorted(range(len(scores)), key=lambda i: scores[i], reverse=True)[: body.top_n]
    return RerankResponse(
        model=reranker.model_name,
        results=[
            RerankResult(id=body.passages[i].id, score=scores[i], rank=rank)
            for rank, i in enumerate(order, start=1)
        ],
    )


# ---------------------------------------------------------------- web (Phase 8)


@router.post(
    "/search/web",
    tags=["web"],
    response_model=WebSearchResponse,
    response_model_exclude_none=True,
    summary="Discover, verify and rank live web documentation for a machine",
)
def search_web(body: WebSearchRequest) -> WebSearchResponse:
    """Tavily search (cached, budgeted) -> robots-respecting fetch -> extraction ->
    model verification -> in-memory hybrid ranking. Nothing is stored in ChromaDB."""
    settings = get_settings()
    found = discovery.discover(
        body.machine, body.error_code, body.problem, body.max_queries, body.max_results
    )
    query = (
        " ".join(p for p in (body.error_code, body.problem) if p and p.strip())
        or f"{body.machine.manufacturer} {body.machine.model} troubleshooting"
    )
    ranked = retrieval.retrieve(
        query if len(query) >= 2 else "troubleshooting",
        None,
        machine=body.machine,
        error_codes=[body.error_code] if body.error_code else [],
        top_k=body.top_k,
        debug=body.debug,
        web_documents=found.documents,
        include_kb=False,
    )
    sources = [
        retrieval.source_metadata(
            {
                "source_type": "web",
                "title": d.title,
                "source_url": d.url,
                "publisher": d.source.domain,
                "source_class": d.source.category,
                "is_official": d.source.is_official,
                "document_date": d.extracted.document_date,
                "retrieved_at": d.retrieved_at,
            }
        )
        for d in found.documents
    ]
    debug = None
    if body.debug:
        debug = {**(ranked.debug or {}), "searchesCached": found.searches_cached}
    return WebSearchResponse(
        queries=found.queries,
        chunks=ranked.chunks,
        sources=sources,
        rejected_sources=len(found.rejected),
        rejected=found.rejected,
        cached=found.searches_made == 0 and not found.budget_exhausted,
        searches_made=found.searches_made,
        searches_today=web_cache.searches_today(),
        daily_search_limit=settings.web_daily_search_limit,
        budget_exhausted=found.budget_exhausted,
        insufficient_evidence=ranked.stats.insufficient_evidence,
        latency_ms=found.latency_ms + ranked.stats.latency_ms,
        debug=debug,
    )


# ---------------------------------------------------------------- generation (Phases 9-10)


@router.post(
    "/report",
    tags=["generation"],
    response_model=ReportResponse,
    response_model_exclude_none=True,
    summary="Generate a cited, evidence-based troubleshooting report",
)
def generate_report(body: ReportRequest) -> ReportResponse:
    """Retrieval (knowledge base ‖ web) -> Gemini -> citation validation -> scoring.

    Progress stages are pushed to Express while it runs; takes ~20-90 s.
    """
    return ReportResponse(report=report_service.generate_report(body))


@router.post(
    "/generate",
    tags=["generation"],
    response_model=GenerateResponse,
    response_model_exclude_none=True,
    summary="Answer a follow-up question inside a troubleshooting session",
)
def generate_answer(body: GenerateRequest) -> GenerateResponse:
    """Query rewrite -> retrieval (+ optional web) -> Gemini -> citation validation.

    Uses the session's pinned context and the most recent turns; takes ~5-40 s.
    """
    return chat_service.answer(body)
