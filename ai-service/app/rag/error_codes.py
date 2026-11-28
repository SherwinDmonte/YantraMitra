"""Find and normalise machine error / alarm codes in text.

Manuals and users write the same code many ways: "E-012", "E 012", "e012",
"ALM 2104", "Alarm 2104". Normalising lets exact-code matching (BM25 and the
Phase 7 boost) work regardless of formatting.
"""

import re

# Common code prefixes across CNC controls, drives, robots, PLCs and compressors.
_PREFIXES = (
    r"ALM|ALARM|ERR|ERROR|FLT|FAULT|WRN|WARN|CODE|SRVO|MOTN|SYST|INTP|PRIO|"
    r"OC|OV|UV|OH|OL|OT|AL|ER|E|F|A|P|H|C"
)

# prefix + optional separator + 1-5 digits + optional letter suffix
# (e.g. F0003, E-07, SRVO-062, ALM 2104A)
ERROR_CODE_RE = re.compile(
    rf"(?<![A-Za-z0-9])(?P<prefix>{_PREFIXES})[\s\-_.:#]?"
    r"(?P<num>\d{1,5})(?P<suffix>[A-Z]?)(?![A-Za-z0-9])",
    re.IGNORECASE,
)

# Long-form prefixes collapse onto a canonical short form.
_CANONICAL = {"ALARM": "ALM", "ERROR": "ERR", "FAULT": "FLT", "WARN": "WRN"}


def normalize_error_code(code: str) -> str:
    """'e-012' -> 'E012', 'Alarm 2104' -> 'ALM2104'.

    Unrecognised input is upper-cased with separators removed.
    """
    match = ERROR_CODE_RE.fullmatch(code.strip())
    if not match:
        return re.sub(r"[\s\-_.:#/]+", "", code.upper())[:50]
    prefix = match["prefix"].upper()
    return f"{_CANONICAL.get(prefix, prefix)}{match['num']}{match['suffix'].upper()}"


def extract_error_codes(text: str, limit: int = 25) -> list[str]:
    """Unique normalised codes in order of first appearance.

    Single-letter prefixes (E, F, A, ...) only count when written tightly or with a
    hyphen ("E07", "F-0003"), so ordinary prose like "a 5 mm gap" is not a code.
    """
    seen: dict[str, None] = {}
    for match in ERROR_CODE_RE.finditer(text):
        raw = match.group(0)
        prefix = match["prefix"]
        if len(prefix) == 1:
            if not prefix.isupper() or " " in raw or len(match["num"]) < 2:
                continue
        seen.setdefault(normalize_error_code(raw), None)
        if len(seen) >= limit:
            break
    return list(seen)


def codes_to_metadata(codes: list[str]) -> str:
    """ChromaDB metadata values must be scalars, so codes are stored as '|E012|ALM2104|'."""
    return f"|{'|'.join(codes)}|" if codes else ""


def metadata_to_codes(value: str | None) -> list[str]:
    return [c for c in (value or "").split("|") if c]
