from fastapi.testclient import TestClient

from app.core.config import get_settings


def test_health_reports_chromadb(tmp_path, monkeypatch):
    # Use a throwaway ChromaDB directory so tests never touch real data.
    monkeypatch.setenv("CHROMA_PERSIST_DIR", str(tmp_path / "chroma"))
    get_settings.cache_clear()

    from app.rag import vector_store

    vector_store.get_chroma_client.cache_clear()

    from app.main import app

    with TestClient(app) as client:
        response = client.get("/health")

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["chromadb"]["status"] == "ok"
    assert body["chromadb"]["chunks"] == 0

    get_settings.cache_clear()
    vector_store.get_chroma_client.cache_clear()
