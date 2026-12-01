"""Shared pytest fixtures.

Tests never touch real data or external APIs: ChromaDB, uploads and BM25 snapshots
use temporary folders, the internal key is a test value, Gemini is mocked and the
embedding model is replaced by a fast deterministic fake (unless a test opts in).
"""

import hashlib
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

TEST_KEY = "test-internal-key-0123456789abcdef0123456789"
MACHINE = {"category": "cnc_machine", "manufacturer": "Haas", "model": "ST-20"}

SCRIPTS_DIR = Path(__file__).resolve().parents[1] / "scripts"


def fake_embed(texts, input_type="passage"):
    """Deterministic 384-dim unit vectors derived from the text hash."""
    vectors = []
    for text in texts:
        digest = hashlib.sha256(text.encode()).digest() * 12  # 384 bytes
        vec = [(b - 127.5) / 127.5 for b in digest[:384]]
        norm = sum(v * v for v in vec) ** 0.5
        vectors.append([v / norm for v in vec])
    return vectors


@pytest.fixture
def env(tmp_path, monkeypatch):
    """Isolated settings + fresh singletons for one test."""
    uploads = tmp_path / "uploads"
    uploads.mkdir()
    monkeypatch.setenv("INTERNAL_API_KEY", TEST_KEY)
    monkeypatch.setenv("CHROMA_PERSIST_DIR", str(tmp_path / "chroma"))
    monkeypatch.setenv("UPLOAD_DIR", str(uploads))
    monkeypatch.setenv("BM25_CACHE_DIR", str(tmp_path / "bm25"))
    monkeypatch.setenv("MAX_REQUEST_BYTES", "4096")
    monkeypatch.setenv("PRELOAD_MODELS", "false")
    monkeypatch.setenv("AI_CALLBACK_URL", "")
    # Tests must never spend real Tavily credits or touch the real web cache, even if
    # ai-service/.env holds a key (web tests opt in to a fake key + fake transport).
    monkeypatch.setenv("TAVILY_API_KEY", "")
    monkeypatch.setenv("GEMINI_API_KEY", "")
    monkeypatch.setenv("WEB_CACHE_DIR", str(tmp_path / "web_cache"))
    # Fake embeddings have ~0 similarity to everything; the floor is tested explicitly.
    monkeypatch.setenv("MIN_DENSE_SIMILARITY", "-1")

    from app.core.config import get_settings
    from app.rag import vector_store
    from app.rag.bm25_index import bm25_manager
    from app.rag.embeddings import embedder
    from app.services.ingestion import ingestion_service

    get_settings.cache_clear()
    vector_store.get_chroma_client.cache_clear()
    bm25_manager._indexes.clear()
    bm25_manager._stale.clear()
    ingestion_service._jobs.clear()
    monkeypatch.setattr(embedder, "embed", fake_embed)
    # Belt and braces: any real Tavily call in a test fails loudly instead of spending.
    from app.web import search

    real_tavily = search._tavily

    def no_real_web():
        if get_settings().tavily_configured:
            raise AssertionError("tests must not call the real Tavily API")
        return real_tavily()  # raises "tavily_not_configured" without any network use

    monkeypatch.setattr(search, "_tavily", no_real_web)
    search.reset_client()

    # The same for Gemini: tests that need a model replace llm._invoke with a fake.
    from app.services import llm

    def no_real_llm(*_args, **_kwargs):
        raise AssertionError("tests must not call the real Gemini API")

    monkeypatch.setattr(llm, "_invoke", no_real_llm)
    llm.reset_quota_state()  # remembered daily-quota exhaustion is process-wide

    yield {"uploads": uploads, "tmp": tmp_path}

    get_settings.cache_clear()
    vector_store.get_chroma_client.cache_clear()


@pytest.fixture
def client(env):
    from app.main import create_app

    with TestClient(create_app()) as test_client:
        yield test_client


@pytest.fixture
def auth():
    return {"X-Internal-API-Key": TEST_KEY}


@pytest.fixture(scope="session")
def sample_pdfs(tmp_path_factory):
    """The synthetic manuals produced by scripts/make_sample_manuals.py."""
    out = tmp_path_factory.mktemp("samples")
    sys.path.insert(0, str(SCRIPTS_DIR))
    import make_sample_manuals

    make_sample_manuals.main(str(out))
    return {p.name: p for p in out.iterdir()}
