"""Confidence and evidence-quality scores (D25).

IMPORTANT: these are evidence-quality ESTIMATES on a 0-1 scale, not statistically
calibrated probabilities. A score of 0.8 means "the supporting evidence is strong on
the measured criteria", not "80 % chance the diagnosis is correct". The thresholds
were chosen by judgement, not fitted to labelled outcomes.

The numbers come from measurable signals; the model's own opinion is only used as
text (the rationale), so a fluent but poorly supported answer cannot look certain.
All signals are clamped to [0, 1]:

    relevance        mean reranker score (sigmoid, 0-1) of the 3 best chunks.
                     If the reranker did not run, relevance cannot be measured and
                     counts as 0 (conservative).
    trust            source trust (uploaded documents and official sources = 1.0)
    model_match      share of chunks verified for this manufacturer / model
    code_support     1 if no error code was reported, else whether any chunk contains it
    citation_cover   share of causes / steps / actions backed by a valid citation

    confidence       = sum(weight_i * signal_i)           (CONFIDENCE_W_* settings)
    evidence quality = sum(weight_i * signal_i)           (QUALITY_W_* settings)

Levels: score >= LEVEL_HIGH_THRESHOLD (0.70) -> high, >= LEVEL_MEDIUM_THRESHOLD
(0.45) -> medium, else low. "High" additionally requires relevance >=
HIGH_MIN_RELEVANCE (0.50); otherwise it is lowered to "medium". With insufficient
evidence both scores are capped at INSUFFICIENT_EVIDENCE_CAP (0.20).
"""

from dataclasses import dataclass

from app.core.config import get_settings
from app.report.schema import LlmReport
from app.schemas.common import ConfidenceLevel, EvidenceChunk
from app.schemas.generation import Confidence, EvidenceQuality

ESTIMATE_NOTE = "Evidence-quality estimate, not a calibrated probability."


def clamp01(value: float | None) -> float:
    if value is None:
        return 0.0
    return min(1.0, max(0.0, float(value)))


@dataclass
class Signals:
    relevance: float
    trust: float
    model_match: float
    code_support: float
    citation_cover: float
    relevance_measured: bool = True

    def as_dict(self) -> dict:
        return {
            "relevance": round(self.relevance, 3),
            "trust": round(self.trust, 3),
            "model_match": round(self.model_match, 3),
            "code_support": round(self.code_support, 3),
            "citation_cover": round(self.citation_cover, 3),
            "relevance_measured": self.relevance_measured,
        }


def level_for(score: float, relevance: float | None = None) -> ConfidenceLevel:
    """Score -> level; `relevance` (when given) enforces the High-confidence gate."""
    s = get_settings()
    if score >= s.level_high_threshold:
        if relevance is None or relevance >= s.high_min_relevance:
            return ConfidenceLevel.HIGH
        return ConfidenceLevel.MEDIUM
    if score >= s.level_medium_threshold:
        return ConfidenceLevel.MEDIUM
    return ConfidenceLevel.LOW


def signals(
    chunks: list[EvidenceChunk],
    report: LlmReport,
    error_code: str | None,
    reranker_used: bool = True,
) -> Signals:
    if not chunks:
        return Signals(0.0, 0.0, 0.0, 0.0 if error_code else 1.0, 0.0)
    if reranker_used:
        finals = sorted((clamp01(c.scores.final_score) for c in chunks), reverse=True)[:3]
        relevance = sum(finals) / len(finals)
    else:
        # Fused (RRF) scores are rank-based, not relevance probabilities: do not use them.
        relevance = 0.0
    trust = sum(clamp01(c.scores.trust if c.scores.trust is not None else 1.0) for c in chunks)
    trust /= len(chunks)
    model_match = sum(1 for c in chunks if (c.scores.compatibility or 1.0) >= 1.0) / len(chunks)
    code_support = 1.0 if not error_code else float(any(c.scores.exact_match for c in chunks))
    findings = [*report.possible_causes, *report.diagnostic_steps, *report.corrective_actions]
    citation_cover = sum(1 for f in findings if f.citations) / len(findings) if findings else 0.0
    return Signals(
        clamp01(relevance),
        clamp01(trust),
        clamp01(model_match),
        clamp01(code_support),
        clamp01(citation_cover),
        relevance_measured=reranker_used,
    )


def score(
    chunks: list[EvidenceChunk],
    report: LlmReport,
    error_code: str | None,
    reranker_used: bool = True,
) -> tuple[Confidence, EvidenceQuality, Signals]:
    cfg = get_settings()
    s = signals(chunks, report, error_code, reranker_used)
    insufficient = report.insufficient_evidence or not chunks

    quality = (
        cfg.quality_w_relevance * s.relevance
        + cfg.quality_w_trust * s.trust
        + cfg.quality_w_model_match * s.model_match
    )
    conf = (
        cfg.confidence_w_relevance * s.relevance
        + cfg.confidence_w_trust * s.trust
        + cfg.confidence_w_model_match * s.model_match
        + cfg.confidence_w_code_support * s.code_support
        + cfg.confidence_w_citation_cover * s.citation_cover
    )
    if insufficient:
        conf = min(conf, cfg.insufficient_evidence_cap)
        quality = min(quality, cfg.insufficient_evidence_cap)
    conf, quality = clamp01(conf), clamp01(quality)

    kb_docs = {c.source.document_id for c in chunks if c.source.origin.value == "knowledge_base"}
    web_docs = {c.source.url for c in chunks if c.source.origin.value == "web"}
    official = {c.source.document_id or c.source.url for c in chunks if c.source.is_official}

    notes = []
    if insufficient:
        notes.append("The available documentation does not support a machine-specific diagnosis.")
    if chunks and not s.relevance_measured:
        notes.append(
            "Relevance could not be measured (the reranker was unavailable), so the scores are "
            "conservative."
        )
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

    conf_level = level_for(conf, s.relevance)
    gated = conf >= cfg.level_high_threshold and conf_level != ConfidenceLevel.HIGH
    if gated:
        notes.append(
            f"Capped at medium: evidence relevance {s.relevance:.2f} is below "
            f"{cfg.high_min_relevance:.2f}."
        )

    quality_out = EvidenceQuality(
        level=level_for(quality, s.relevance),
        knowledge_base_sources=len(kb_docs),
        web_sources=len(web_docs),
        official_sources=len(official),
        insufficient_evidence=insufficient,
        notes=" ".join(notes)[:2000] or None,
    )
    code_part = (
        "" if not error_code else f", error code {'found' if s.code_support else 'not found'}"
    )
    rationale = (
        f"{report.confidence_rationale.strip()} ({ESTIMATE_NOTE} Relevance "
        f"{s.relevance:.2f}{'' if s.relevance_measured else ' (not measured)'}, trust "
        f"{s.trust:.2f}, model match {s.model_match:.0%}, {s.citation_cover:.0%} of findings "
        f"cited{code_part}.)"
    )
    confidence = Confidence(level=conf_level, score=round(conf, 3), rationale=rationale[:2000])
    return confidence, quality_out, s
