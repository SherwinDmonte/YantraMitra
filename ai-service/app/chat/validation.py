"""Citation validation for chat answers (same policy as reports, D26).

- inline [S#] markers that were not supplied this turn are removed and counted
- evidence labels written into the text are stripped
- the answer's citations are the valid ids it actually uses, in order of first use
- with no sources, no citation can survive and the answer is flagged insufficient
"""

import re
from dataclasses import dataclass, field

from app.report.validation import _INLINE_ID, _clean_inline

_SPACE_BEFORE_PUNCT = re.compile(r"\s+([.,;:])")


@dataclass
class CheckedAnswer:
    answer: str
    safety_note: str | None
    cited: list[str]
    insufficient_evidence: bool
    invented: list[str] = field(default_factory=list)

    def as_dict(self) -> dict:
        return {
            "inventedCitationsRemoved": len(self.invented),
            "inventedCitationIds": sorted(set(self.invented)),
        }


def _clean(text: str | None, valid: set[str], invented: list[str]) -> str | None:
    if not text:
        return None
    # Keep line breaks (numbered steps); tidy the gaps left by removed markers.
    lines = [_clean_inline(line, valid, invented) or "" for line in text.splitlines()]
    cleaned = "\n".join(_SPACE_BEFORE_PUNCT.sub(r"\1", line).rstrip() for line in lines).strip()
    return cleaned or None


def validate(
    answer: str, safety_note: str | None, insufficient: bool, valid_ids: set[str]
) -> CheckedAnswer:
    invented: list[str] = []
    text = _clean(answer, valid_ids, invented) or ""
    note = _clean(safety_note, valid_ids, invented)
    cited = list(dict.fromkeys(_INLINE_ID.findall(f"{text} {note or ''}")))
    return CheckedAnswer(
        answer=text,
        safety_note=note,
        cited=[c for c in cited if c in valid_ids],
        insufficient_evidence=insufficient or not valid_ids,
        invented=invented,
    )
