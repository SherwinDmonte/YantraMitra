"""Internal endpoints called only by the Express backend.

Every route here requires the X-Internal-API-Key header. In Phase 5 the request /
response contracts are final and validated, but most handlers return 501 until
their phase implements them.
"""

from fastapi import APIRouter, Depends, Path, Query

from app.core.config import get_settings
from app.core.errors import NotImplementedYet
from app.core.security import require_internal_key
from app.schemas.common import ErrorResponse
from app.schemas.generation import GenerateRequest, GenerateResponse, ReportRequest, ReportResponse
from app.schemas.ingestion import DeleteDocumentResponse, IngestRequest, IngestResponse
from app.schemas.retrieval import (
    EmbedRequest,
    EmbedResponse,
    HybridRetrievalRequest,
    KnowledgeBaseRetrievalRequest,
    RerankRequest,
    RerankResponse,
    RetrievalResponse,
)
from app.schemas.web import WebSearchRequest, WebSearchResponse
from app.services import gemini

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
def ingest(_body: IngestRequest) -> IngestResponse:
    raise NotImplementedYet("Document ingestion", 6)


@router.delete(
    "/documents/{document_id}", tags=["documents"], response_model=DeleteDocumentResponse
)
def delete_document(
    document_id: str = Path(min_length=1, max_length=64),
    user_id: str = Query(min_length=1, max_length=64, alias="userId"),
) -> DeleteDocumentResponse:
    raise NotImplementedYet("Document deletion", 6)


@router.post("/embed", tags=["retrieval"], response_model=EmbedResponse)
def embed(_body: EmbedRequest) -> EmbedResponse:
    raise NotImplementedYet("Embedding generation", 6)


# ---------------------------------------------------------------- retrieval (Phase 7)


@router.post("/retrieve/kb", tags=["retrieval"], response_model=RetrievalResponse)
def retrieve_kb(_body: KnowledgeBaseRetrievalRequest) -> RetrievalResponse:
    raise NotImplementedYet("Knowledge-base retrieval", 7)


@router.post("/retrieve/hybrid", tags=["retrieval"], response_model=RetrievalResponse)
def retrieve_hybrid(_body: HybridRetrievalRequest) -> RetrievalResponse:
    raise NotImplementedYet("Hybrid retrieval", 7)


@router.post("/rerank", tags=["retrieval"], response_model=RerankResponse)
def rerank(_body: RerankRequest) -> RerankResponse:
    raise NotImplementedYet("Reranking", 7)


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
