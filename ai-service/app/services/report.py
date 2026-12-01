"""Troubleshooting report pipeline (POST /internal/report).

    understanding -> knowledge-base retrieval  ||  live web discovery (parallel)
                  -> fusion + rerank -> Gemini (structured) -> citation validation
                  -> confidence / evidence-quality scoring -> 11-section report

Progress stages are pushed to Express (AI_CALLBACK_URL) so the browser can show
what is happening during the 20-90 seconds a report can take.
"""

import time
from concurrent.futures import ThreadPoolExecutor

import httpx

from app.core.config import get_settings
from app.core.errors import ServiceError
from app.core.logging import get_logger
from app.core.security import INTERNAL_KEY_HEADER
from app.report import prompts, scoring, validation
from app.report.schema import LlmReport
from app.schemas.common import EvidenceChunk, MetadataFilter, NumberedSource
from app.schemas.generation import (
    EvidenceItem,
    Finding,
    GenerationMetadata,
    ReportRequest,
    TroubleshootingReport,
)
from app.services import llm, retrieval

log = get_logger("report")

_web_pool = ThreadPoolExecutor(max_workers=2, thread_name_prefix="web-discovery")

STAGES = {
    "retrieving": "Searching your documents",
    "searching_web": "Searching official and public documentation online",
    "ranking": "Ranking and verifying evidence",
    "generating": "Analysing the problem with the AI model",
    "validating": "Checking citations and scoring confidence",
}


def report_progress(session_id: str, stage: str) -> None:
    """Best-effort progress push to Express; never slows the pipeline down."""
    settings = get_settings()
    if not settings.ai_callback_url:
        return
    try:
        httpx.post(
            f"{settings.ai_callback_url}/troubleshooting/{session_id}/progress",
            json={"stage": stage, "message": STAGES.get(stage, stage)},
            headers={INTERNAL_KEY_HEADER: settings.internal_api_key},
            timeout=3,
        )
    except httpx.HTTPError:
        log.debug("Progress callback for %s failed", session_id)


def _search_query(req: ReportRequest) -> str:
    parts = [req.problem_description.strip()]
    if req.symptoms:
        parts.append("Symptoms: " + "; ".join(s.strip() for s in req.symptoms if s.strip()))
    return " ".join(parts)[:2000]


def _discover(req: ReportRequest):
    """Web documents, or [] when web search is unavailable (the KB still answers)."""
    from app.web import discovery

    try:
        found = discovery.discover(req.machine, req.error_code, req.problem_description, 3, 5)
    except ServiceError as exc:
        log.info("Web discovery skipped: %s", exc.code)
        return []
    return found.documents


def _sources(chunks: list[EvidenceChunk]) -> list[tuple[str, EvidenceChunk]]:
    return [(f"S{i}", chunk) for i, chunk in enumerate(chunks, start=1)]


def _numbered(source_id: str, chunk: EvidenceChunk) -> NumberedSource:
    return NumberedSource(
        **chunk.source.model_dump(), source_id=source_id, relevance_score=chunk.scores.final_score
    )


def generate_report(req: ReportRequest) -> TroubleshootingReport:
    settings = get_settings()
    started = time.perf_counter()
    report_progress(req.session_id, "retrieving")

    web_future = None
    if req.use_web_search and settings.tavily_configured:
        report_progress(req.session_id, "searching_web")
        web_future = _web_pool.submit(_discover, req)

    filter_ = MetadataFilter(user_id=req.user_id, document_ids=req.document_ids or None)
    retrieved = retrieval.retrieve(
        _search_query(req),
        filter_,
        machine=req.machine,
        error_codes=[req.error_code] if req.error_code else [],
        top_k=settings.report_top_k,
        web_documents=web_future,
    )
    report_progress(req.session_id, "ranking")
    chunks = retrieved.chunks
    sources = _sources(chunks)

    report_progress(req.session_id, "generating")
    user_message = prompts.build_user_message(
        req.machine, req.problem_description, req.symptoms, req.error_code, sources
    )
    generation = llm.generate(LlmReport, prompts.SYSTEM_PROMPT, user_message)

    report_progress(req.session_id, "validating")
    checked = validation.validate(generation.output, {sid: c.text for sid, c in sources})
    draft = checked.report
    confidence, quality, signals = scoring.score(chunks, draft, req.error_code)

    def findings(items) -> list[Finding]:
        return [Finding.model_validate(i.model_dump()) for i in items]

    latency = round((time.perf_counter() - started) * 1000, 1)
    report = TroubleshootingReport(
        problem_summary=draft.problem_summary,
        machine_information=req.machine,
        reported_symptoms=req.symptoms,
        error_code_analysis=draft.error_code_analysis if req.error_code else None,
        possible_causes=findings(draft.possible_causes),
        supporting_evidence=[EvidenceItem(**e.model_dump()) for e in draft.supporting_evidence],
        diagnostic_steps=findings(draft.diagnostic_steps),
        corrective_actions=findings(draft.corrective_actions),
        safety_precautions=draft.safety_precautions,
        sources=[_numbered(sid, c) for sid, c in sources],
        confidence=confidence,
        evidence_quality=quality,
        generation=GenerationMetadata(
            model=generation.model,
            prompt_version=prompts.PROMPT_VERSION,
            latency_ms=latency,
            retrieval_stats={
                **retrieved.stats.model_dump(by_alias=True),
                "llmLatencyMs": generation.latency_ms,
                "llmAttempts": generation.attempts,
                "validation": checked.as_dict(),
                "signals": signals.as_dict(),
            },
        ),
    )
    log.info(
        "Report %s: %d sources, confidence %s (%.2f), %d invented citations removed, %.0f ms",
        req.session_id,
        len(sources),
        confidence.level.value,
        confidence.score,
        len(checked.invented_citations),
        latency,
    )
    return report
