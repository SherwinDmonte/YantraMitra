"""Confidence and evidence-quality scores, computed from the evidence itself.

The model's own opinion is only used as text (the rationale); the numbers come from
measurable signals, so a fluent but poorly supported answer cannot look certain:

    relevance        mean reranker score of the 3 best chunks
    trust            source trust (uploaded documents and official sources = 1.0)
    model_match      share of chunks verified for this manufacturer / model
    code_support     1 if no error code was reported, else whether any chunk contains it
    citation_cover   share of causes / steps / actions backed by a valid citation

    evidence quality = 0.5 relevance + 0.25 trust + 0.25 model_match
    confidence       = 0.35 relevance + 0.15 trust + 0.15 model_match
                       + 0.15 code_support + 0.20 citation_cover
                       (capped at 0.2 when the evidence is insufficient)

Levels: >= 0.70 high, >= 0.45 medium, otherwise low.
"""

from dataclasses import dataclass

from app.report.schema import LlmReport
from app.schemas.common import ConfidenceLevel, EvidenceChunk
from app.schemas.generation import Confidence, EvidenceQuality


@dataclass
class Signals:
    relevance: float
    trust: float
    model_match: float
    code_support: float
    citation_cover: float

    def as_dict(self) -> dict:
        return {k: round(v, 3) for k, v in self.__dict__.items()}


def level_for(score: float) -> ConfidenceLevel:
    if score >= 0.7:
        return ConfidenceLevel.HIGH
    if score >= 0.45:
        return ConfidenceLevel.MEDIUM
    return ConfidenceLevel.LOW


def signals(chunks: list[EvidenceChunk], report: LlmReport, error_code: str | None) -> Signals:
    if not chunks:
        return Signals(0.0, 0.0, 0.0, 0.0 if error_code else 1.0, 0.0)
    finals = sorted((c.scores.final_score or 0.0 for c in chunks), reverse=True)[:3]
    relevance = sum(finals) / len(finals)
    trust = sum(c.scores.trust if c.scores.trust is not None else 1.0 for c in chunks) / len(chunks)
    model_match = sum(1 for c in chunks if (c.scores.compatibility or 1.0) >= 1.0) / len(chunks)
    code_support = 1.0 if not error_code else float(any(c.scores.exact_match for c in chunks))
    findings = [*report.possible_causes, *report.diagnostic_steps, *report.corrective_actions]
    citation_cover = sum(1 for f in findings if f.citations) / len(findings) if findings else 0.0
    return Signals(relevance, trust, model_match, code_support, citation_cover)


def score(
    chunks: list[EvidenceChunk], report: LlmReport, error_code: str | None
) -> tuple[Confidence, EvidenceQuality, Signals]:
    s = signals(chunks, report, error_code)
    insufficient = report.insufficient_evidence or not chunks

    quality = 0.5 * s.relevance + 0.25 * s.trust + 0.25 * s.model_match
    conf = (
        0.35 * s.relevance
        + 0.15 * s.trust
        + 0.15 * s.model_match
        + 0.15 * s.code_support
        + 0.20 * s.citation_cover
    )
    if insufficient:
        conf = min(conf, 0.2)
        quality = min(quality, 0.2)

    kb_docs = {c.source.document_id for c in chunks if c.source.origin.value == "knowledge_base"}
    web_docs = {c.source.url for c in chunks if c.source.origin.value == "web"}
    official = {c.source.document_id or c.source.url for c in chunks if c.source.is_official}

    notes = []
    if insufficient:
        notes.append("The available documentation does not support a machine-specific diagnosis.")
    if chunks and not official:
        notes.append("No official manufacturer source was found.")
    if error_code and chunks and s.code_support == 0:
        notes.append(f"The error code {error_code} was not found in the retrieved sources.")
    weak = [c for c in chunks if c.source.source_class in ("forum", "third_party")]
    if weak:
        notes.append(
            f"{len(weak)} of {len(chunks)} passages come from third-party or forum sources."
        )
    if chunks and s.model_match < 1:
        notes.append("Some passages are from a different model or manufacturer.")

    quality_out = EvidenceQuality(
        level=level_for(quality),
        knowledge_base_sources=len(kb_docs),
        web_sources=len(web_docs),
        official_sources=len(official),
        insufficient_evidence=insufficient,
        notes=" ".join(notes)[:2000] or None,
    )
    rationale = (
        f"{report.confidence_rationale.strip()} (Evidence relevance {s.relevance:.2f}, "
        f"source trust {s.trust:.2f}, model match {s.model_match:.0%}, "
        f"{s.citation_cover:.0%} of findings cited"
        + (
            ""
            if not error_code
            else f", error code {'found' if s.code_support else 'not found'} in sources"
        )
        + ".)"
    )
    confidence = Confidence(level=level_for(conf), score=round(conf, 3), rationale=rationale[:2000])
    return confidence, quality_out, s
