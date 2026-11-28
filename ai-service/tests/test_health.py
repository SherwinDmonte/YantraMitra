def test_health_reports_components(client):
    response = client.get("/health")

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["components"]["chromadb"]["status"] == "ok"
    assert body["components"]["chromadb"]["chunks"] == 0
    assert body["components"]["bm25_index"]["status"] == "ready"
    assert body["components"]["embedding_model"]["status"] == "not_loaded"  # preload off in tests
    # Health never exposes secrets, only whether they are configured.
    assert "gemini_api_key" not in response.text.lower()


def test_request_id_is_returned_and_propagated(client):
    response = client.get("/health", headers={"X-Request-ID": "abc123"})
    assert response.headers["X-Request-ID"] == "abc123"
    assert len(client.get("/health").headers["X-Request-ID"]) == 12


def test_unknown_route_uses_error_format(client):
    response = client.get("/nope")
    assert response.status_code == 404
    assert response.json() == {
        "success": False,
        "error": {"code": "not_found", "message": "Not Found"},
    }


def test_openapi_docs_available(client):
    assert client.get("/docs").status_code == 200
    paths = client.get("/openapi.json").json()["paths"]
    assert "/internal/report" in paths and "/internal/retrieve/hybrid" in paths
