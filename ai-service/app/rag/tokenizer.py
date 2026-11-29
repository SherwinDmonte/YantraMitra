"""Tokeniser shared by BM25 indexing and querying.

Generic tokenisers split "E-012" into "e" and "012" and "M8x1.25" into pieces,
destroying exactly the identifiers technicians search for. This one keeps
technical identifiers whole and adds their normalised error-code form, so
"E-012", "E 012" and "e012" all match.
"""

import re

from app.rag.error_codes import code_variants, extract_error_codes

# Bump whenever tokenize() output changes: cached BM25 snapshots built with an older
# tokenizer are then rebuilt instead of being reused.
TOKENIZER_VERSION = 3

_KEEP_S = ("ss", "us", "is", "os", "as")


def _singular(word: str) -> str:
    """Light plural folding for plain words ('valves' -> 'valve', 'batteries' -> 'battery').

    Deliberately minimal (no full stemmer): identifiers with digits are never touched,
    and short words and endings like -ss / -us / -is are kept ('pass', 'bus', 'axis').
    """
    if len(word) <= 3 or not word.isalpha() or not word.endswith("s"):
        return word
    if word.endswith("ies") and len(word) > 4:
        return word[:-3] + "y"
    if word.endswith(_KEEP_S):
        return word
    return word[:-1]


# Words, or identifiers joined by - . / _ x (e.g. e-012, m8x1.25, 6205-2rs, v2.1)
_TOKEN_RE = re.compile(r"[a-z0-9]+(?:[\-./_x][a-z0-9]+)*", re.IGNORECASE)

# Small English stop-word list; technical words are never removed.
STOP_WORDS = frozenset(
    "a an and are as at be been but by can could do does for from has have if in into is it its "
    "may must no not of on or should so such than that the their then there these they this to "
    "was were when which while will with you your".split()
)


def tokenize(text: str) -> list[str]:
    tokens: list[str] = []
    for match in _TOKEN_RE.finditer(text.lower()):
        token = match.group(0).strip("-./_")
        if not token or token in STOP_WORDS:
            continue
        tokens.append(_singular(token))
        # Also index the parts of compound identifiers ("6205-2rs" -> "6205", "2rs").
        if re.search(r"[\-./_]", token):
            tokens.extend(p for p in re.split(r"[\-./_]", token) if len(p) > 1)
    # Normalised error codes become extra tokens ("e-012" -> "e012", "e12").
    for code in extract_error_codes(text):
        tokens.extend(code_variants(code))
    return tokens


def query_tokens(text: str, error_codes: list[str] | None = None) -> list[str]:
    """Tokens for a search query: tokenize() plus every form of explicitly given codes.

    Codes typed loosely by a user ("E 12") are not picked up from free text, so the
    caller passes them separately.
    """
    tokens = tokenize(text)
    for code in error_codes or []:
        tokens.extend(code_variants(code))
    return tokens
