"""Shared Pydantic models used by every internal endpoint.

JSON uses camelCase (matching the Node.js/MongoDB side); Python code uses
snake_case. Request models forbid unknown fields so contract drift between the
two services fails loudly instead of being silently ignored.
"""

from datetime import datetime
from enum import StrEnum

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel


class ApiModel(BaseModel):
    """Base for response / nested models: camelCase JSON, snake_case Python."""

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class RequestModel(ApiModel):
    """Base for request bodies: also rejects unknown fields and trims strings."""

    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        extra="forbid",
        str_strip_whitespace=True,
    )


# ---------------------------------------------------------------- enums


class MachineCategory(StrEnum):
    """Must match server/src/constants/index.js MACHINE_CATEGORIES."""

    CNC_MACHINE = "cnc_machine"
    INDUSTRIAL_ROBOT = "industrial_robot"
    ELECTRIC_MOTOR = "electric_motor"
    AIR_COMPRESSOR = "air_compressor"
    HYDRAULIC_SYSTEM = "hydraulic_system"
    PUMP = "pump"
    CONVEYOR_SYSTEM = "conveyor_system"
    GENERATOR = "generator"
    WELDING_MACHINE = "welding_machine"
    AUTOMATION_EQUIPMENT = "automation_equipment"
    PACKAGING_MACHINERY = "packaging_machinery"
    OTHER = "other"


class SourceOrigin(StrEnum):
    KNOWLEDGE_BASE = "knowledge_base"
    WEB = "web"


class EvidenceType(StrEnum):
    """How a statement in a report is supported."""

    CONFIRMED = "confirmed"  # stated in retrieved documentation
    INFERRED = "inferred"  # reasoned from the evidence
    REQUIRES_VERIFICATION = "requires_verification"  # technician must check


class ConfidenceLevel(StrEnum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"


# ---------------------------------------------------------------- machine & filters


class MachineContext(RequestModel):
    """The machine being troubleshot (snapshot from the session)."""

    category: MachineCategory
    custom_category: str | None = Field(default=None, max_length=80)
    manufacturer: str = Field(min_length=1, max_length=100)
    model: str = Field(min_length=1, max_length=100)
    serial_number: str | None = Field(default=None, max_length=100)
    age_years: float | None = Field(default=None, ge=0, le=100)
    operating_conditions: str | None = Field(default=None, max_length=2000)


class MetadataFilter(RequestModel):
    """Restricts knowledge-base retrieval.

    `user_id` is mandatory: users only ever retrieve from their own documents.
    """

    user_id: str = Field(min_length=1, max_length=64)
    manufacturer: str | None = Field(default=None, max_length=100)
    model: str | None = Field(default=None, max_length=100)
    category: MachineCategory | None = None
    revision: str | None = Field(default=None, max_length=50)
    document_ids: list[str] | None = Field(default=None, max_length=100)


# ---------------------------------------------------------------- evidence & sources


class SourceMetadata(ApiModel):
    """Where a piece of evidence came from (provenance is never dropped)."""

    origin: SourceOrigin
    title: str = Field(max_length=300)
    document_id: str | None = None  # knowledge-base documents
    url: str | None = Field(default=None, max_length=2048)  # web sources
    publisher: str | None = Field(default=None, max_length=200)
    page_start: int | None = Field(default=None, ge=0)
    page_end: int | None = Field(default=None, ge=0)
    section: str | None = Field(default=None, max_length=300)
    revision: str | None = Field(default=None, max_length=50)
    is_official: bool = False
    # Web sources: official | known_technical | third_party | forum
    source_class: str | None = None
    document_date: datetime | None = None
    retrieved_at: datetime | None = None


class RetrievalScores(ApiModel):
    """Per-stage scores, kept for evaluation and debugging."""

    dense_rank: int | None = None
    dense_score: float | None = None
    bm25_rank: int | None = None
    bm25_score: float | None = None
    rrf_score: float | None = None
    rerank_score: float | None = None
    # Chunk contains the requested error code / a query identifier.
    exact_match: bool = False
    # 1.0 = target machine (or unknown); lower = another model / manufacturer.
    compatibility: float | None = None
    # Web sources: source-trust weight applied to the final score (official = 1.0).
    trust: float | None = None
    # Score the final ordering is based on (reranker probability + adjustments,
    # or the fused score when reranking is off).
    final_score: float | None = None


class EvidenceChunk(ApiModel):
    """A retrieved passage plus its provenance."""

    chunk_id: str
    text: str = Field(max_length=20000)
    source: SourceMetadata
    error_codes: list[str] = []
    scores: RetrievalScores = RetrievalScores()


class Citation(ApiModel):
    """A reference from generated text to a numbered source, e.g. "S1"."""

    source_id: str = Field(pattern=r"^S\d{1,3}$")
    chunk_id: str | None = None
    origin: SourceOrigin | None = None
    title: str | None = None
    document_id: str | None = None
    url: str | None = None
    page_start: int | None = None
    page_end: int | None = None
    is_official: bool = False
    # Chat answers: a short preview of the cited passage (for the source preview).
    excerpt: str | None = Field(default=None, max_length=1000)
    source_class: str | None = None


class NumberedSource(SourceMetadata):
    """A source as presented to (and cited by) the LLM."""

    source_id: str = Field(pattern=r"^S\d{1,3}$")
    relevance_score: float | None = None


class ErrorResponse(ApiModel):
    """Shape of every error body (documented for OpenAPI)."""

    success: bool = False
    error: dict
