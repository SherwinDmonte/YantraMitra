"""Follow-up query rewriting (D29): turn "what about it?" into a standalone search query.

Rule-based on purpose - an extra Gemini call per turn would halve the free daily quota.
The search query (not the question shown to the model) is rewritten:

1. "that error", "the alarm", "this code" ... are replaced by the session's error code.
2. A question that refers back ("it", "that", "the same", "again", "instead" ...) or is too
   short to search on (< 4 content words) gets the topic of the previous user turn appended,
   or - on the first follow-up - the original problem description.
3. Error codes: codes written in the question win; otherwise the session's code is used
   when the question is a follow-up or talks about "the error/alarm/code". A new,
   self-contained question about something else is searched without it, so the
   exact-code boost does not pull in unrelated alarm text.

The machine itself is never added to the text: retrieval already filters and scores by
machine, and machine names in the query pull in title pages (D14).
"""

import re
from dataclasses import dataclass, field

from app.rag.error_codes import extract_error_codes, normalize_error_code
from app.rag.tokenizer import STOP_WORDS

_CODE_REF = re.compile(
    r"\b(?:th(?:at|is|e)|same)\s+(?:same\s+)?(?:error|alarm|fault|code|warning)"
    r"(?:\s+(?:code|message|number))?\b",
    re.IGNORECASE,
)
_GENERIC_CODE = re.compile(r"\b(?:error|alarm|fault|code|warning)s?\b", re.IGNORECASE)
_REFERS_BACK = re.compile(
    r"\b(?:it|its|it's|this|that|these|those|they|them|their|same|above|previous|"
    r"earlier|again|instead|also|else|then|step|one)\b",
    re.IGNORECASE,
)
# "this lathe", "that machine": a reference to the session's machine, not to the conversation.
_MACHINE_REF = re.compile(
    r"\b(?:this|that|the|our|my)\s+(?:machine|lathe|mill|robot|motor|compressor|pump|"
    r"generator|conveyor|press|unit|system|equipment|controller|cnc|welder)s?\b",
    re.IGNORECASE,
)
_WORD = re.compile(r"[a-z0-9]+(?:[-./][a-z0-9]+)*", re.IGNORECASE)
_MARKER = re.compile(r"\s*\[S\d{1,3}(?:\s*,\s*S\d{1,3})*\]")
_FILLER = STOP_WORDS | {
    "what", "how", "why", "when", "where", "which", "who", "should", "would", "could",
    "can", "do", "does", "did", "is", "are", "was", "about", "tell", "me", "please",
    "next", "now", "ok", "okay", "thanks", "yes", "no", "it", "that", "this", "so",
}  # fmt: skip
_MIN_CONTENT_WORDS = 4
_CONTEXT_CHARS = 300
_QUERY_MAX = 2000


@dataclass
class Rewrite:
    query: str
    error_codes: list[str] = field(default_factory=list)
    changed: bool = False
    reasons: list[str] = field(default_factory=list)

    def as_dict(self) -> dict:
        return {
            "query": self.query,
            "errorCodes": self.error_codes,
            "changed": self.changed,
            "reasons": self.reasons,
        }


def content_words(text: str) -> list[str]:
    return [w for w in _WORD.findall(text.lower()) if w not in _FILLER and len(w) > 1]


def strip_markers(text: str) -> str:
    """Remove [S1]-style markers (earlier turns used their own source numbering)."""
    return _MARKER.sub("", text).strip()


def _clip(text: str, limit: int = _CONTEXT_CHARS) -> str:
    text = " ".join(strip_markers(text).split())
    return text if len(text) <= limit else text[:limit].rsplit(" ", 1)[0]


def rewrite(
    question: str,
    previous_user_turns: list[str],
    session_error_code: str | None,
    problem_description: str | None,
) -> Rewrite:
    query = " ".join(question.split())
    reasons: list[str] = []
    session_code = normalize_error_code(session_error_code) if session_error_code else None

    own_codes = extract_error_codes(question)
    refers_back = bool(_REFERS_BACK.search(_MACHINE_REF.sub(" ", question)))
    too_short = len(content_words(question)) < _MIN_CONTENT_WORDS

    # 1. "that alarm" -> the session's code
    if session_code and not own_codes and _CODE_REF.search(query):
        query = _CODE_REF.sub(session_error_code.strip(), query)
        reasons.append("resolved error reference")

    # 2. Follow-ups borrow the topic of the conversation.
    if refers_back or too_short:
        topic = next((t for t in reversed(previous_user_turns) if t.strip()), None)
        topic = topic or problem_description
        if topic and _clip(topic).lower() not in query.lower():
            query = f"{query} (context: {_clip(topic)})"
            reasons.append("added previous topic" if previous_user_turns else "added problem")

    # 3. Which error codes to search for.
    if own_codes:
        codes = own_codes
    elif session_code and (refers_back or too_short or _GENERIC_CODE.search(question)):
        codes = [session_code]
        reasons.append("session error code")
    else:
        codes = []

    query = query[:_QUERY_MAX]
    return Rewrite(query=query, error_codes=codes, changed=query != question, reasons=reasons)
