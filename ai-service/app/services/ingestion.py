"""Document ingestion pipeline and job queue.

    PDF on disk → extract (PyMuPDF) → chunk → embed (BGE) → upsert (ChromaDB)
                → mark BM25 index stale → report status to Express

Jobs run one at a time on a dedicated worker thread: ingestion is CPU-heavy, and a
single worker keeps the API responsive and avoids competing for the CPU.
Status changes are pushed to Express (callback) and also kept in memory so they
can be polled through GET /internal/documents/{id}/status.
"""

import threading
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path

import httpx

from app.core.config import get_settings
from app.core.errors import ServiceError
from app.core.logging import get_logger
from app.core.security import INTERNAL_KEY_HEADER
from app.rag import vector_store
from app.rag.bm25_index import bm25_manager
from app.rag.chunker import chunk_pdf
from app.rag.embeddings import embedder
from app.rag.error_codes import codes_to_metadata
from app.rag.pdf_extractor import PdfExtractionError, extract_pdf
from app.schemas.ingestion import IngestionStatus, IngestRequest

log = get_logger("ingestion")

MAX_PAGES = 2000
EMBED_BATCH = 64


@dataclass
class Job:
    document_id: str
    user_id: str
    status: IngestionStatus = IngestionStatus.QUEUED
    stage: str = "queued"
    chunk_count: int = 0
    page_count: int = 0
    error: str | None = None
    updated_at: str = field(default_factory=lambda: datetime.now(UTC).isoformat())

    def as_dict(self) -> dict:
        return {
            "documentId": self.document_id,
            "status": self.status.value,
            "stage": self.stage,
            "chunkCount": self.chunk_count,
            "pageCount": self.page_count,
            "error": self.error,
            "updatedAt": self.updated_at,
        }


def resolve_upload_path(relative: str) -> Path:
    """Resolve a path sent by Express, refusing anything outside UPLOAD_DIR (path traversal)."""
    root = get_settings().upload_dir.resolve()
    candidate = (root / relative).resolve()
    if not candidate.is_relative_to(root):
        raise ServiceError(400, "invalid_path", "File path must be inside the upload directory")
    if not candidate.is_file():
        raise ServiceError(404, "file_not_found", "Uploaded file not found on disk")
    if candidate.suffix.lower() != ".pdf":
        raise ServiceError(400, "unsupported_file", "Only PDF files are supported")
    return candidate


class IngestionService:
    def __init__(self) -> None:
        self._executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="ingest")
        self._jobs: dict[str, Job] = {}
        self._lock = threading.Lock()

    # ------------------------------------------------------------ public API

    def submit(self, request: IngestRequest) -> Job:
        path = resolve_upload_path(request.file_path)  # validate before queueing
        job = Job(document_id=request.document_id, user_id=request.user_id)
        with self._lock:
            current = self._jobs.get(request.document_id)
            if current and current.status in (IngestionStatus.QUEUED, IngestionStatus.PROCESSING):
                raise ServiceError(
                    409, "already_processing", "This document is already being processed"
                )
            self._jobs[request.document_id] = job
        self._executor.submit(self._run, request, path, job)
        return job

    def status(self, document_id: str) -> Job | None:
        return self._jobs.get(document_id)

    def queue_info(self) -> dict:
        active = [
            j
            for j in self._jobs.values()
            if j.status in (IngestionStatus.QUEUED, IngestionStatus.PROCESSING)
        ]
        return {"active_jobs": len(active), "tracked_jobs": len(self._jobs)}

    def delete(self, document_id: str, user_id: str) -> int:
        deleted = vector_store.delete_document_chunks(document_id, user_id)
        bm25_manager.invalidate(user_id)
        with self._lock:
            self._jobs.pop(document_id, None)
        return deleted

    # ------------------------------------------------------------ worker

    def _update(self, job: Job, **changes) -> None:
        for key, value in changes.items():
            setattr(job, key, value)
        job.updated_at = datetime.now(UTC).isoformat()

    def _run(self, request: IngestRequest, path: Path, job: Job) -> None:
        start = time.perf_counter()
        try:
            self._update(job, status=IngestionStatus.PROCESSING, stage="extracting")
            self._notify(job)

            extracted = extract_pdf(path)
            if extracted.page_count > MAX_PAGES:
                raise PdfExtractionError(
                    f"PDF has {extracted.page_count} pages (limit {MAX_PAGES})"
                )
            self._update(job, page_count=extracted.page_count, stage="chunking")

            chunks = chunk_pdf(extracted)
            if not chunks:
                raise PdfExtractionError("No usable text chunks could be created from this PDF")

            self._update(job, stage="embedding")
            embeddings: list[list[float]] = []
            texts = [c.embedding_text(request.title) for c in chunks]
            for i in range(0, len(texts), EMBED_BATCH):
                embeddings.extend(embedder.embed(texts[i : i + EMBED_BATCH], "passage"))

            self._update(job, stage="storing")
            # Re-index: remove the old chunks first so none are orphaned.
            vector_store.delete_document_chunks(request.document_id, request.user_id)
            vector_store.upsert_chunks(
                ids=[vector_store.chunk_id(request.document_id, c.index) for c in chunks],
                texts=[c.text for c in chunks],
                embeddings=embeddings,
                metadatas=[self._metadata(request, c) for c in chunks],
            )
            bm25_manager.invalidate(request.user_id)

            self._update(job, status=IngestionStatus.INDEXED, stage="done", chunk_count=len(chunks))
            log.info(
                "Indexed document %s: %d pages, %d chunks in %.1fs",
                request.document_id,
                extracted.page_count,
                len(chunks),
                time.perf_counter() - start,
            )
        except PdfExtractionError as exc:
            self._update(job, status=IngestionStatus.FAILED, stage="failed", error=str(exc))
            log.warning("Document %s could not be processed: %s", request.document_id, exc)
        except Exception as exc:  # noqa: BLE001 - any failure must be reported, not lost
            self._update(
                job,
                status=IngestionStatus.FAILED,
                stage="failed",
                error=f"Unexpected processing error: {type(exc).__name__}",
            )
            log.exception("Ingestion failed for document %s", request.document_id)
        self._notify(job)

    @staticmethod
    def _metadata(request: IngestRequest, chunk) -> dict:
        # ChromaDB metadata values must be str/int/float/bool (no None, no lists).
        meta = {
            "document_id": request.document_id,
            "user_id": request.user_id,
            "chunk_index": chunk.index,
            "title": request.title,
            "doc_type": request.doc_type.value,
            "source_type": request.source_type,
            "is_official": request.is_official_source,
            "page_start": chunk.page_start,
            "page_end": chunk.page_end,
            "error_codes": codes_to_metadata(chunk.error_codes),
        }
        optional = {
            "section": chunk.section,
            "manufacturer": request.manufacturer,
            "model": request.model,
            "category": request.category.value if request.category else None,
            "revision": request.revision,
            "machine_id": request.machine_id,
            "source_url": str(request.source_url) if request.source_url else None,
        }
        meta.update({k: v for k, v in optional.items() if v})
        # Lower-cased copies make metadata filters case-insensitive.
        if request.manufacturer:
            meta["manufacturer_lc"] = request.manufacturer.lower()
        if request.model:
            meta["model_lc"] = request.model.lower()
        return meta

    def _notify(self, job: Job) -> None:
        """Push the job status to Express. Failures are logged; Express can also poll."""
        settings = get_settings()
        if not settings.ai_callback_url:
            return
        url = f"{settings.ai_callback_url}/documents/{job.document_id}/status"
        for attempt in range(3):
            try:
                response = httpx.post(
                    url,
                    json=job.as_dict(),
                    headers={INTERNAL_KEY_HEADER: settings.internal_api_key},
                    timeout=5,
                )
                if response.status_code < 500:
                    if response.status_code >= 400:
                        log.warning(
                            "Status callback rejected (%s) for %s",
                            response.status_code,
                            job.document_id,
                        )
                    return
            except httpx.HTTPError:
                pass
            time.sleep(0.5 * (attempt + 1))
        log.warning("Could not deliver status '%s' for document %s", job.status, job.document_id)


ingestion_service = IngestionService()
