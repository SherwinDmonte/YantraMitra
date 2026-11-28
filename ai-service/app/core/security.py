"""Shared-secret authentication for internal (Express → FastAPI) calls."""

import secrets

from fastapi import Depends, HTTPException, status
from fastapi.security import APIKeyHeader

from app.core.config import Settings, get_settings

INTERNAL_KEY_HEADER = "X-Internal-API-Key"

# auto_error=False so we can return our own consistent 401 body.
_api_key_header = APIKeyHeader(name=INTERNAL_KEY_HEADER, auto_error=False)


def require_internal_key(
    provided: str | None = Depends(_api_key_header),
    settings: Settings = Depends(get_settings),
) -> None:
    """Reject the request unless it carries the correct internal API key.

    Uses a constant-time comparison so the key cannot be guessed from response timing.
    """
    if not provided or not secrets.compare_digest(
        provided.encode(), settings.internal_api_key.encode()
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or invalid internal API key",
        )
