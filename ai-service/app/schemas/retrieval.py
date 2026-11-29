"""Contracts for embeddings, knowledge-base / hybrid retrieval and reranking (Phases 6–7)."""

from typing import Annotated, Literal

from pydantic import Field, StringConstraints

from app.schemas.common import ApiModel, EvidenceChunk, MachineContext, MetadataFilter, RequestModel

QueryText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=2000)]
PassageText = Annotated[str, StringConstraints(min_length=1, max_length=8000)]


# ---------------------------------------------------------------- embeddings


class EmbedRequest(RequestModel):
    texts: list[PassageText] = Field(min_length=1, max_length=64)
    # BGE uses an instruction prefix for queries but not for passages.
    input_type: Literal["query", "passage"] = "passage"


class EmbedResponse(ApiModel):
    model: str
    dimension: int
    embeddings: list[list[float]]


# ---------------------------------------------------------------- retrieval


RetrievalStrategy = Literal["dense", "bm25", "hybrid", "hybrid_rerank"]


class KnowledgeBaseRetrievalRequest(RequestModel):
    """Knowledge-base retrieval with a selectable strategy (used for evaluation too)."""

    query: QueryText
    filters: MetadataFilter
    top_k: int = Field(default=8, ge=1, le=50)
    error_codes: list[Annotated[str, StringConstraints(max_length=50)]] = Field(
        default=[], max_length=10
    )
    strategy: RetrievalStrategy = "hybrid_rerank"
    debug: bool = False


class HybridRetrievalRequest(RequestModel):
    """Knowledge base (+ optionally live web) retrieval, fused and reranked."""

    query: QueryText
    filters: MetadataFilter
    machine: MachineContext | None = None
    error_code: str | None = Field(default=None, max_length=50)
    include_web: bool = False
    top_k: int = Field(default=8, ge=1, le=30)
    debug: bool = False


class RetrievalStats(ApiModel):
    strategy: str = "hybrid_rerank"
    reranker_used: bool = False
    dense_candidates: int = 0
    bm25_candidates: int = 0
    web_candidates: int = 0
    # includeWeb only: ok | budget_exhausted | not_configured | unavailable
    web_status: str | None = None
    web_documents: int = 0
    fused_candidates: int = 0
    reranked: int = 0
    returned: int = 0
    latency_ms: float = 0
    # True when nothing passed the relevance threshold — the LLM must say so.
    insufficient_evidence: bool = False


class RetrievalResponse(ApiModel):
    query: str
    chunks: list[EvidenceChunk]
    stats: RetrievalStats
    # Only when the request sets debug=true: query plan, stage timings and every
    # candidate (including dropped ones) with all scores.
    debug: dict | None = None


# ---------------------------------------------------------------- reranking


class RerankPassage(RequestModel):
    id: str = Field(min_length=1, max_length=200)
    text: PassageText


class RerankRequest(RequestModel):
    query: QueryText
    passages: list[RerankPassage] = Field(min_length=1, max_length=100)
    top_n: int = Field(default=8, ge=1, le=100)


class RerankResult(ApiModel):
    id: str
    score: float
    rank: int


class RerankResponse(ApiModel):
    model: str
    results: list[RerankResult]
