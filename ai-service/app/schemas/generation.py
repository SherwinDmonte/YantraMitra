"""Contracts for Gemini answer generation and troubleshooting reports (Phases 9–10).

The report shape mirrors server/src/models/TroubleshootingReport.js so Express
can store it without reshaping.
"""

from typing import Literal

from pydantic import Field

from app.schemas.common import (
    ApiModel,
    Citation,
    ConfidenceLevel,
    EvidenceChunk,
    EvidenceType,
    MachineContext,
    NumberedSource,
    RequestModel,
)

# ---------------------------------------------------------------- report sections


class Finding(ApiModel):
    """A cause, diagnostic step or corrective action, labelled by how it is supported."""

    text: str = Field(max_length=3000)
    details: str | None = Field(default=None, max_length=5000)
    evidence_type: EvidenceType
    likelihood: ConfidenceLevel | None = None  # possible causes only
    citations: list[str] = []  # source ids, e.g. ["S1", "S3"]


class EvidenceItem(ApiModel):
    source_id: str
    excerpt: str = Field(max_length=3000)


class Confidence(ApiModel):
    level: ConfidenceLevel
    score: float = Field(ge=0, le=1)
    rationale: str = Field(max_length=2000)


class EvidenceQuality(ApiModel):
    level: ConfidenceLevel
    knowledge_base_sources: int = 0
    web_sources: int = 0
    official_sources: int = 0
    insufficient_evidence: bool = False
    notes: str | None = Field(default=None, max_length=2000)


class GenerationMetadata(ApiModel):
    model: str
    prompt_version: str
    latency_ms: float
    retrieval_stats: dict | None = None


class TroubleshootingReport(ApiModel):
    problem_summary: str
    machine_information: MachineContext
    reported_symptoms: list[str]
    error_code_analysis: str | None = None
    possible_causes: list[Finding]
    supporting_evidence: list[EvidenceItem]
    diagnostic_steps: list[Finding]
    corrective_actions: list[Finding]
    safety_precautions: list[str]
    sources: list[NumberedSource]
    confidence: Confidence
    evidence_quality: EvidenceQuality
    generation: GenerationMetadata


# ---------------------------------------------------------------- requests / responses


class ReportRequest(RequestModel):
    session_id: str = Field(min_length=1, max_length=64)
    user_id: str = Field(min_length=1, max_length=64)
    machine: MachineContext
    error_code: str | None = Field(default=None, max_length=50)
    problem_description: str = Field(min_length=5, max_length=5000)
    symptoms: list[str] = Field(default=[], max_length=30)
    use_web_search: bool = True
    # Restrict knowledge-base retrieval to specific documents (optional).
    document_ids: list[str] | None = Field(default=None, max_length=100)


class ReportResponse(ApiModel):
    report: TroubleshootingReport


class ConversationTurn(RequestModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=20000)


class GenerateRequest(RequestModel):
    """A follow-up question inside an existing troubleshooting session (Phase 10).

    The machine, the original problem and the report summary are pinned context; only
    the most recent `history` turns are used (CHAT_HISTORY_TURNS).
    """

    session_id: str = Field(min_length=1, max_length=64)
    user_id: str = Field(min_length=1, max_length=64)
    question: str = Field(min_length=1, max_length=4000)
    machine: MachineContext
    error_code: str | None = Field(default=None, max_length=50)
    problem_description: str | None = Field(default=None, max_length=5000)
    report_summary: str | None = Field(default=None, max_length=5000)
    history: list[ConversationTurn] = Field(default=[], max_length=40)
    use_web_search: bool = False
    # Restrict knowledge-base retrieval to the session's documents (optional).
    document_ids: list[str] | None = Field(default=None, max_length=100)
    # Pre-retrieved evidence; when omitted the service retrieves it itself.
    evidence: list[EvidenceChunk] | None = Field(default=None, max_length=30)


class GenerateResponse(ApiModel):
    answer: str
    citations: list[Citation]
    sources: list[NumberedSource]
    insufficient_evidence: bool = False
    safety_note: str | None = None
    model: str
    prompt_version: str | None = None
    latency_ms: float
    # How the question was turned into a standalone search query (D29).
    rewritten_query: str | None = None
    retrieval_stats: dict | None = None
