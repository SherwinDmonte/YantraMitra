"""Does a web document really belong to the machine being troubleshot?

A page is accepted when it mentions the target model (loosely: "GA 250" = "GA250")
and the manufacturer (by name, or by being on an official manufacturer domain).

It is rejected as a *different model* when its title / URL name sibling models of
the same family but not the target - e.g. a "GA75 manual" while troubleshooting a
GA250. Ranges that include the target are accepted ("GA90-GA315" covers GA250).
"""

import re
from dataclasses import dataclass

from app.rag.query_builder import compact

# "GA250", "GA 250", "IRB 14000", "828D" -> (letters, number, suffix)
_MODEL_PARTS = re.compile(r"^([a-z]*)\s*-?\s*(\d+)([a-z]*)", re.I)


@dataclass
class Verdict:
    accepted: bool
    # verified | model_not_mentioned | different_model | manufacturer_not_mentioned
    reason: str
    mentions_model: bool = False
    mentions_code: bool = False


def _family(model: str) -> tuple[str, int, str] | None:
    """('ga', 250, '') for 'GA250'; None for models without a number ('CytroPac')."""
    match = _MODEL_PARTS.match(model.strip())
    if not match:
        return None
    return match.group(1).lower(), int(match.group(2)), match.group(3).lower()


def mentions_model(text: str, model: str) -> bool:
    whole = compact(model)
    if len(whole) >= 3 and whole in compact(text):
        return True
    # Distinctive numeric part on its own ("14000" for "IRB 14000"), as a whole token.
    parts = [p for p in re.findall(r"[A-Za-z0-9]+", model) if len(p) >= 3 and re.search(r"\d", p)]
    return any(
        re.search(rf"(?<![A-Za-z0-9]){re.escape(p)}(?![A-Za-z0-9])", text, re.I) for p in parts
    )


def _sibling_numbers(text: str, letters: str) -> list[tuple[int, int | None]]:
    """Model numbers of the same family in text: [(90, 315), (75, None), ...] (ranges kept)."""
    if not letters:
        return []
    pattern = re.compile(
        rf"(?<![a-z0-9]){re.escape(letters)}\s?-?(\d+)[a-z]*"
        rf"(?:\s?(?:-|–|—|to|up to)\s?(?:{re.escape(letters)})?\s?-?(\d+))?",
        re.I,
    )
    return [(int(a), int(b) if b else None) for a, b in pattern.findall(text)]


def is_different_model(title_and_url: str, model: str) -> bool:
    family = _family(model)
    if family is None:
        return False
    letters, number, _ = family
    found = _sibling_numbers(title_and_url, letters)
    if not found:
        return False
    for low, high in found:
        if low == number or (high is not None and low <= number <= high):
            return False
    return True


def verify(
    *,
    title: str,
    url: str,
    text: str,
    manufacturer: str,
    model: str,
    is_official: bool,
    error_codes: list[str] | None = None,
) -> Verdict:
    from app.rag.fusion import has_error_code

    head = f"{title} {url}"
    if is_different_model(head, model):
        return Verdict(False, "different_model")
    in_text = mentions_model(f"{head}\n{text}", model)
    code = bool(error_codes) and has_error_code(text, {}, error_codes or [])
    if not in_text:
        return Verdict(False, "model_not_mentioned", mentions_code=code)
    maker_named = compact(manufacturer) in compact(f"{head} {text[:20000]}")
    if not (maker_named or is_official):
        return Verdict(False, "manufacturer_not_mentioned", True, code)
    return Verdict(True, "verified", True, code)
