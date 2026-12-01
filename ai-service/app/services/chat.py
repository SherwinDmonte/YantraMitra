"""Follow-up answers inside a troubleshooting session (POST /internal/generate, Phase 10).

    question -> standalone search query (rule-based rewrite, D29)
             -> knowledge-base retrieval  ||  optional live web search
             -> Gemini (pinned context + recent turns + this turn's sources, D30)
             -> citation validation -> answer with citations and source previews

Each turn retrieves its own evidence and numbers it S1..Sn; citations are only valid
for the turn they were made in.
"""

import time

from app.chat import prompts, rewrite, validation
from app.core.config import get_settings
from app.core.errors import ServiceError
from app.core.logging import get_logger
from app.schemas.common import Citation, EvidenceChunk, MetadataFilter
from app.schemas.generation import GenerateRequest, GenerateResponse
from app.services import llm, retrieval
from app.services.report import GRACE_SECONDS, BoundedWeb, _numbered, _sources, web_deadline

log = get_logger("chat")

_EXCERPT_CHARS = 400


def _discover(req: GenerateRequest, query: str, deadline: float, sink: list):
    from app.web import discovery

    try:
        found = discovery.discover(
            req.machine, req.error_code, query, 2, 5, deadline=deadline, sink=sink
        )
    except ServiceError as exc:
        log.info("Web discovery skipped: %s", exc.code)
        return []
    return found.documents


def _excerpt(text: str) -> str:
    text = " ".join(text.split())
    return text if len(text) <= _EXCERPT_CHARS else text[:_EXCERPT_CHARS].rsplit(" ", 1)[0] + " …"


def _citation(source_id: str, chunk: EvidenceChunk) -> Citation:
    src = chunk.source
    return Citation(
        source_id=source_id,
        chunk_id=chunk.chunk_id,
        origin=src.origin,
        title=src.title,
        document_id=src.document_id,
        url=src.url,
        page_start=src.page_start,
        page_end=src.page_end,
        is_official=src.is_official,
        source_class=src.source_class,
        excerpt=_excerpt(chunk.text),
    )


def answer(req: GenerateRequest) -> GenerateResponse:
    settings = get_settings()
    started = time.perf_counter()
    deadline = time.monotonic() + settings.chat_deadline_seconds

    previous = [t.content for t in req.history if t.role == "user"]
    plan = rewrite.rewrite(req.question, previous, req.error_code, req.problem_description)

    web_future = None
    if req.evidence is not None:
        chunks = req.evidence[: settings.chat_top_k]
        stats: dict = {"strategy": "provided", "reranker_used": False}
    else:
        if req.use_web_search and settings.tavily_configured:
            web_until = web_deadline(
                deadline, settings.chat_web_budget_seconds, settings.chat_generation_reserve_seconds
            )
            web_future = BoundedWeb.submit(
                _discover, req, plan.query, web_until, until=web_until + GRACE_SECONDS
            )
        retrieved = retrieval.retrieve(
            plan.query,
            MetadataFilter(user_id=req.user_id, document_ids=req.document_ids or None),
            machine=req.machine,
            error_codes=plan.error_codes,
            top_k=settings.chat_top_k,
            web_documents=web_future,
        )
        chunks = retrieved.chunks
        stats = retrieved.stats.model_dump(by_alias=True)
    sources = _sources(chunks)

    history = prompts.window(req.history, settings.chat_history_turns, settings.chat_turn_max_chars)
    message = prompts.build_user_message(
        req.machine,
        req.error_code,
        req.problem_description,
        req.report_summary,
        history,
        sources,
        req.question,
    )
    generation = llm.generate(prompts.LlmAnswer, prompts.SYSTEM_PROMPT, message, deadline=deadline)
    output = generation.output
    checked = validation.validate(
        output.answer, output.safety_note, output.insufficient_evidence, {s for s, _ in sources}
    )
    if not checked.answer:
        raise ServiceError(502, "generation_failed", "The language model returned an empty answer")

    by_id = dict(sources)
    latency = round((time.perf_counter() - started) * 1000, 1)
    log.info(
        "Chat %s: %d sources, %d cited, %d invented removed, rewrite=%s, %.0f ms",
        req.session_id,
        len(sources),
        len(checked.cited),
        len(checked.invented),
        plan.reasons or "none",
        latency,
    )
    return GenerateResponse(
        answer=checked.answer,
        citations=[_citation(sid, by_id[sid]) for sid in checked.cited],
        sources=[_numbered(sid, c) for sid, c in sources],
        insufficient_evidence=checked.insufficient_evidence,
        safety_note=checked.safety_note,
        model=generation.model,
        prompt_version=prompts.PROMPT_VERSION,
        latency_ms=latency,
        rewritten_query=plan.query,
        retrieval_stats={
            **stats,
            "rewrite": plan.as_dict(),
            "historyTurnsUsed": len(history),
            "historyTurnsReceived": len(req.history),
            "llmLatencyMs": generation.latency_ms,
            "llmAttempts": generation.attempts,
            "llmEvents": generation.events,
            "webTimedOut": bool(web_future and web_future.timed_out),
            "validation": checked.as_dict(),
        },
    )
