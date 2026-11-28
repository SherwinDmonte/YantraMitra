"""Shared pytest fixtures.

Tests never touch real data or external APIs: ChromaDB uses a temporary folder,
the internal key is a test value and Gemini calls are mocked.
"""

import pytest
from fastapi.testclient import TestClient

TEST_KEY = "test-internal-key-0123456789abcdef0123456789"


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("INTERNAL_API_KEY", TEST_KEY)
    monkeypatch.setenv("CHROMA_PERSIST_DIR", str(tmp_path / "chroma"))
    monkeypatch.setenv("MAX_REQUEST_BYTES", "4096")

    from app.core.config import get_settings
    from app.rag import vector_store

    get_settings.cache_clear()
    vector_store.get_chroma_client.cache_clear()

    from app.main import create_app

    with TestClient(create_app()) as test_client:
        yield test_client

    get_settings.cache_clear()
    vector_store.get_chroma_client.cache_clear()


@pytest.fixture
def auth():
    return {"X-Internal-API-Key": TEST_KEY}


MACHINE = {"category": "cnc_machine", "manufacturer": "Haas", "model": "ST-20"}
