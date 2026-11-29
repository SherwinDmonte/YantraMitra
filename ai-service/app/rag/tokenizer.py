"""Tokeniser shared by BM25 indexing and querying.

Generic tokenisers split "E-012" into "e" and "012" and "M8x1.25" into pieces,
destroying exactly the identifiers technicians search for. This one keeps
technical identifiers whole and adds their normalised error-code form, so
"E-012", "E 012" and "e012" all match.
"""

import re

from app.rag.error_codes import extract_error_codes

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
        tokens.append(token)
        # Also index the parts of compound identifiers ("6205-2rs" -> "6205", "2rs").
        if re.search(r"[\-./_]", token):
            tokens.extend(p for p in re.split(r"[\-./_]", token) if len(p) > 1)
    # Normalised error codes become extra tokens ("e-012" -> "e012").
    tokens.extend(code.lower() for code in extract_error_codes(text))
    return tokens
