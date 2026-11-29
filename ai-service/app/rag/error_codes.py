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


_KEY_RE = re.compile(r"^(?P<prefix>[A-Z]*?)(?P<num>\d+)(?P<suffix>[A-Z]?)$")


def code_key(code: str) -> str:
    """Comparison key that also ignores leading zeros.

    'E012', 'E-012', 'E 12' and 'e12' all map to 'E12'; bare alarm numbers such as
    '025201' map to '25201'. Stored metadata keeps the normalised form (with zeros);
    matching always compares keys.
    """
    normalised = normalize_error_code(code)
    match = _KEY_RE.match(normalised)
    if not match:
        return normalised
    return f"{match['prefix']}{int(match['num'])}{match['suffix']}"


def code_variants(code: str) -> list[str]:
    """Lower-case token forms of a code for BM25 ('E012' -> ['e012', 'e12'])."""
    variants = {normalize_error_code(code).lower(), code_key(code).lower()}
    return sorted(v for v in variants if v)


def code_pattern(code: str) -> re.Pattern:
    """Regex finding a code in raw text however it is written ('E12' finds 'E-012', 'e 12')."""
    key = code_key(code)
    match = _KEY_RE.match(key)
    if not match:
        return re.compile(rf"(?<![A-Za-z0-9]){re.escape(key)}(?![A-Za-z0-9])", re.IGNORECASE)
    prefix = match["prefix"]
    # Long-form prefixes in the text ("Alarm 2104") also match the canonical key ("ALM2104").
    long_forms = [long for long, short in _CANONICAL.items() if short == prefix]
    prefix_re = "|".join(re.escape(p) for p in [prefix, *long_forms]) if prefix else ""
    sep = r"[\s\-_.:#]?" if prefix else ""
    body = rf"(?:{prefix_re}){sep}0*{match['num']}{re.escape(match['suffix'])}"
    return re.compile(rf"(?<![A-Za-z0-9]){body}(?![A-Za-z0-9])", re.IGNORECASE)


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
