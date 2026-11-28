"""Phase 1 smoke test for ChromaDB persistence and rank_bm25.

The ChromaDB check runs in two separate Python processes so it proves that data
survives a restart:

    1. "write"  - a child process adds a test record to a test collection
    2. "verify" - a new child process reopens the store and reads it back

It uses a throwaway persist directory (never the real storage/chroma data),
which is deleted when the test finishes.

Usage (from ai-service/):
    .venv\\Scripts\\python scripts\\smoke_test.py
"""

import functools
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

print = functools.partial(print, flush=True)  # noqa: A001 - keep output ordered across processes

TEST_COLLECTION = "smoke-test-collection"
TEST_ID = "smoke-doc:0"
TEST_TEXT = "Spindle overheating alarm E-012 on CNC lathe model XL-200"
TEST_VECTOR = [0.1, 0.2, 0.3, 0.4]
TEST_META = {"document_id": "smoke-doc", "error_codes": "E-012", "manufacturer": "TestCo"}


def chroma_write() -> None:
    from app.rag.vector_store import get_chroma_client, get_collection

    client = get_chroma_client()
    try:
        client.delete_collection(TEST_COLLECTION)
    except Exception:  # noqa: BLE001 - collection may not exist yet
        pass
    col = get_collection(TEST_COLLECTION)
    col.upsert(
        ids=[TEST_ID], documents=[TEST_TEXT], embeddings=[TEST_VECTOR], metadatas=[TEST_META]
    )
    print(f"  [write]  stored 1 record in '{TEST_COLLECTION}'")


def chroma_verify() -> None:
    from app.rag.vector_store import get_chroma_client, get_collection

    col = get_collection(TEST_COLLECTION)
    got = col.get(ids=[TEST_ID], include=["documents", "metadatas"])
    assert got["ids"] == [TEST_ID], f"record not persisted: {got}"
    assert got["documents"][0] == TEST_TEXT
    assert got["metadatas"][0]["error_codes"] == "E-012"

    # Similarity query with a metadata filter (the pattern used in Phase 7).
    res = col.query(query_embeddings=[TEST_VECTOR], n_results=1, where={"manufacturer": "TestCo"})
    assert res["ids"][0] == [TEST_ID], f"filtered query failed: {res}"
    print("  [verify] record survived restart; filtered similarity query OK")

    get_chroma_client().delete_collection(TEST_COLLECTION)
    print("  [verify] deleted test collection")


def bm25_check() -> None:
    from rank_bm25 import BM25Okapi

    corpus = [
        "spindle overheating alarm e-012 check coolant flow",
        "hydraulic pump pressure drop inspect relief valve",
        "conveyor belt misalignment adjust tracking rollers",
    ]
    bm25 = BM25Okapi([doc.split() for doc in corpus])
    scores = bm25.get_scores("alarm e-012".split())
    best = max(range(len(corpus)), key=lambda i: scores[i])
    assert best == 0 and scores[0] > 0, f"unexpected BM25 ranking: {scores}"
    print(
        f"  [bm25]   exact error-code query ranked the correct chunk first (score={scores[0]:.3f})"
    )


def run_child(mode: str, persist_dir: str) -> None:
    env = {**os.environ, "CHROMA_PERSIST_DIR": persist_dir}
    subprocess.run([sys.executable, __file__, mode], check=True, env=env)


if __name__ == "__main__":
    if len(sys.argv) > 1:
        {"write": chroma_write, "verify": chroma_verify}[sys.argv[1]]()
        sys.exit(0)

    print("ChromaDB persistence test:")
    tmp_dir = tempfile.mkdtemp(prefix="yantramitra-chroma-smoke-")
    try:
        run_child("write", tmp_dir)
        run_child("verify", tmp_dir)
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)
    print("  [verify] removed temporary persist directory")
    print("rank_bm25 test:")
    bm25_check()
    print("ALL SMOKE TESTS PASSED")
