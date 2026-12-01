"""Structured generation with Gemini via LangChain (`langchain-google-genai`) - D27.

Model chain: GEMINI_MODEL, then GEMINI_FALLBACK_MODELS, at most GEMINI_MAX_ATTEMPTS
calls in total. Failures are classified, because they need different handling:

- daily quota exhausted (429, "...PerDay..." quota)   -> that model is skipped until
  Google's daily reset (also for later reports); switch model immediately, no waiting
- per-minute rate limit (other 429 / RESOURCE_EXHAUSTED) -> wait for the server's
  Retry-After / retryDelay if it is short (<= GEMINI_MAX_RETRY_WAIT) and retry the same
  model; otherwise switch model at once
- model not found / retired (404 NOT_FOUND)               -> that model is skipped for the
  life of the process (Google retires models, e.g. "no longer available to new users")
- overloaded / server error / timeout / unparseable output -> short back-off, next model
- anything else (e.g. invalid key) -> fail fast

Every call's timeout is limited by the remaining job deadline, so a report can never
run past it, and LangChain's HTTP timeout cancels the in-flight request. Output is
constrained to a Pydantic schema (JSON-schema mode). Errors never contain the API key.
"""

import re
import threading
import time
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta

from pydantic import BaseModel

from app.core.config import get_settings
from app.core.errors import ServiceError
from app.core.logging import get_logger

log = get_logger("llm")

_RATE = ("429", "RESOURCE_EXHAUSTED", "rate limit", "Rate limit", "quota", "Quota")
_MODEL_GONE = re.compile(
    r"NOT_FOUND|ModelNotFound|no longer available|is not found for API version", re.IGNORECASE
)
_DAILY = re.compile(r"PerDay|per[ _-]?day|daily", re.IGNORECASE)
_TRANSIENT = (
    "503", "500", "502", "504", "UNAVAILABLE", "overloaded", "high demand", "INTERNAL",
    "DEADLINE_EXCEEDED", "timed out", "Timeout", "timeout", "ReadTimeout", "ConnectError",
)  # fmt: skip
_RETRY_DELAY = (
    re.compile(r"retryDelay['\"]?\s*[:=]\s*['\"]?(\d+(?:\.\d+)?)s", re.IGNORECASE),
    re.compile(r"retry in (\d+(?:\.\d+)?)\s*s", re.IGNORECASE),
    re.compile(r"Retry-After['\"]?\s*[:=]\s*['\"]?(\d+(?:\.\d+)?)", re.IGNORECASE),
)
_MIN_CALL_SECONDS = 5  # no point starting a call with less time than this left

# model -> UTC time when its daily quota resets
_exhausted: dict[str, datetime] = {}
# models Google reports as not found / retired (skipped until the service restarts)
_unavailable: set[str] = set()
_exhausted_lock = threading.Lock()


@dataclass
class Generation:
    output: BaseModel
    model: str
    latency_ms: float
    attempts: int
    events: list[str] = field(default_factory=list)  # what happened, for the report metadata


@dataclass
class Failure:
    kind: str  # daily_quota | rate_limited | model_unavailable | transient | bad_output | fatal
    retry_after: float | None = None


def _error_text(exc: BaseException) -> str:
    """Text of the exception and its causes (LangChain wraps the google-genai error)."""
    parts, seen = [], set()
    current: BaseException | None = exc
    while current is not None and id(current) not in seen:
        seen.add(id(current))
        parts.append(f"{type(current).__name__}: {current}")
        response = getattr(current, "response", None)
        headers = getattr(response, "headers", None)
        if headers and headers.get("retry-after"):
            parts.append(f"Retry-After: {headers.get('retry-after')}")
        current = current.__cause__ or current.__context__
    return " | ".join(parts)


def classify(exc: BaseException) -> Failure:
    if isinstance(exc, ValueError):  # empty / unparseable structured output
        return Failure("bad_output")
    text = _error_text(exc)
    retry_after = None
    for pattern in _RETRY_DELAY:
        match = pattern.search(text)
        if match:
            retry_after = float(match.group(1))
            break
    if _MODEL_GONE.search(text):
        return Failure("model_unavailable")
    if any(marker in text for marker in _RATE):
        if _DAILY.search(text):
            return Failure("daily_quota", retry_after)
        return Failure("rate_limited", retry_after)
    if any(marker in text for marker in _TRANSIENT):
        return Failure("transient", retry_after)
    return Failure("fatal")


def _next_reset(now: datetime) -> datetime:
    """Gemini daily quotas reset at midnight Pacific time; 08:00 UTC is midnight PST
    (an hour late during daylight saving time, which only errs on the safe side)."""
    reset = now.replace(hour=8, minute=0, second=0, microsecond=0)
    return reset if reset > now else reset + timedelta(days=1)


def mark_exhausted(model: str, now: datetime | None = None) -> None:
    now = now or datetime.now(UTC)
    with _exhausted_lock:
        _exhausted[model] = _next_reset(now)


def is_exhausted(model: str, now: datetime | None = None) -> bool:
    now = now or datetime.now(UTC)
    with _exhausted_lock:
        until = _exhausted.get(model)
        if until and until <= now:
            del _exhausted[model]
            return False
        return until is not None


def mark_unavailable(model: str) -> None:
    with _exhausted_lock:
        _unavailable.add(model)


def is_unavailable(model: str) -> bool:
    with _exhausted_lock:
        return model in _unavailable


def reset_quota_state() -> None:
    with _exhausted_lock:
        _exhausted.clear()
        _unavailable.clear()


def model_kwargs(model: str, primary: bool, timeout: float) -> dict:
    """ChatGoogleGenerativeAI arguments; the thinking budget applies to the primary only."""
    settings = get_settings()
    kwargs = {
        "model": model,
        "temperature": settings.gemini_temperature,
        "max_output_tokens": settings.gemini_max_output_tokens,
        "timeout": timeout,
        "max_retries": 0,  # retries and fallbacks are handled here
    }
    if primary and settings.gemini_thinking_budget >= 0:
        kwargs["thinking_budget"] = settings.gemini_thinking_budget
    return kwargs


def _invoke(
    model: str, schema: type[BaseModel], system: str, user: str, *, primary: bool, timeout: float
) -> BaseModel | None:
    """One model call. Tests replace this function."""
    from langchain_google_genai import ChatGoogleGenerativeAI

    chat = ChatGoogleGenerativeAI(
        google_api_key=get_settings().gemini_api_key, **model_kwargs(model, primary, timeout)
    )
    structured = chat.with_structured_output(schema, method="json_schema")
    return structured.invoke([("system", system), ("human", user)])


def generate(
    schema: type[BaseModel], system: str, user: str, *, deadline: float | None = None
) -> Generation:
    """Generate an instance of `schema`.

    `deadline` is a time.monotonic() value; no call starts or runs past it.
    """
    settings = get_settings()
    if not settings.gemini_configured:
        raise ServiceError(503, "gemini_not_configured", "GEMINI_API_KEY is not set")

    primary = settings.gemini_model
    chain = [m for m in dict.fromkeys([primary, *settings.gemini_fallback_models])]
    available = [m for m in chain if not is_exhausted(m) and not is_unavailable(m)]
    if not available and any(is_exhausted(m) for m in chain):
        raise ServiceError(
            429,
            "daily_quota_exhausted",
            "The free Gemini daily quota is used up for all configured models; "
            "it resets at midnight Pacific time",
        )
    if not available:
        raise ServiceError(
            503,
            "llm_unavailable",
            "None of the configured Gemini models is available; check GEMINI_MODEL and "
            "GEMINI_FALLBACK_MODELS",
        )

    started = time.perf_counter()
    deadline = deadline if deadline is not None else time.monotonic() + 3600
    events: list[str] = []
    attempts, index, last_kind = 0, 0, "unknown"

    while attempts < settings.gemini_max_attempts and index < len(available):
        remaining = deadline - time.monotonic()
        if remaining < _MIN_CALL_SECONDS:
            events.append("deadline reached")
            raise ServiceError(
                504,
                "deadline_exceeded",
                "The analysis ran out of time; please retry",
                {"events": events},
            )
        model = available[index]
        timeout = min(settings.gemini_timeout, remaining)
        attempts += 1
        try:
            output = _invoke(model, schema, system, user, primary=model == primary, timeout=timeout)
            if output is None:
                raise ValueError("empty or unparseable structured output")
            if isinstance(output, dict):
                output = schema.model_validate(output)
            latency = round((time.perf_counter() - started) * 1000, 1)
            events.append(f"{model}: ok")
            log.info(
                "Generated %s with %s (attempt %d, %.0f ms)",
                schema.__name__,
                model,
                attempts,
                latency,
            )
            return Generation(output, model, latency, attempts, events)
        except Exception as exc:  # noqa: BLE001 - classified below
            failure = classify(exc)
            last_kind = failure.kind
            events.append(f"{model}: {failure.kind}")
            log.warning("Gemini %s attempt %d failed: %s", model, attempts, failure.kind)

            if failure.kind == "fatal":
                raise ServiceError(
                    502, "generation_failed", "The language model request failed"
                ) from exc
            if failure.kind == "daily_quota":
                mark_exhausted(model)
                index += 1  # switch at once; waiting would not help today
                continue
            if failure.kind == "model_unavailable":
                mark_unavailable(model)
                log.warning("Gemini model %s is not available; skipping it from now on", model)
                index += 1
                continue
            remaining = deadline - time.monotonic()
            if failure.kind == "rate_limited":
                wait = failure.retry_after if failure.retry_after is not None else 2.0
                if wait <= settings.gemini_max_retry_wait and wait < remaining - _MIN_CALL_SECONDS:
                    time.sleep(wait)  # respect Retry-After, then retry the same model
                else:
                    index += 1
                continue
            # transient / bad output: short back-off, then the next model (stay on the last)
            time.sleep(max(0.0, min(2 ** (attempts - 1), 8, remaining - _MIN_CALL_SECONDS)))
            index = min(index + 1, len(available) - 1)

    if all(is_exhausted(m) or is_unavailable(m) for m in chain) and any(
        is_exhausted(m) for m in chain
    ):
        raise ServiceError(
            429,
            "daily_quota_exhausted",
            "The free Gemini daily quota is used up for all configured models; "
            "it resets at midnight Pacific time",
            {"events": events},
        )
    raise ServiceError(
        503,
        "llm_unavailable",
        "The language model is busy or unavailable; please try again shortly",
        {"lastError": last_kind, "events": events},
    )
