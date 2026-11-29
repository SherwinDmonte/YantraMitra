"""Turn a fetched web page or PDF into chunks with provenance.

- HTML: Trafilatura extracts the main content as Markdown (headings kept, navigation /
  footers / ads dropped); BeautifulSoup is the fallback when Trafilatura finds nothing.
- PDF: the Phase 6 pipeline (PyMuPDF extraction + structure-aware chunking), so web
  manuals get the same page numbers, sections and error-code tags as uploads.
"""

import re
import tempfile
import warnings
from dataclasses import asdict, dataclass, field
from pathlib import Path

from langchain_text_splitters import RecursiveCharacterTextSplitter

from app.rag.chunker import CHUNK_OVERLAP, CHUNK_SIZE, MIN_CHUNK_CHARS, chunk_pdf
from app.rag.error_codes import extract_error_codes
from app.rag.pdf_extractor import PdfExtractionError, extract_pdf

_MIN_PAGE_CHARS = 200  # less than this is a stub / cookie wall, not documentation


class ExtractionFailed(Exception):
    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason


@dataclass
class WebChunk:
    index: int
    text: str
    section: str | None
    page_start: int | None = None
    page_end: int | None = None
    error_codes: list[str] = field(default_factory=list)


@dataclass
class ExtractedDocument:
    title: str
    kind: str  # "html" | "pdf"
    chunks: list[WebChunk]
    document_date: str | None = None
    site_name: str | None = None
    page_count: int | None = None

    def as_dict(self) -> dict:
        return asdict(self)

    @classmethod
    def from_dict(cls, data: dict) -> "ExtractedDocument":
        chunks = [WebChunk(**c) for c in data.get("chunks", [])]
        return cls(**{**data, "chunks": chunks})

    @property
    def full_text(self) -> str:
        return "\n".join(c.text for c in self.chunks)


_splitter = RecursiveCharacterTextSplitter(
    chunk_size=CHUNK_SIZE,
    chunk_overlap=CHUNK_OVERLAP,
    separators=["\n\n", "\n", ". ", "; ", ", ", " ", ""],
    strip_whitespace=True,
)
_HEADING = re.compile(r"^(#{1,6})\s+(.+?)\s*$")


def _chunk_markdown(markdown: str) -> list[WebChunk]:
    """Split Markdown into sections at headings, then into ~1000-character chunks."""
    sections: list[tuple[str | None, list[str]]] = [(None, [])]
    for line in markdown.splitlines():
        match = _HEADING.match(line)
        if match:
            sections.append((match.group(2).strip("* "), []))
        else:
            sections[-1][1].append(line)
    chunks: list[WebChunk] = []
    for heading, lines in sections:
        body = "\n".join(lines).strip()
        if not body:
            continue
        for piece in _splitter.split_text(body):
            if len(piece) >= MIN_CHUNK_CHARS:
                chunks.append(
                    WebChunk(len(chunks), piece, heading, error_codes=extract_error_codes(piece))
                )
    return chunks


def _html_title(html: str) -> str | None:
    match = re.search(r"<title[^>]*>(.*?)</title>", html, re.I | re.S)
    if not match:
        return None
    from html import unescape

    return re.sub(r"\s+", " ", unescape(match.group(1))).strip() or None


def extract_html(body: bytes, url: str) -> ExtractedDocument:
    import trafilatura

    html = body.decode("utf-8", errors="replace")
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        markdown = trafilatura.extract(
            html,
            url=url,
            output_format="markdown",
            include_formatting=True,
            include_tables=True,
            include_comments=False,
            include_links=False,
        )
        meta = trafilatura.extract_metadata(html, default_url=url)

    if not markdown or len(markdown) < _MIN_PAGE_CHARS:
        markdown = _soup_text(html)
    if not markdown or len(markdown) < _MIN_PAGE_CHARS:
        raise ExtractionFailed("no_main_content")

    title = _html_title(html) or (meta.title if meta else None) or url
    chunks = _chunk_markdown(markdown)
    if not chunks:
        raise ExtractionFailed("no_main_content")
    return ExtractedDocument(
        title=title[:300],
        kind="html",
        chunks=chunks,
        document_date=meta.date if meta else None,
        site_name=meta.sitename if meta else None,
    )


def _soup_text(html: str) -> str:
    """Fallback: visible text of the page without scripts, navigation and footers."""
    from bs4 import BeautifulSoup

    soup = BeautifulSoup(html, "html.parser")
    for tag in soup(["script", "style", "noscript", "nav", "header", "footer", "form", "aside"]):
        tag.decompose()
    lines = []
    for el in soup.find_all(["h1", "h2", "h3", "h4", "p", "li", "td", "pre"]):
        text = el.get_text(" ", strip=True)
        if not text:
            continue
        lines.append(f"{'#' * int(el.name[1])} {text}" if el.name[0] == "h" else text)
    return "\n\n".join(lines)


def extract_pdf_bytes(body: bytes, max_pages: int) -> ExtractedDocument:
    # PyMuPDF reads from a path; the bytes are written to a private temp file.
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "document.pdf"
        path.write_bytes(body)
        try:
            extracted = extract_pdf(path)
        except PdfExtractionError as exc:
            raise ExtractionFailed(
                "scanned_pdf" if "scanned" in str(exc) else "unreadable_pdf"
            ) from exc
    if extracted.page_count > max_pages:
        extracted.pages = extracted.pages[:max_pages]
    chunks = [
        WebChunk(c.index, c.text, c.section, c.page_start, c.page_end, c.error_codes)
        for c in chunk_pdf(extracted)
    ]
    if not chunks:
        raise ExtractionFailed("no_main_content")
    return ExtractedDocument(
        title=(extracted.title or "")[:300],
        kind="pdf",
        chunks=chunks,
        page_count=extracted.page_count,
    )
