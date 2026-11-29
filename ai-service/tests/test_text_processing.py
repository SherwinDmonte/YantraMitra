"""Unit tests for error-code extraction, tokenisation, PDF extraction and chunking."""

import pytest

from app.rag.chunker import CHUNK_SIZE, chunk_pdf
from app.rag.error_codes import (
    codes_to_metadata,
    extract_error_codes,
    metadata_to_codes,
    normalize_error_code,
)
from app.rag.pdf_extractor import NoExtractableTextError, PdfExtractionError, extract_pdf
from app.rag.tokenizer import tokenize

VORTEX = "vortex-vl200-lathe-operator-manual.pdf"


# ---------------------------------------------------------------- error codes


@pytest.mark.parametrize(
    "raw,expected",
    [
        ("E-012", "E012"),
        ("e012", "E012"),
        ("ALM 2104", "ALM2104"),
        ("Alarm 2104", "ALM2104"),
        ("alm-2104", "ALM2104"),
        ("F0003", "F0003"),
        ("SRVO-062", "SRVO062"),
        ("Error 12", "ERR12"),
        ("ALM 2104A", "ALM2104A"),
    ],
)
def test_normalize_error_code(raw, expected):
    assert normalize_error_code(raw) == expected


def test_extract_error_codes_finds_codes_in_prose():
    text = "ALM 2104 SPINDLE OVERTEMPERATURE. If E-07 appears, check the cable. Fault F07 too."
    assert extract_error_codes(text) == ["ALM2104", "E07", "F07"]


@pytest.mark.parametrize(
    "text",
    ["a 5 mm gap", "Set the value to A 3", "page 12 of the manual", "use 8 litres per minute"],
)
def test_extract_error_codes_ignores_ordinary_prose(text):
    assert extract_error_codes(text) == []


def test_codes_metadata_roundtrip():
    stored = codes_to_metadata(["E012", "ALM2104"])
    assert stored == "|E012|ALM2104|"
    assert metadata_to_codes(stored) == ["E012", "ALM2104"]
    assert codes_to_metadata([]) == "" and metadata_to_codes("") == []


# ---------------------------------------------------------------- tokenizer


def test_tokenizer_keeps_identifiers_whole():
    tokens = tokenize("Replace bearing 6205-2RS and bolt M8x1.25 on the VL-200")
    assert {"6205-2rs", "m8x1.25", "vl-200"} <= set(tokens)
    assert "the" not in tokens and "and" not in tokens


def test_tokenizer_adds_normalised_error_codes():
    assert "e012" in tokenize("Alarm E-012 shown")
    assert "e012" in tokenize("Display shows E012")
    assert "alm2104" in tokenize("ALM 2104 appeared")
    assert "alm2104" in tokenize("Alarm 2104 appeared")


# ---------------------------------------------------------------- PDF extraction


def test_extract_pdf_headings_and_running_lines(sample_pdfs):
    extracted = extract_pdf(sample_pdfs[VORTEX])
    assert extracted.page_count >= 2
    assert extracted.title.startswith("Vortex VL-200")
    all_text = [line.text for page in extracted.pages for line in page.lines]
    # Running header and "Page N" footers are removed.
    assert not any(
        "Operator Manual  |  Rev C" in t or t.startswith("Vortex Machine Tools") for t in all_text
    )
    assert not any(t.startswith("Page ") for t in all_text)
    headings = [line.text for page in extracted.pages for line in page.lines if line.is_heading]
    assert "3. Alarm Codes" in headings and "2. Spindle System" in headings
    assert [t for _l, t, _p in extracted.toc][:2] == ["1. Safety Precautions", "2. Spindle System"]


def test_extract_pdf_rejects_scanned(sample_pdfs):
    with pytest.raises(NoExtractableTextError):
        extract_pdf(sample_pdfs["scanned-manual-no-text.pdf"])


def test_extract_pdf_rejects_non_pdf(sample_pdfs):
    with pytest.raises(PdfExtractionError):
        extract_pdf(sample_pdfs["not-really-a.pdf"])


# ---------------------------------------------------------------- chunking


def test_chunks_have_sections_pages_and_codes(sample_pdfs):
    chunks = chunk_pdf(extract_pdf(sample_pdfs[VORTEX]))
    assert len(chunks) >= 4
    assert [c.index for c in chunks] == list(range(len(chunks)))
    assert all(len(c.text) <= CHUNK_SIZE for c in chunks)
    assert all(1 <= c.page_start <= c.page_end for c in chunks)

    alarm = [c for c in chunks if "ALM2104" in c.error_codes]
    assert alarm, "the alarm-code chunk must be tagged with ALM2104"
    assert alarm[0].section == "3. Alarm Codes"
    assert "restricted coolant flow" in alarm[0].text

    # Hyphenated line break "dis-charge" is joined back.
    assert any("discharge" in c.text for c in chunks if "E07" in c.error_codes)


def test_embedding_text_includes_context(sample_pdfs):
    chunk = chunk_pdf(extract_pdf(sample_pdfs[VORTEX]))[0]
    assert chunk.embedding_text("Manual").startswith("Manual")
