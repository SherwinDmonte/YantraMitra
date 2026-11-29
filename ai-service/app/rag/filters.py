"""One metadata filter, two back-ends.

Dense retrieval filters inside ChromaDB (a `where` clause); BM25 filters the same
candidates in Python. Both are built from the same MetadataFilter so the two lists
always cover exactly the same set of chunks before fusion.

Manufacturer and model are compared case-insensitively through the lower-cased
copies stored at ingestion (`manufacturer_lc`, `model_lc`).
"""

from collections.abc import Callable

from app.schemas.common import MetadataFilter


def _conditions(f: MetadataFilter) -> list[tuple[str, str, object]]:
    """(field, operator, value) triples; operator is 'eq' or 'in'."""
    conds: list[tuple[str, str, object]] = [("user_id", "eq", f.user_id)]
    if f.manufacturer:
        conds.append(("manufacturer_lc", "eq", f.manufacturer.lower()))
    if f.model:
        conds.append(("model_lc", "eq", f.model.lower()))
    if f.category:
        conds.append(("category", "eq", f.category.value))
    if f.revision:
        conds.append(("revision", "eq", f.revision))
    if f.document_ids:
        conds.append(("document_id", "in", list(f.document_ids)))
    return conds


def chroma_where(f: MetadataFilter) -> dict:
    """ChromaDB `where` clause ($and of $eq / $in). A single condition is not wrapped."""
    clauses = [
        {field: {"$eq": value} if op == "eq" else {"$in": value}}
        for field, op, value in _conditions(f)
    ]
    return clauses[0] if len(clauses) == 1 else {"$and": clauses}


def predicate(f: MetadataFilter) -> Callable[[dict], bool]:
    """Python equivalent of chroma_where() for BM25 candidates."""
    conds = _conditions(f)

    def matches(meta: dict) -> bool:
        for field, op, value in conds:
            actual = meta.get(field)
            if op == "eq" and actual != value:
                return False
            if op == "in" and actual not in value:
                return False
        return True

    return matches
