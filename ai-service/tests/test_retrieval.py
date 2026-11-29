"""Phase 7: query understanding, fusion, filters and the hybrid retrieval endpoints.

Embeddings are the deterministic fake from conftest (so dense ranks are arbitrary)
and the cross-encoder is replaced by a word-overlap scorer; the tests check the
pipeline mechanics, not model quality (that is the evaluation script's job).
"""

import re

import pytest

from app.rag import filters, fusion
from app.rag.error_codes import code_key, code_pattern, code_variants
from app.rag.query_builder import build_query, extract_entities
from app.rag.tokenizer import query_tokens, tokenize
from app.schemas.common import MachineContext, MetadataFilter
from tests.test_ingestion import AQUAFLOW, VORTEX, _ingest, _place, _wait

VORTEX_MACHINE = {"category": "cnc_machine", "manufacturer": "Vortex", "model": "VL-200"}

# ------------------------------------------------------------------ normalisation


@pytest.mark.parametrize("raw", ["E012", "E-012", "E 12", "e12", "e_012"])
def test_code_key_unifies_formats_and_leading_zeros(raw):
    assert code_key(raw) == "E12"


def test_code_key_long_forms_and_bare_numbers():
    assert code_key("Alarm 2104") == code_key("ALM-2104") == "ALM2104"
    assert code_key("025201") == code_key("25201") == "25201"
    assert code_variants("E-012") == ["e012", "e12"]


@pytest.mark.parametrize("text", ["see E-012 now", "fault e 12.", "(E012)", "E_12"])
def test_code_pattern_finds_any_spelling(text):
    assert code_pattern("E12").search(text)


@pytest.mark.parametrize("text", ["E120 is different", "CODE12", "AE12", "E1234"])
def test_code_pattern_does_not_match_other_codes(text):
    assert not code_pattern("E12").search(text)


def test_code_pattern_matches_long_prefix_and_bare_alarm_numbers():
    assert code_pattern("ALM2104").search("Alarm 2104 spindle overtemperature")
    assert code_pattern("25201").search("alarm 25201 axis waiting")
    assert not code_pattern("25201").search("alarm 252010")


# ------------------------------------------------------------------ tokeniser


def test_tokenizer_keeps_identifiers_and_adds_code_variants():
    tokens = tokenize("Replace bolt M8x1.25 after fault E-012")
    assert "m8x1.25" in tokens
    assert {"e-012", "e012", "e12"} <= set(tokens)


def test_plurals_fold_but_identifiers_and_short_words_do_not():
    assert tokenize("Settings of safety valves, batteries") == [
        "setting",
        "safety",
        "valve",
        "battery",
    ]
    assert tokenize("axis bus pass gas") == ["axis", "bus", "pass", "gas"]
    # Identifiers with digits are left exactly as written.
    assert {"6205-2rs", "2rs"} <= set(tokenize("bearing 6205-2RS"))


def test_loosely_typed_code_matches_indexed_code():
    # A user typing "E 12" must hit a chunk that says "E-012".
    assert set(query_tokens("spindle stops", ["E 12"])) & set(tokenize("E-012 overcurrent"))


# ------------------------------------------------------------------ fusion


def test_rrf_sums_reciprocal_ranks():
    scores = fusion.rrf([["a", "b", "c"], ["b", "c", "d"]], k=60)
    assert scores["b"] == pytest.approx(1 / 62 + 1 / 61)
    assert scores["a"] == pytest.approx(1 / 61)
    assert scores["d"] == pytest.approx(1 / 63)
    assert max(scores, key=scores.get) == "b"


def test_rrf_single_list_keeps_order_and_empty_lists_are_ignored():
    scores = fusion.rrf([["x", "y"], []], k=1)
    assert scores == {"x": pytest.approx(0.5), "y": pytest.approx(1 / 3)}


def test_compatibility_factors():
    meta = {"manufacturer": "Atlas Copco", "model": "GA250"}
    assert fusion.compatibility(meta, "atlas copco", "GA 250") == 1.0
    assert fusion.compatibility(meta, "Atlas Copco", "GA90") == fusion.SAME_MAKER_OTHER_MODEL
    assert fusion.compatibility(meta, "Kaeser", "SK 22") == fusion.OTHER_MANUFACTURER
    assert fusion.compatibility({}, "Kaeser", "SK 22") == 1.0  # unknown is not penalised
    assert fusion.compatibility(meta, None, None) == 1.0


def test_exact_match_uses_metadata_and_text():
    assert fusion.has_error_code("no code here", {"error_codes": "|E012|"}, ["E 12"])
    assert fusion.has_error_code("Alarm 2104 occurred", {}, ["ALM-2104"])
    assert not fusion.has_error_code("E120", {"error_codes": "|E120|"}, ["E12"])
    assert fusion.has_identifier("Connect terminal X122 pin 3", ["x122"])


# ------------------------------------------------------------------ filters


def test_filters_build_matching_chroma_and_python_conditions():
    f = MetadataFilter(user_id="u1", manufacturer="Siemens", category="cnc_machine")
    assert filters.chroma_where(f) == {
        "$and": [
            {"user_id": {"$eq": "u1"}},
            {"manufacturer_lc": {"$eq": "siemens"}},
            {"category": {"$eq": "cnc_machine"}},
        ]
    }
    keep = filters.predicate(f)
    assert keep({"user_id": "u1", "manufacturer_lc": "siemens", "category": "cnc_machine"})
    assert not keep({"user_id": "u2", "manufacturer_lc": "siemens", "category": "cnc_machine"})
    assert not keep({"user_id": "u1", "manufacturer_lc": "abb", "category": "cnc_machine"})


def test_single_filter_is_not_wrapped_and_document_ids_use_in():
    assert filters.chroma_where(MetadataFilter(user_id="u1")) == {"user_id": {"$eq": "u1"}}
    f = MetadataFilter(user_id="u1", document_ids=["d1", "d2"])
    assert {"document_id": {"$in": ["d1", "d2"]}} in filters.chroma_where(f)["$and"]
    assert filters.predicate(f)({"user_id": "u1", "document_id": "d2"})
    assert not filters.predicate(f)({"user_id": "u1", "document_id": "d3"})


# ------------------------------------------------------------------ query builder


def test_query_builder_adds_codes_and_machine_context():
    machine = MachineContext(**VORTEX_MACHINE)
    plan = build_query("spindle gets hot", machine, ["ALM-2104"])
    assert plan.error_codes == ["ALM2104"]
    assert plan.search_text == "Error code ALM2104: spindle gets hot"
    assert plan.machine_context == "Vortex VL-200 (cnc machine)"
    assert plan.entities.source == "machine"


def test_query_builder_does_not_repeat_a_code_already_in_the_text():
    plan = build_query("what does ALM 2104 mean", None, ["ALM2104"])
    assert plan.search_text == "what does ALM 2104 mean"


def test_entity_detection_from_text_and_known_documents():
    entities = extract_entities(
        "Bosch Rexroth power unit on our GA 250 shows high oil temperature, check X122 and F1.12",
        known_manufacturers={"Atlas Copco"},
        known_models={"GA250", "IRB 14000"},
    )
    assert entities.manufacturer == "Bosch Rexroth"  # longest name wins over "Rexroth"
    assert entities.model == "GA250"
    assert entities.category == "hydraulic_system"
    assert {"X122", "F1.12"} <= set(entities.identifiers)
    assert {"temperature", "oil"} <= set(entities.terms)


def test_model_detected_by_distinctive_part():
    entities = extract_entities("calibrate axis 7 on the 14000", known_models={"IRB 14000"})
    assert entities.model == "IRB 14000"


# ------------------------------------------------------------------ endpoints


def _fake_rerank(query, passages):
    """Share of query words found in the passage (stand-in for the cross-encoder)."""
    words = {w for w in re.findall(r"[a-z0-9]+", query.lower()) if len(w) > 2}
    return [
        round(len(words & set(re.findall(r"[a-z0-9]+", p.lower()))) / max(len(words), 1), 4)
        for p in passages
    ]


@pytest.fixture
def kb(client, auth, env, sample_pdfs, monkeypatch):
    """Both sample manuals indexed for user u1, with the fake reranker."""
    from app.rag.reranker import reranker

    monkeypatch.setattr(reranker, "score", _fake_rerank)
    docs = [
        ("lathe", VORTEX, {"manufacturer": "Vortex", "model": "VL-200", "category": "cnc_machine"}),
        ("pump", AQUAFLOW, {"manufacturer": "AquaFlow", "model": "CP-50", "category": "pump"}),
    ]
    for doc_id, name, meta in docs:
        assert _ingest(client, auth, doc_id, _place(env, sample_pdfs, name), **meta).status_code
        assert _wait(client, auth, doc_id)["status"] == "indexed"
    return client


def _hybrid(client, auth, **body):
    payload = {"filters": {"userId": "u1"}, **body}
    response = client.post("/internal/retrieve/hybrid", json=payload, headers=auth)
    assert response.status_code == 200, response.text
    return response.json()


def test_hybrid_ranks_the_exact_error_code_first(kb, auth):
    data = _hybrid(
        kb, auth, query="spindle overheating", errorCode="alm-2104", machine=VORTEX_MACHINE
    )
    stats, top = data["stats"], data["chunks"][0]
    assert stats["rerankerUsed"] and stats["denseCandidates"] and stats["bm25Candidates"]
    assert "ALM 2104" in top["text"]
    assert top["scores"]["exactMatch"] is True
    assert top["scores"]["compatibility"] == 1.0
    assert top["source"]["documentId"] == "lathe" and top["source"]["pageStart"] >= 1
    assert "ALM2104" in top["errorCodes"]


def test_loosely_typed_code_finds_padded_code(kb, auth):
    data = _hybrid(kb, auth, query="pump pressure problem", errorCode="F 7")
    assert "F07" in data["chunks"][0]["text"]


def test_other_machine_evidence_is_penalised(kb, auth):
    data = _hybrid(
        kb, auth, query="mechanical seal replacement", machine=VORTEX_MACHINE, debug=True
    )
    pump_rows = [c for c in data["debug"]["candidates"] if c["chunkId"].startswith("pump:")]
    assert pump_rows and all(r["scores"]["compatibility"] == 0.6 for r in pump_rows)


def test_metadata_filters_apply_to_both_retrievers(kb, auth):
    body = {
        "query": "fault code motor",
        "filters": {"userId": "u1", "manufacturer": "aquaflow"},
        "strategy": "hybrid",
    }
    data = kb.post("/internal/retrieve/kb", json=body, headers=auth).json()
    assert data["chunks"] and all(c["source"]["documentId"] == "pump" for c in data["chunks"])
    other_user = {**body, "filters": {"userId": "u2"}}
    assert kb.post("/internal/retrieve/kb", json=other_user, headers=auth).json()["chunks"] == []


@pytest.mark.parametrize(
    "strategy,dense,bm25,reranked",
    [("dense", True, False, False), ("bm25", False, True, False), ("hybrid", True, True, False)],
)
def test_strategies_run_only_their_stages(kb, auth, strategy, dense, bm25, reranked):
    body = {"query": "turret index timeout", "filters": {"userId": "u1"}, "strategy": strategy}
    stats = kb.post("/internal/retrieve/kb", json=body, headers=auth).json()["stats"]
    assert bool(stats["denseCandidates"]) is dense
    assert bool(stats["bm25Candidates"]) is bm25
    assert stats["rerankerUsed"] is reranked
    assert stats["strategy"] == strategy


def test_irrelevant_query_reports_insufficient_evidence(kb, auth):
    data = _hybrid(kb, auth, query="quantum chromodynamics lattice gauge", debug=True)
    assert data["chunks"] == []
    assert data["stats"]["insufficientEvidence"] is True
    assert any(c["dropped"] == "below relevance threshold" for c in data["debug"]["candidates"])


def _with_settings(monkeypatch, **values):
    from app.core.config import get_settings

    for key, value in values.items():
        monkeypatch.setenv(key, str(value))
    get_settings.cache_clear()


def test_dense_floor_drops_chunks_but_keeps_exact_code_matches(kb, auth, monkeypatch):
    _with_settings(monkeypatch, MIN_DENSE_SIMILARITY=0.99)
    data = _hybrid(kb, auth, query="spindle overheating", debug=True)
    assert data["stats"]["insufficientEvidence"] is True
    assert any(c["dropped"] == "below dense similarity floor" for c in data["debug"]["candidates"])
    # A chunk containing the requested code survives the floor.
    data = _hybrid(kb, auth, query="spindle overheating", errorCode="ALM 2104")
    assert data["chunks"] and all(c["scores"]["exactMatch"] for c in data["chunks"])


def test_weak_best_evidence_returns_nothing(kb, auth, monkeypatch):
    _with_settings(monkeypatch, MIN_TOP_SCORE=0.9, RELEVANCE_THRESHOLD=0)
    # The fake reranker can give this at most 0.5 ("problem" appears nowhere).
    data = _hybrid(kb, auth, query="turret problem", debug=True)
    assert data["chunks"] == [] and data["stats"]["insufficientEvidence"] is True
    reasons = {c["dropped"] for c in data["debug"]["candidates"]}
    assert "best evidence below minimum top score" in reasons


def test_reranker_failure_falls_back_to_fused_order(kb, auth, monkeypatch):
    from app.rag.reranker import reranker

    def broken(*_args):
        raise RuntimeError("model missing")

    monkeypatch.setattr(reranker, "score", broken)
    data = _hybrid(kb, auth, query="turret index timeout")
    assert data["stats"]["rerankerUsed"] is False
    assert data["chunks"] and "rerankScore" not in data["chunks"][0]["scores"]


def test_debug_output_explains_every_stage(kb, auth):
    data = _hybrid(kb, auth, query="spindle temperature", errorCode="ALM 2104", debug=True)
    debug = data["debug"]
    assert debug["plan"]["error_codes"] == ["ALM2104"]
    assert {"query_ms", "dense_ms", "bm25_ms", "fusion_ms", "rerank_ms"} <= set(debug["timings"])
    row = debug["candidates"][0]
    assert {"rrfScore", "finalScore"} <= set(row["scores"])


def test_include_web_requires_machine(kb, auth):
    body = {"query": "spindle", "filters": {"userId": "u1"}, "includeWeb": True}
    response = kb.post("/internal/retrieve/hybrid", json=body, headers=auth)
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "machine_required"


def test_rerank_endpoint_orders_passages(kb, auth):
    body = {
        "query": "dry run suction tank",
        "passages": [
            {"id": "a", "text": "Replace the seal faces as a matched set."},
            {"id": "b", "text": "Dry run detected: check the suction tank level."},
        ],
        "topN": 1,
    }
    data = kb.post("/internal/rerank", json=body, headers=auth).json()
    assert data["results"] == [{"id": "b", "score": pytest.approx(1.0), "rank": 1}]
