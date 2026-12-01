import pytest

from tests.conftest import MACHINE

# (method, path, valid body, phase) for every internal endpoint. Endpoints of phases
# already built are only used for the authentication checks.
STUBS = [
    (
        "post",
        "/internal/ingest",
        {"documentId": "d1", "userId": "u1", "filePath": "u1/a.pdf", "title": "Manual"},
        6,
    ),
    ("delete", "/internal/documents/d1?userId=u1", None, 6),
    ("post", "/internal/embed", {"texts": ["spindle overheating"]}, 6),
    (
        "post",
        "/internal/retrieve/kb",
        {"query": "spindle alarm", "filters": {"userId": "u1"}},
        7,
    ),
    (
        "post",
        "/internal/retrieve/hybrid",
        {"query": "spindle alarm", "filters": {"userId": "u1"}, "machine": MACHINE},
        7,
    ),
    (
        "post",
        "/internal/rerank",
        {"query": "spindle alarm", "passages": [{"id": "c1", "text": "check coolant"}]},
        7,
    ),
    ("post", "/internal/search/web", {"machine": MACHINE, "errorCode": "ALM 2104"}, 8),
    (
        "post",
        "/internal/report",
        {
            "sessionId": "s1",
            "userId": "u1",
            "machine": MACHINE,
            "problemDescription": "Spindle overheats after 20 minutes",
            "symptoms": ["burning smell"],
        },
        9,
    ),
    (
        "post",
        "/internal/generate",
        {"sessionId": "s1", "userId": "u1", "question": "What next?", "machine": MACHINE},
        10,
    ),
]


def _call(client, method, path, body=None, headers=None):
    return client.request(method.upper(), path, json=body, headers=headers or {})


@pytest.mark.parametrize("method,path,body,_phase", STUBS)
def test_internal_routes_require_key(client, method, path, body, _phase):
    response = _call(client, method, path, body)
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "unauthorized"


@pytest.mark.parametrize("method,path,body,_phase", STUBS)
def test_internal_routes_reject_wrong_key(client, method, path, body, _phase):
    response = _call(client, method, path, body, {"X-Internal-API-Key": "x" * 40})
    assert response.status_code == 401


@pytest.mark.parametrize("method,path,body,phase", [s for s in STUBS if s[3] > 9])
def test_stubs_validate_then_return_501(client, auth, method, path, body, phase):
    response = _call(client, method, path, body, auth)
    assert response.status_code == 501, response.text
    error = response.json()["error"]
    assert error["code"] == "not_implemented"
    assert error["details"] == {"phase": phase}


def test_validation_errors_are_reported_per_field(client, auth):
    response = client.post(
        "/internal/report",
        json={"sessionId": "s1", "userId": "u1", "machine": {"category": "spaceship"}},
        headers=auth,
    )
    assert response.status_code == 422
    body = response.json()
    assert body["error"]["code"] == "validation_error"
    fields = {d["field"] for d in body["error"]["details"]}
    assert {"machine.category", "machine.manufacturer", "problemDescription"} <= fields


def test_unknown_fields_are_rejected(client, auth):
    response = client.post(
        "/internal/embed", json={"texts": ["a"], "unexpected": True}, headers=auth
    )
    assert response.status_code == 422
    assert response.json()["error"]["details"][0]["field"] == "unexpected"


def test_status_endpoint_uses_gemini_check(client, auth, monkeypatch):
    from app.services import gemini

    monkeypatch.setattr(
        gemini, "check_status", lambda force=False: {"configured": True, "reachable": True}
    )
    response = client.get("/internal/status", headers=auth)
    assert response.status_code == 200
    assert response.json()["gemini"]["reachable"] is True
    assert client.get("/internal/status").status_code == 401


def test_oversized_body_rejected_by_content_length(client, auth):
    response = client.post("/internal/embed", json={"texts": ["x" * 5000]}, headers=auth)
    assert response.status_code == 413
    assert response.json()["error"]["code"] == "payload_too_large"


def test_oversized_streamed_body_rejected(client, auth):
    def chunks():
        for _ in range(10):
            yield b"x" * 1000

    response = client.post(
        "/internal/embed",
        content=chunks(),
        headers={**auth, "Content-Type": "application/json"},
    )
    assert response.status_code == 413
