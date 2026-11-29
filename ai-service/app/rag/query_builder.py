"""Query understanding: turn a troubleshooting request into search inputs.

Rule-based (no LLM call), so it is free, fast and deterministic:

- error codes - the explicit `error_code` plus any found in the text, normalised
- manufacturer / model - from the machine context, else detected in the text by
  matching the manufacturers and models of the user's own documents (plus a short
  list of well-known makers)
- category - from the machine context, else keyword hints ("compressor" -> air_compressor)
- identifiers - part numbers, terminals, parameters ("X122", "M8x1.25", "F1.12")
- technical terms - recognised troubleshooting vocabulary

One `search_text` feeds dense retrieval, BM25 and the cross-encoder: the description
plus any error code it does not already mention. Manufacturer / model words are
deliberately left out - they appear on title pages, addresses and legal notices, so
adding them ranks boilerplate above the actual fix (measured in the Phase 7
evaluation). The machine is enforced through metadata filters and the compatibility
factor instead.
"""

import re
from dataclasses import asdict, dataclass, field

from app.rag.error_codes import extract_error_codes, normalize_error_code
from app.schemas.common import MachineCategory, MachineContext

# Well-known makers, recognised even before the user has uploaded their manuals.
KNOWN_MANUFACTURERS = (
    "ABB", "Allen-Bradley", "Atlas Copco", "Bosch Rexroth", "Danfoss", "DMG Mori", "Fanuc",
    "Festo", "Grundfos", "Haas", "Heidenhain", "Ingersoll Rand", "Kaeser", "KUKA",
    "Lincoln Electric", "Mazak", "Miller", "Mitsubishi", "Okuma", "Omron", "Parker",
    "Rexroth", "Rockwell", "Schneider", "Siemens", "SKF", "Sulzer", "WEG", "Yaskawa",
)  # fmt: skip

CATEGORY_HINTS: dict[MachineCategory, tuple[str, ...]] = {
    MachineCategory.CNC_MACHINE: ("cnc", "lathe", "milling", "machining centre",
                                  "machining center", "spindle", "sinumerik", "fanuc"),
    MachineCategory.INDUSTRIAL_ROBOT: ("robot", "manipulator", "flexpendant", "teach pendant"),
    MachineCategory.ELECTRIC_MOTOR: ("motor winding", "induction motor", "electric motor"),
    MachineCategory.AIR_COMPRESSOR: ("compressor", "compressed air", "air receiver"),
    MachineCategory.HYDRAULIC_SYSTEM: ("hydraulic", "power unit", "hydraulic fluid"),
    MachineCategory.PUMP: ("pump", "impeller", "cavitation"),
    MachineCategory.CONVEYOR_SYSTEM: ("conveyor", "belt tracking"),
    MachineCategory.GENERATOR: ("generator", "genset", "alternator"),
    MachineCategory.WELDING_MACHINE: ("welding", "welder", "torch"),
    MachineCategory.PACKAGING_MACHINERY: ("packaging", "sealer", "wrapper"),
}  # fmt: skip

TECHNICAL_TERMS = frozenset(
    "alarm fault error warning trip shutdown overload overheating overheat temperature "
    "pressure vibration noise leak leakage seal bearing spindle encoder resolver servo drive "
    "inverter converter motor pump valve filter oil lubrication grease coolant cooling fan "
    "fuse contactor relay sensor calibration backlash alignment wear current voltage phase "
    "insulation winding brake clutch gearbox belt coupling hose fitting cylinder nozzle "
    "separator condensate thermostat firmware parameter".split()
)

# Letters and digits mixed, optionally joined by - . / x (X122, M8x1.25, 6205-2RS, F1.12)
_IDENTIFIER_RE = re.compile(
    r"(?<![A-Za-z0-9])(?=[A-Za-z0-9.\-/]*\d)(?=[A-Za-z0-9.\-/]*[A-Za-z])"
    r"[A-Za-z0-9](?:[A-Za-z0-9]|[.\-/](?=[A-Za-z0-9]))*"
)
_WORD_RE = re.compile(r"[a-z]+")


def compact(value: str) -> str:
    """'GA 250' -> 'ga250', 'IRB-14000' -> 'irb14000' (for loose identifier matching)."""
    return re.sub(r"[^a-z0-9]", "", value.lower())


@dataclass
class Entities:
    manufacturer: str | None = None
    model: str | None = None
    category: str | None = None
    error_codes: list[str] = field(default_factory=list)
    identifiers: list[str] = field(default_factory=list)
    terms: list[str] = field(default_factory=list)
    # Where manufacturer/model came from: "machine", "query" or None.
    source: str | None = None


@dataclass
class QueryPlan:
    original: str
    search_text: str
    # "Atlas Copco GA250 (air compressor)" - for logs, debug output and (Phase 9) the prompt.
    machine_context: str | None
    error_codes: list[str]
    entities: Entities

    def as_dict(self) -> dict:
        return asdict(self)


def _contains_phrase(haystack: str, phrase: str) -> bool:
    return re.search(rf"(?<![a-z0-9]){re.escape(phrase.lower())}(?![a-z0-9])", haystack) is not None


def _detect_manufacturer(text: str, known: set[str]) -> str | None:
    lowered = text.lower()
    # Longest names first so "Bosch Rexroth" wins over "Rexroth".
    for name in sorted({*known, *KNOWN_MANUFACTURERS}, key=len, reverse=True):
        if _contains_phrase(lowered, name):
            return name
    return None


def _detect_model(text: str, known: set[str]) -> str | None:
    """A model from the user's documents mentioned in the text ('GA 250' finds 'GA250')."""
    text_compact = compact(text)
    text_tokens = {compact(t) for t in re.findall(r"[A-Za-z0-9\-]+", text)}
    best: tuple[int, str] | None = None
    for model in known:
        whole = compact(model)
        # Distinctive parts: tokens with a digit and >= 3 chars ("828D", "14000").
        parts = [compact(p) for p in re.findall(r"[A-Za-z0-9]+", model)]
        parts = [p for p in parts if len(p) >= 3 and re.search(r"\d", p)]
        if (len(whole) >= 3 and whole in text_compact) or any(p in text_tokens for p in parts):
            if best is None or len(whole) > best[0]:
                best = (len(whole), model)
    return best[1] if best else None


def _detect_category(text: str) -> str | None:
    lowered = text.lower()
    for category, hints in CATEGORY_HINTS.items():
        if any(_contains_phrase(lowered, h) for h in hints):
            return category.value
    return None


def extract_entities(
    text: str,
    machine: MachineContext | None = None,
    error_codes: list[str] | None = None,
    known_manufacturers: set[str] | None = None,
    known_models: set[str] | None = None,
) -> Entities:
    codes: list[str] = []
    for given in error_codes or []:
        if given.strip() and normalize_error_code(given) not in codes:
            codes.append(normalize_error_code(given))
    for code in extract_error_codes(text):
        if code not in codes:
            codes.append(code)

    entities = Entities(error_codes=codes)
    if machine:
        entities.manufacturer = machine.manufacturer
        entities.model = machine.model
        entities.category = machine.category.value
        entities.source = "machine"
    else:
        entities.manufacturer = _detect_manufacturer(text, known_manufacturers or set())
        entities.model = _detect_model(text, known_models or set())
        entities.category = _detect_category(text)
        if entities.manufacturer or entities.model:
            entities.source = "query"

    code_keys = {compact(c) for c in codes}
    entities.identifiers = list(
        dict.fromkeys(
            m.group(0)
            for m in _IDENTIFIER_RE.finditer(text)
            if compact(m.group(0)) not in code_keys
        )
    )[:15]
    words = _WORD_RE.findall(text.lower())
    entities.terms = list(dict.fromkeys(w for w in words if w in TECHNICAL_TERMS))[:15]
    return entities


def build_query(
    query: str,
    machine: MachineContext | None = None,
    error_codes: list[str] | None = None,
    known_manufacturers: set[str] | None = None,
    known_models: set[str] | None = None,
) -> QueryPlan:
    entities = extract_entities(query, machine, error_codes, known_manufacturers, known_models)

    # Make sure an explicitly given code is in the search text even if the user's
    # description does not repeat it.
    search_text = query
    missing = [c for c in entities.error_codes if compact(c) not in compact(query)]
    if missing:
        search_text = f"Error code {' '.join(missing)}: {query}"

    machine_context = None
    if machine:
        label = machine.custom_category or machine.category.value.replace("_", " ")
        machine_context = f"{machine.manufacturer} {machine.model} ({label})"

    return QueryPlan(
        original=query,
        search_text=search_text,
        machine_context=machine_context,
        error_codes=entities.error_codes,
        entities=entities,
    )
