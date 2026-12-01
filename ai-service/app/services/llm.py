"""Structured generation with Gemini via LangChain (`langchain-google-genai`).

- The primary model (GEMINI_MODEL, a free-tier Flash model) is tried first; on
  overload (503), rate limiting (429) or a timeout the next model in
  GEMINI_FALLBACK_MODELS is tried, with exponential back-off between attempts.
- Output is constrained to a Pydantic schema (Gemini JSON-schema mode), so the
  result is always parseable; a malformed answer counts as a failed attempt.
- Errors never leak the API key: callers get a ServiceError with a short code.
"""

import time
from dataclasses import dataclass

from pydantic import BaseModel

from app.core.config import get_settings
from app.core.errors import ServiceError
from app.core.logging import get_logger

log = get_logger("llm")

_RETRYABLE_MARKERS = (
    "503", "429", "500", "UNAVAILABLE", "RESOURCE_EXHAUSTED", "overloaded", "high demand",
    "DEADLINE_EXCEEDED", "timed out", "Timeout", "INTERNAL",
)  # fmt: skip


@dataclass
class Generation:
    output: BaseModel
    model: str
    latency_ms: float
    attempts: int


def _chat_model(model: str):
    from langchain_google_genai import ChatGoogleGenerativeAI

    settings = get_settings()
    kwargs = {
        "model": model,
        "google_api_key": settings.gemini_api_key,
        "temperature": settings.gemini_temperature,
        "max_output_tokens": settings.gemini_max_output_tokens,
        "timeout": settings.gemini_timeout,
        "max_retries": 0,  # retries and fallbacks are handled here
    }
    if settings.gemini_thinking_budget >= 0 and "2.5" in model:
        kwargs["thinking_budget"] = settings.gemini_thinking_budget
    return ChatGoogleGenerativeAI(**kwargs)


def _invoke(model: str, schema: type[BaseModel], system: str, user: str) -> BaseModel | None:
    """One model call. Tests replace this function."""
    structured = _chat_model(model).with_structured_output(schema, method="json_schema")
    return structured.invoke([("system", system), ("human", user)])


def _retryable(exc: Exception) -> bool:
    text = f"{type(exc).__name__} {exc}"
    return any(marker in text for marker in _RETRYABLE_MARKERS)


def generate(schema: type[BaseModel], system: str, user: str) -> Generation:
    """Generate an instance of `schema`, trying fallback models on transient failures."""
    settings = get_settings()
    if not settings.gemini_configured:
        raise ServiceError(503, "gemini_not_configured", "GEMINI_API_KEY is not set")

    models = [settings.gemini_model, *settings.gemini_fallback_models]
    plan = [models[min(i, len(models) - 1)] for i in range(settings.gemini_max_attempts)]
    started = time.perf_counter()
    last_error = "unknown"
    for attempt, model in enumerate(plan, start=1):
        try:
            output = _invoke(model, schema, system, user)
            if output is None:
                raise ValueError("empty or unparseable structured output")
            if isinstance(output, dict):
                output = schema.model_validate(output)
            latency = round((time.perf_counter() - started) * 1000, 1)
            log.info(
                "Generated %s with %s (attempt %d, %.0f ms)",
                schema.__name__,
                model,
                attempt,
                latency,
            )
            return Generation(output, model, latency, attempt)
        except Exception as exc:  # noqa: BLE001 - classified below
            last_error = type(exc).__name__
            transient = _retryable(exc) or isinstance(exc, ValueError)
            log.warning(
                "Gemini %s attempt %d failed (%s)%s",
                model,
                attempt,
                last_error,
                "; retrying" if transient and attempt < len(plan) else "",
            )
            if not transient:
                raise ServiceError(
                    502, "generation_failed", "The language model request failed"
                ) from exc
            if attempt < len(plan):
                time.sleep(min(2 ** (attempt - 1), 8))
    raise ServiceError(
        503,
        "llm_unavailable",
        "The language model is busy or unavailable; please try again shortly",
        {"lastError": last_error},
    )
