"""Rank fusion and scoring adjustments (pure functions, no I/O).

Reciprocal Rank Fusion (Cormack et al., 2009): each list contributes 1 / (k + rank)
for every chunk it contains (rank starts at 1). It uses ranks only, so the very
different score scales of cosine similarity and BM25 never have to be reconciled.
"""

import re

from app.rag.error_codes import code_key, code_pattern, metadata_to_codes
from app.rag.query_builder import compact

# Compatibility factors for evidence from a different machine than the one being
# troubleshot. Chunks without manufacturer/model metadata are not penalised.
SAME_MAKER_OTHER_MODEL = 0.85
OTHER_MANUFACTURER = 0.6


def rrf(ranked_lists: list[list[str]], k: int = 60) -> dict[str, float]:
    """Fuse ranked id lists: score(id) = sum over lists of 1 / (k + rank)."""
    scores: dict[str, float] = {}
    for ranked in ranked_lists:
        for rank, chunk_id in enumerate(ranked, start=1):
            scores[chunk_id] = scores.get(chunk_id, 0.0) + 1.0 / (k + rank)
    return scores


def ranks(pairs: list[tuple[str, float]]) -> dict[str, tuple[int, float]]:
    """[(id, score), ...] best-first -> {id: (rank, score)} with rank starting at 1."""
    return {cid: (i, score) for i, (cid, score) in enumerate(pairs, start=1)}


def has_error_code(text: str, metadata: dict, codes: list[str]) -> bool:
    """True if the chunk mentions any of the codes, however they are formatted."""
    if not codes:
        return False
    stored = {code_key(c) for c in metadata_to_codes(metadata.get("error_codes"))}
    for code in codes:
        if code_key(code) in stored or code_pattern(code).search(text):
            return True
    return False


def has_identifier(text: str, identifiers: list[str]) -> bool:
    """True if the chunk contains any query identifier (X122, F1.12, ...) verbatim."""
    for ident in identifiers:
        if re.search(rf"(?<![A-Za-z0-9]){re.escape(ident)}(?![A-Za-z0-9])", text, re.IGNORECASE):
            return True
    return False


def _same(a: str, b: str) -> bool:
    a, b = compact(a), compact(b)
    return bool(a and b) and (a == b or a in b or b in a)


def compatibility(metadata: dict, manufacturer: str | None, model: str | None) -> float:
    """1.0 for the target machine (or unknown), lower for another model / manufacturer."""
    chunk_maker = metadata.get("manufacturer")
    chunk_model = metadata.get("model")
    if manufacturer and chunk_maker and not _same(manufacturer, chunk_maker):
        return OTHER_MANUFACTURER
    if model and chunk_model and not _same(model, chunk_model):
        return SAME_MAKER_OTHER_MODEL
    return 1.0
