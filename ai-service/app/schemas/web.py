"""Contracts for live web discovery (Phase 8)."""

from pydantic import Field

from app.schemas.common import ApiModel, EvidenceChunk, MachineContext, RequestModel, SourceMetadata


class WebSearchRequest(RequestModel):
    machine: MachineContext
    error_code: str | None = Field(default=None, max_length=50)
    # Free-text problem description used to build targeted search queries.
    problem: str | None = Field(default=None, max_length=2000)
    # Results requested from Tavily per query.
    max_results: int = Field(default=5, ge=1, le=10)
    # Cap on Tavily calls for this request (protects the free-tier quota).
    max_queries: int = Field(default=3, ge=1, le=5)
    # Evidence chunks returned (after ranking).
    top_k: int = Field(default=8, ge=1, le=30)
    debug: bool = False


class RejectedSource(ApiModel):
    url: str
    # robots_disallowed | restricted | different_model | model_not_mentioned | too_large | ...
    reason: str


class WebSearchResponse(ApiModel):
    queries: list[str]
    chunks: list[EvidenceChunk]
    sources: list[SourceMetadata]
    rejected_sources: int = 0  # discarded as untrusted / wrong model / blocked
    rejected: list[RejectedSource] = []
    # True when every query was answered from the cache (no Tavily credits used).
    cached: bool = False
    searches_made: int = 0  # real Tavily calls = credits spent (basic search)
    searches_today: int = 0
    daily_search_limit: int = 0
    budget_exhausted: bool = False
    insufficient_evidence: bool = False
    latency_ms: float = 0
    debug: dict | None = None
