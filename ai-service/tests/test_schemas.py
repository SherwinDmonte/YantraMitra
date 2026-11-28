import pytest
from pydantic import ValidationError

from app.schemas.common import Citation, EvidenceChunk, MachineContext, SourceOrigin
from app.schemas.generation import ReportRequest


def test_machine_context_accepts_camel_and_snake_case():
    camel = MachineContext.model_validate(
        {"category": "pump", "manufacturer": "Grundfos", "model": "CR 10", "ageYears": 4}
    )
    snake = MachineContext(category="pump", manufacturer="Grundfos", model="CR 10", age_years=4)
    assert camel == snake
    assert camel.model_dump(by_alias=True, exclude_none=True)["ageYears"] == 4


def test_machine_context_rejects_unknown_category_and_trims_text():
    with pytest.raises(ValidationError):
        MachineContext(category="spaceship", manufacturer="X", model="Y")
    m = MachineContext(category="pump", manufacturer="  Grundfos ", model=" CR 10 ")
    assert (m.manufacturer, m.model) == ("Grundfos", "CR 10")


def test_evidence_chunk_serialises_to_camel_case():
    chunk = EvidenceChunk(
        chunk_id="doc1:0",
        text="Check coolant flow",
        source={"origin": SourceOrigin.KNOWLEDGE_BASE, "title": "Manual", "page_start": 12},
    )
    data = chunk.model_dump(by_alias=True)
    assert data["chunkId"] == "doc1:0"
    assert data["source"]["pageStart"] == 12
    assert data["scores"]["rrfScore"] is None


@pytest.mark.parametrize("source_id", ["S1", "S12", "S100"])
def test_citation_ids_valid(source_id):
    assert Citation(source_id=source_id).source_id == source_id


@pytest.mark.parametrize("source_id", ["1", "s1", "S", "Source1", "S1000"])
def test_citation_ids_invalid(source_id):
    with pytest.raises(ValidationError):
        Citation(source_id=source_id)


def test_report_request_limits_symptoms():
    base = {
        "sessionId": "s",
        "userId": "u",
        "machine": {"category": "pump", "manufacturer": "G", "model": "M"},
        "problemDescription": "Pump is noisy",
    }
    assert ReportRequest.model_validate({**base, "symptoms": ["a"] * 30})
    with pytest.raises(ValidationError):
        ReportRequest.model_validate({**base, "symptoms": ["a"] * 31})


def test_settings_resolve_paths_and_parse_fallbacks(monkeypatch, tmp_path):
    from app.core.config import SERVICE_DIR, Settings

    monkeypatch.setenv("INTERNAL_API_KEY", "k" * 32)
    monkeypatch.setenv("GEMINI_FALLBACK_MODELS", "model-a, model-b")
    monkeypatch.setenv("GEMINI_MODEL", "")
    monkeypatch.setenv("CHROMA_PERSIST_DIR", "../storage/chroma")
    settings = Settings()
    assert settings.gemini_fallback_models == ["model-a", "model-b"]
    assert settings.gemini_model == "gemini-2.5-flash"
    assert settings.chroma_persist_dir == (SERVICE_DIR / "../storage/chroma").resolve()


def test_settings_require_a_strong_internal_key(monkeypatch):
    from app.core.config import Settings

    monkeypatch.setenv("INTERNAL_API_KEY", "too-short")
    with pytest.raises(ValidationError):
        Settings()
