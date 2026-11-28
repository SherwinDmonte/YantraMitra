"""PDF text extraction with PyMuPDF.

Produces clean text per page plus detected section headings, so chunks can be
cited with page numbers and section names.

Steps
1. Read text blocks/lines/spans with font sizes (PyMuPDF "dict" mode).
2. Detect headings: lines noticeably larger than the body font, or short bold lines.
3. Remove running headers/footers (lines repeated at the top/bottom of many pages).
4. Join hyphenated line breaks and normalise whitespace.
5. Use the PDF outline (table of contents) for section names when available.
"""

import re
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path

import pymupdf

MIN_CHARS_PER_PAGE = 40  # below this on average, treat the PDF as scanned / image-only
HEADING_SIZE_RATIO = 1.15
MAX_HEADING_CHARS = 120


class PdfExtractionError(Exception):
    """The file is not a readable PDF."""


class NoExtractableTextError(PdfExtractionError):
    """The PDF has no text layer (scanned images). OCR is a future improvement."""


@dataclass
class Line:
    text: str
    size: float
    bold: bool
    y0: float
    is_heading: bool = False


@dataclass
class PageText:
    number: int  # 1-based, as printed in citations
    lines: list[Line] = field(default_factory=list)


@dataclass
class ExtractedPdf:
    page_count: int
    pages: list[PageText]
    title: str | None
    toc: list[tuple[int, str, int]]  # (level, title, page)

    @property
    def char_count(self) -> int:
        return sum(len(line.text) for page in self.pages for line in page.lines)


def _clean(text: str) -> str:
    text = text.replace("­", "")  # soft hyphen
    text = re.sub(r"[ \t ]+", " ", text)
    return text.strip()


def _read_lines(page: pymupdf.Page) -> list[Line]:
    lines: list[Line] = []
    data = page.get_text("dict", flags=pymupdf.TEXT_PRESERVE_WHITESPACE)
    for block in data.get("blocks", []):
        if block.get("type") != 0:  # 0 = text, 1 = image
            continue
        for raw in block.get("lines", []):
            spans = [s for s in raw.get("spans", []) if s.get("text", "").strip()]
            if not spans:
                continue
            text = _clean("".join(s["text"] for s in spans))
            if not text:
                continue
            size = max(s["size"] for s in spans)
            # PyMuPDF span flag bit 4 (16) = bold; also catch "Bold" in font names.
            bold = all((s["flags"] & 16) or "bold" in s["font"].lower() for s in spans)
            lines.append(Line(text=text, size=round(size, 1), bold=bold, y0=raw["bbox"][1]))
    return lines


def _body_font_size(pages: list[PageText]) -> float:
    sizes = Counter()
    for page in pages:
        for line in page.lines:
            sizes[line.size] += len(line.text)
    return sizes.most_common(1)[0][0] if sizes else 10.0


def _looks_like_heading(line: Line, body_size: float) -> bool:
    text = line.text
    if len(text) > MAX_HEADING_CHARS or len(text) < 3:
        return False
    if text.endswith((".", ",", ";")) or not re.search(r"[A-Za-z]", text):
        return False
    if line.size >= body_size * HEADING_SIZE_RATIO:
        return True
    return line.bold and len(text) <= 80


def _strip_running_lines(pages: list[PageText]) -> None:
    """Remove headers/footers: the same text (ignoring digits) at a page edge on >=40% of pages."""
    if len(pages) < 2:
        return

    def key(text: str) -> str:
        return re.sub(r"\d+", "#", text.lower())

    edge_counts: Counter = Counter()
    for page in pages:
        edges = page.lines[:2] + page.lines[-2:]
        for k in {key(line.text) for line in edges}:
            edge_counts[k] += 1

    threshold = max(2, int(len(pages) * 0.4))
    running = {k for k, count in edge_counts.items() if count >= threshold}
    page_number_re = re.compile(r"^(page\s*)?#(\s*(of|/)\s*#)?$", re.IGNORECASE)

    for page in pages:
        edge_ids = {id(x) for x in page.lines[:2] + page.lines[-2:]}
        page.lines = [
            line
            for line in page.lines
            if not (
                id(line) in edge_ids
                and (key(line.text) in running or page_number_re.match(key(line.text)))
            )
        ]


def extract_pdf(path: Path) -> ExtractedPdf:
    try:
        doc = pymupdf.open(path)
    except Exception as exc:  # noqa: BLE001 - PyMuPDF raises several types for bad files
        raise PdfExtractionError(f"Could not open PDF: {exc}") from exc

    with doc:
        if doc.needs_pass:
            raise PdfExtractionError("The PDF is password-protected")
        pages = [PageText(number=i + 1, lines=_read_lines(page)) for i, page in enumerate(doc)]
        toc = [(level, _clean(title), page) for level, title, page in doc.get_toc(simple=True)]
        title = _clean(doc.metadata.get("title") or "") or None
        page_count = doc.page_count

    if page_count == 0:
        raise PdfExtractionError("The PDF has no pages")

    _strip_running_lines(pages)
    body_size = _body_font_size(pages)
    for page in pages:
        for line in page.lines:
            line.is_heading = _looks_like_heading(line, body_size)

    result = ExtractedPdf(page_count=page_count, pages=pages, title=title, toc=toc)
    if result.char_count < MIN_CHARS_PER_PAGE * page_count:
        raise NoExtractableTextError(
            "No extractable text found. The PDF appears to be scanned images; "
            "OCR support is planned as a future improvement."
        )
    return result
