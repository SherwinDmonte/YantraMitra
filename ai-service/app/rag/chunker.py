"""Structure-aware chunking.

1. Walk the extracted lines, grouping them into sections at each detected heading
   (or PDF outline entry). Each section remembers its heading path and pages.
2. Split long sections with LangChain's RecursiveCharacterTextSplitter
   (paragraph → line → sentence → word boundaries) with overlap.
3. Track which page every character came from, so each chunk knows its page range.
4. Tag each chunk with the error codes it mentions.
"""

import bisect
import re
from dataclasses import dataclass, field

from langchain_text_splitters import RecursiveCharacterTextSplitter

from app.rag.error_codes import extract_error_codes
from app.rag.pdf_extractor import ExtractedPdf

CHUNK_SIZE = 1000  # characters (~200-250 tokens): fits BGE's 512-token window comfortably
CHUNK_OVERLAP = 150
MIN_CHUNK_CHARS = 40


@dataclass
class Chunk:
    index: int
    text: str
    section: str | None
    page_start: int
    page_end: int
    error_codes: list[str] = field(default_factory=list)

    def embedding_text(self, title: str) -> str:
        """Text sent to the embedding model: document + section context, then the content."""
        context = " > ".join(p for p in (title, self.section) if p)
        return f"{context}\n{self.text}" if context else self.text


@dataclass
class _Section:
    heading: str | None
    parts: list[str] = field(default_factory=list)
    # (char offset in joined text, page number) for every part
    offsets: list[tuple[int, int]] = field(default_factory=list)
    length: int = 0

    def add(self, text: str, page: int) -> None:
        self.offsets.append((self.length, page))
        self.parts.append(text)
        self.length += len(text) + 1  # +1 for the joining newline

    @property
    def text(self) -> str:
        return "\n".join(self.parts)

    def page_at(self, offset: int) -> int:
        starts = [o for o, _ in self.offsets]
        i = max(0, bisect.bisect_right(starts, offset) - 1)
        return self.offsets[i][1]


def _join_hyphenated(text: str) -> str:
    # "tempera-\nture" -> "temperature". Only a lowercase continuation is joined,
    # so identifiers broken across lines (e.g. "E-\n07") are left alone.
    return re.sub(r"(\w)-\n([a-z])", r"\1\2", text)


def _sections(extracted: ExtractedPdf) -> list[_Section]:
    # Outline entries by page, used to label sections when the PDF has a TOC.
    toc_by_page: dict[int, list[str]] = {}
    for _level, title, page in extracted.toc:
        toc_by_page.setdefault(page, []).append(title.lower())

    sections: list[_Section] = [_Section(heading=None)]
    for page in extracted.pages:
        for line in page.lines:
            is_toc_heading = line.text.lower() in toc_by_page.get(page.number, [])
            if line.is_heading or is_toc_heading:
                if sections[-1].parts or sections[-1].heading:
                    sections.append(_Section(heading=line.text))
                else:
                    sections[-1].heading = line.text
                # Keep the heading in the text too: it often carries the error code.
                sections[-1].add(line.text, page.number)
            else:
                sections[-1].add(line.text, page.number)
    return [s for s in sections if s.parts]


def chunk_pdf(extracted: ExtractedPdf) -> list[Chunk]:
    splitter = RecursiveCharacterTextSplitter(
        chunk_size=CHUNK_SIZE,
        chunk_overlap=CHUNK_OVERLAP,
        separators=["\n\n", "\n", ". ", "; ", ", ", " ", ""],
        add_start_index=True,
        strip_whitespace=True,
    )

    chunks: list[Chunk] = []
    for section in _sections(extracted):
        raw = section.text
        docs = splitter.create_documents([raw])
        for doc in docs:
            text = _join_hyphenated(doc.page_content).strip()
            if len(text) < MIN_CHUNK_CHARS:
                continue
            start = doc.metadata.get("start_index", 0)
            end = start + len(doc.page_content) - 1
            chunks.append(
                Chunk(
                    index=len(chunks),
                    text=text,
                    section=section.heading,
                    page_start=section.page_at(start),
                    page_end=section.page_at(max(start, end)),
                    error_codes=extract_error_codes(text),
                )
            )
    return chunks
