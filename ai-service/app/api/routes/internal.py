"""Internal endpoints called only by the Express backend.

Every route here requires the X-Internal-API-Key header. In Phase 5 the request /
response contracts are final and validated, but most handlers return 501 until
their phase implements them.
"""

from fastapi import APIRouter, Depends, Path, Query

from app.core.config import get_settings
from app.core.errors import NotImplementedYet, ServiceError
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
from app.services import gemini, retrieval
from app.services.ingestion import ingestion_service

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
    """Dense + BM25 + RRF + exact-match boost + compatibility + rerank + threshold."""
    if body.include_web:
        raise NotImplementedYet("Live web evidence (includeWeb)", 8)
    return retrieval.retrieve(
        body.query,
        body.filters,
        machine=body.machine,
        error_codes=[body.error_code] if body.error_code else [],
        top_k=body.top_k,
        debug=body.debug,
    )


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


@router.post("/search/web", tags=["web"], response_model=WebSearchResponse)
def search_web(_body: WebSearchRequest) -> WebSearchResponse:
    raise NotImplementedYet("Live web search", 8)


# ---------------------------------------------------------------- generation (Phases 9-10)


@router.post("/report", tags=["generation"], response_model=ReportResponse)
def generate_report(_body: ReportRequest) -> ReportResponse:
    raise NotImplementedYet("Troubleshooting report generation", 9)


@router.post("/generate", tags=["generation"], response_model=GenerateResponse)
def generate_answer(_body: GenerateRequest) -> GenerateResponse:
    raise NotImplementedYet("Follow-up answer generation", 10)
