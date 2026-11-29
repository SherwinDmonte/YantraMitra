"""End-to-end ingestion through the internal API (fake embeddings, temp storage)."""

import shutil
import time

import pytest

VORTEX = "vortex-vl200-lathe-operator-manual.pdf"
AQUAFLOW = "aquaflow-cp50-pump-service-guide.pdf"


def _place(env, sample_pdfs, name, user="u1"):
    target_dir = env["uploads"] / user
    target_dir.mkdir(exist_ok=True)
    shutil.copy(sample_pdfs[name], target_dir / name)
    return f"{user}/{name}"


def _ingest(client, auth, doc_id, path, user="u1", **extra):
    body = {"documentId": doc_id, "userId": user, "filePath": path, "title": doc_id, **extra}
    return client.post("/internal/ingest", json=body, headers=auth)


def _wait(client, auth, doc_id, timeout=30):
    deadline = time.time() + timeout
    while time.time() < deadline:
        job = client.get(f"/internal/documents/{doc_id}/status", headers=auth).json()["job"]
        if job["status"] in ("indexed", "failed"):
            return job
        time.sleep(0.1)
    pytest.fail("ingestion did not finish in time")


def _chunks(client, auth, user="u1", doc=None):
    params = {"userId": user, "limit": 200, **({"documentId": doc} if doc else {})}
    return client.get("/internal/debug/chunks", params=params, headers=auth).json()


def test_ingest_indexes_document_with_metadata(client, auth, env, sample_pdfs):
    path = _place(env, sample_pdfs, VORTEX)
    response = _ingest(
        client,
        auth,
        "doc1",
        path,
        manufacturer="Vortex",
        model="VL-200",
        category="cnc_machine",
        revision="C",
    )
    assert response.status_code == 202
    assert response.json()["status"] == "queued"

    job = _wait(client, auth, "doc1")
    assert job["status"] == "indexed", job
    assert job["chunkCount"] > 0 and job["pageCount"] >= 2

    stored = _chunks(client, auth, doc="doc1")
    assert stored["total"] == job["chunkCount"]
    meta = stored["chunks"][0]["metadata"]
    assert meta["document_id"] == "doc1" and meta["user_id"] == "u1"
    assert meta["manufacturer"] == "Vortex" and meta["model_lc"] == "vl-200"
    assert meta["category"] == "cnc_machine" and meta["revision"] == "C"
    assert [c["id"] for c in stored["chunks"]][:2] == ["doc1:0", "doc1:1"]
    assert any("|ALM2104|" in c["metadata"]["error_codes"] for c in stored["chunks"])

    health = client.get("/health").json()["components"]
    assert health["chromadb"]["chunks"] == job["chunkCount"]


def test_bm25_finds_exact_error_code_and_respects_users(client, auth, env, sample_pdfs):
    from app.rag.bm25_index import bm25_manager

    assert _ingest(client, auth, "v1", _place(env, sample_pdfs, VORTEX)).status_code == 202
    _wait(client, auth, "v1")
    _ingest(client, auth, "a1", _place(env, sample_pdfs, AQUAFLOW, user="u2"), user="u2")
    _wait(client, auth, "a1")

    hits = bm25_manager.search("u1", "alarm 2104 spindle temperature", top_k=3)
    assert hits and hits[0][0].startswith("v1:")
    top_text = _chunks(client, auth)["chunks"]
    assert any("ALM 2104" in c["text"] for c in top_text if c["id"] == hits[0][0])

    # Spelling variants of the code still match.
    assert bm25_manager.search("u1", "ALM-2104")[0][0] == hits[0][0]
    # User u1 never sees user u2's pump manual.
    assert all(
        cid.startswith("v1:") for cid, _ in bm25_manager.search("u1", "F07 discharge pressure")
    )
    assert bm25_manager.search("u2", "F07 discharge pressure")[0][0].startswith("a1:")


def test_reindex_replaces_chunks_without_orphans(client, auth, env, sample_pdfs):
    path = _place(env, sample_pdfs, VORTEX)
    _ingest(client, auth, "doc1", path)
    first = _wait(client, auth, "doc1")["chunkCount"]

    _ingest(client, auth, "doc1", path, replaceExisting=True)
    second = _wait(client, auth, "doc1")
    assert second["status"] == "indexed"
    assert _chunks(client, auth, doc="doc1")["total"] == first == second["chunkCount"]


def test_delete_removes_all_chunks_and_bm25_entries(client, auth, env, sample_pdfs):
    from app.rag.bm25_index import bm25_manager

    _ingest(client, auth, "doc1", _place(env, sample_pdfs, VORTEX))
    _wait(client, auth, "doc1")
    assert bm25_manager.search("u1", "ALM 2104")

    response = client.delete("/internal/documents/doc1", params={"userId": "u1"}, headers=auth)
    assert response.status_code == 200
    assert response.json()["deletedChunks"] > 0
    assert _chunks(client, auth)["total"] == 0
    assert bm25_manager.search("u1", "ALM 2104") == []

    # Deleting with the wrong owner removes nothing.
    _ingest(client, auth, "doc2", _place(env, sample_pdfs, VORTEX))
    _wait(client, auth, "doc2")
    wrong = client.delete("/internal/documents/doc2", params={"userId": "intruder"}, headers=auth)
    assert wrong.json()["deletedChunks"] == 0
    assert _chunks(client, auth, doc="doc2")["total"] > 0


@pytest.mark.parametrize(
    "path,code",
    [
        ("../../etc/passwd.pdf", "invalid_path"),
        ("u1/missing.pdf", "file_not_found"),
    ],
)
def test_ingest_rejects_bad_paths(client, auth, path, code):
    response = _ingest(client, auth, "x", path)
    assert response.json()["error"]["code"] == code


def test_ingest_rejects_absolute_path_outside_uploads(client, auth, env, sample_pdfs):
    outside = env["tmp"] / "outside.pdf"
    shutil.copy(sample_pdfs[VORTEX], outside)
    assert _ingest(client, auth, "x", str(outside)).json()["error"]["code"] == "invalid_path"


@pytest.mark.parametrize(
    "name,message",
    [("scanned-manual-no-text.pdf", "scanned"), ("not-really-a.pdf", "Could not open PDF")],
)
def test_unreadable_pdfs_fail_with_clear_reason(client, auth, env, sample_pdfs, name, message):
    _ingest(client, auth, "bad", _place(env, sample_pdfs, name))
    job = _wait(client, auth, "bad")
    assert job["status"] == "failed"
    assert message in job["error"]
    assert _chunks(client, auth)["total"] == 0


def test_duplicate_submission_while_processing_is_rejected(
    client, auth, env, sample_pdfs, monkeypatch
):
    from app.rag.embeddings import embedder
    from tests.conftest import fake_embed

    monkeypatch.setattr(
        embedder, "embed", lambda t, k="passage": (time.sleep(0.5), fake_embed(t))[1]
    )
    path = _place(env, sample_pdfs, VORTEX)
    assert _ingest(client, auth, "doc1", path).status_code == 202
    second = _ingest(client, auth, "doc1", path)
    assert second.status_code == 409
    _wait(client, auth, "doc1")


def test_bm25_snapshot_reused_after_restart(client, auth, env, sample_pdfs):
    from app.rag.bm25_index import bm25_manager

    _ingest(client, auth, "doc1", _place(env, sample_pdfs, VORTEX))
    _wait(client, auth, "doc1")
    before = bm25_manager.search("u1", "ALM 2104")
    assert list((env["tmp"] / "bm25").glob("*.pkl"))

    bm25_manager._indexes.clear()  # simulate a restart: memory gone, snapshot on disk
    assert bm25_manager.search("u1", "ALM 2104") == before


def test_embed_endpoint(client, auth):
    response = client.post(
        "/internal/embed", json={"texts": ["spindle"], "inputType": "query"}, headers=auth
    )
    assert response.status_code == 200
    assert response.json()["dimension"] == 384
