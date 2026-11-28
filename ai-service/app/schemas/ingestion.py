"""Contracts for document ingestion and removal (implemented in Phase 6)."""

from enum import StrEnum

from pydantic import Field, HttpUrl

from app.schemas.common import ApiModel, MachineCategory, RequestModel


class DocumentType(StrEnum):
    """Must match server/src/constants/index.js DOCUMENT_TYPES."""

    MANUAL = "manual"
    TECHNICAL_DOCUMENTATION = "technical_documentation"
    MAINTENANCE_REPORT = "maintenance_report"
    TROUBLESHOOTING_GUIDE = "troubleshooting_guide"
    SPECIFICATION = "specification"
    OTHER = "other"


class IngestionStatus(StrEnum):
    QUEUED = "queued"
    PROCESSING = "processing"
    INDEXED = "indexed"
    FAILED = "failed"


class IngestRequest(RequestModel):
    document_id: str = Field(min_length=1, max_length=64)
    user_id: str = Field(min_length=1, max_length=64)
    # Path relative to UPLOAD_DIR; the service refuses anything outside that folder.
    file_path: str = Field(min_length=1, max_length=500)
    title: str = Field(min_length=1, max_length=200)
    doc_type: DocumentType = DocumentType.MANUAL
    manufacturer: str | None = Field(default=None, max_length=100)
    model: str | None = Field(default=None, max_length=100)
    category: MachineCategory | None = None
    revision: str | None = Field(default=None, max_length=50)
    machine_id: str | None = Field(default=None, max_length=64)
    source_type: str = Field(default="upload", pattern="^(upload|web)$")
    source_url: HttpUrl | None = None
    is_official_source: bool = False
    # Re-index: delete existing chunks for this document first.
    replace_existing: bool = False


class IngestResponse(ApiModel):
    document_id: str
    status: IngestionStatus
    message: str


class DeleteDocumentResponse(ApiModel):
    document_id: str
    deleted_chunks: int
