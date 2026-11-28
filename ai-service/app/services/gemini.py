"""Google Gemini access.

Phase 5 provides only a connectivity / configuration check. Answer and report
generation (via LangChain) is added in Phase 9.
"""

import time
from functools import lru_cache

from google import genai
from google.genai import errors as genai_errors

from app.core.config import get_settings
from app.core.logging import get_logger

log = get_logger("gemini")

_STATUS_TTL_SECONDS = 300
_status_cache: dict = {"checked_at": 0.0, "result": None}


@lru_cache
def get_client() -> genai.Client:
    return genai.Client(api_key=get_settings().gemini_api_key)


def _model_status(client: genai.Client, model: str) -> dict:
    """Look up model metadata (no tokens are generated, so this costs no quota)."""
    try:
        info = client.models.get(model=model)
        return {"model": model, "available": True, "display_name": info.display_name}
    except genai_errors.APIError as exc:
        return {"model": model, "available": False, "error": f"{exc.code} {exc.status}"}


def check_status(force: bool = False) -> dict:
    """Is Gemini configured, is the key accepted, and do the configured models exist?

    Cached for five minutes so frequent status polling never hammers the API.
    """
    settings = get_settings()
    if not settings.gemini_configured:
        return {"configured": False, "reachable": False, "message": "GEMINI_API_KEY is not set"}

    now = time.monotonic()
    cached = _status_cache["result"]
    if cached and not force and now - _status_cache["checked_at"] < _STATUS_TTL_SECONDS:
        return {**cached, "cached": True}

    client = get_client()
    primary = _model_status(client, settings.gemini_model)
    fallbacks = [_model_status(client, m) for m in settings.gemini_fallback_models]

    result = {
        "configured": True,
        "reachable": primary["available"] or any(f["available"] for f in fallbacks),
        "primary": primary,
        "fallbacks": fallbacks,
        "cached": False,
    }
    if not result["reachable"]:
        log.warning("Gemini check failed: %s", primary.get("error"))
    _status_cache.update(checked_at=now, result=result)
    return result
