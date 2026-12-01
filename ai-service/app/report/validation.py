"""Citation validation: the report may only rely on evidence that was actually supplied.

Applied to the model's output before anything is saved:
- citation ids that were not supplied are removed (from `citations` and inline [S#])
- a "confirmed" or "inferred" item left without any valid citation is downgraded to
  "requires_verification" - an unsupported claim must never look documented
- supporting-evidence quotes must be verbatim; a quote that is not found in its
  source is replaced by the closest real passage of that source
- with no evidence at all, every item is "requires_verification" with no citations

Every correction is counted, so hallucination checks are measurable.
"""

import re
from dataclasses import dataclass, field

from app.report.schema import LlmEvidence, LlmFinding, LlmReport

_INLINE = re.compile(r"\s*\[(S\d{1,3})(?:\s*,\s*(S\d{1,3}))*\]")
_INLINE_ID = re.compile(r"S\d{1,3}")
_LABEL = re.compile(r"\s*[\[(](?:confirmed|inferred|requires[_ ]verification)[\])]", re.IGNORECASE)
_EXCERPT_MAX = 300


@dataclass
class ValidationResult:
    report: LlmReport
    invented_citations: list[str] = field(default_factory=list)
    downgraded: int = 0
    excerpts_replaced: int = 0
    evidence_dropped: int = 0

    def as_dict(self) -> dict:
        return {
            "inventedCitationsRemoved": len(self.invented_citations),
            "inventedCitationIds": sorted(set(self.invented_citations)),
            "claimsDowngraded": self.downgraded,
            "excerptsReplaced": self.excerpts_replaced,
            "evidenceItemsDropped": self.evidence_dropped,
        }


def _norm(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip().lower()


def _clean_inline(text: str | None, valid: set[str], invented: list[str]) -> str | None:
    """Drop invalid ids from inline [S1, S9] markers, keeping the valid ones.

    Evidence labels the model sometimes writes into text ("[requires_verification]")
    are removed too - labels live in `evidence_type` only.
    """
    if not text:
        return text
    text = _LABEL.sub("", text)

    def fix(match: re.Match) -> str:
        ids = _INLINE_ID.findall(match.group(0))
        keep = [i for i in ids if i in valid]
        invented.extend(i for i in ids if i not in valid)
        return f" [{', '.join(keep)}]" if keep else ""

    return _INLINE.sub(fix, text).strip()


def _fix_finding(item: LlmFinding, valid: set[str], result: ValidationResult) -> LlmFinding:
    cited = list(dict.fromkeys(c.strip() for c in item.citations))
    result.invented_citations.extend(c for c in cited if c not in valid)
    citations = [c for c in cited if c in valid]
    text = _clean_inline(item.text, valid, result.invented_citations) or item.text
    details = _clean_inline(item.details, valid, result.invented_citations)
    # Inline ids that survived also count as citations.
    for inline in _INLINE_ID.findall(f"{text} {details or ''}"):
        if inline in valid and inline not in citations:
            citations.append(inline)
    evidence_type = item.evidence_type
    if evidence_type != "requires_verification" and not citations:
        evidence_type = "requires_verification"
        result.downgraded += 1
    return item.model_copy(
        update={
            "text": text,
            "details": details,
            "citations": citations,
            "evidence_type": evidence_type,
        }
    )


def _best_passage(source_text: str, excerpt: str) -> str:
    """The sentence (or ~300-char window) of the source that best matches the excerpt."""
    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+|\n+", source_text) if s.strip()]
    if not sentences:
        return source_text[:_EXCERPT_MAX]
    wanted = set(re.findall(r"[a-z0-9]+", excerpt.lower()))
    best = max(sentences, key=lambda s: len(wanted & set(re.findall(r"[a-z0-9]+", s.lower()))))
    return best[:_EXCERPT_MAX]


def validate(report: LlmReport, source_texts: dict[str, str]) -> ValidationResult:
    """`source_texts`: source id -> the exact text that was shown to the model."""
    valid = set(source_texts)
    result = ValidationResult(report)
    no_evidence = not valid

    def fix_all(items: list[LlmFinding]) -> list[LlmFinding]:
        return [_fix_finding(i, valid, result) for i in items]

    causes = fix_all(report.possible_causes)
    steps = fix_all(report.diagnostic_steps)
    actions = fix_all(report.corrective_actions)

    evidence: list[LlmEvidence] = []
    for item in report.supporting_evidence:
        sid = item.source_id.strip()
        if sid not in valid:
            result.invented_citations.append(sid)
            result.evidence_dropped += 1
            continue
        excerpt = item.excerpt.strip()
        if not excerpt or _norm(excerpt) not in _norm(source_texts[sid]):
            excerpt = _best_passage(source_texts[sid], excerpt)
            result.excerpts_replaced += 1
        evidence.append(LlmEvidence(source_id=sid, excerpt=excerpt[:_EXCERPT_MAX]))

    safety = [
        _clean_inline(s, valid, result.invented_citations) or s for s in report.safety_precautions
    ]
    analysis = _clean_inline(report.error_code_analysis, valid, result.invented_citations)
    summary = (
        _clean_inline(report.problem_summary, valid, result.invented_citations)
        or report.problem_summary
    )

    result.report = report.model_copy(
        update={
            "problem_summary": summary,
            "error_code_analysis": analysis,
            "possible_causes": causes,
            "diagnostic_steps": steps,
            "corrective_actions": actions,
            "supporting_evidence": evidence,
            "safety_precautions": [s for s in safety if s],
            "insufficient_evidence": report.insufficient_evidence or no_evidence,
        }
    )
    return result
