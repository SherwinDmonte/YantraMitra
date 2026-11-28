"""Contracts for live web discovery (implemented in Phase 8)."""

from pydantic import Field

from app.schemas.common import ApiModel, EvidenceChunk, MachineContext, RequestModel, SourceMetadata


class WebSearchRequest(RequestModel):
    machine: MachineContext
    error_code: str | None = Field(default=None, max_length=50)
    # Free-text problem description used to build targeted search queries.
    problem: str | None = Field(default=None, max_length=2000)
    max_results: int = Field(default=5, ge=1, le=10)
    # Cap on Tavily calls for this request (protects the free-tier quota).
    max_queries: int = Field(default=3, ge=1, le=5)


class WebSearchResponse(ApiModel):
    queries: list[str]
    chunks: list[EvidenceChunk]
    sources: list[SourceMetadata]
    rejected_sources: int = 0  # discarded as untrusted / wrong model / blocked
    cached: bool = False
