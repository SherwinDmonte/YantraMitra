"""Source classification and trust scoring for web evidence.

Classes, most to least trusted:
- official          the manufacturer's own domain (or a sub-domain of it)
- known_technical   recognised engineering publications and agencies
- third_party       any other site (distributors, manual mirrors, blogs)
- forum             discussion sites - useful hints, never authoritative

The trust weight multiplies a web chunk's final score, so official documentation
outranks equally relevant forum posts.
"""

import json
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from urllib.parse import urlsplit

from app.core.config import get_settings
from app.rag.query_builder import compact

_DEFAULT_FILE = Path(__file__).with_name("official_domains.json")

TRUST_WEIGHTS = {
    "official": 1.0,
    "known_technical": 0.85,
    "third_party": 0.7,
    "forum": 0.5,
}


@dataclass(frozen=True)
class SourceClass:
    category: str  # official | known_technical | third_party | forum
    domain: str  # host without "www."
    trust: float

    @property
    def is_official(self) -> bool:
        return self.category == "official"


@lru_cache
def _domain_config(path: str) -> dict:
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    makers = {
        compact(name): [d.lower() for d in domains]
        for name, domains in data["manufacturers"].items()
    }
    return {
        "manufacturers": makers,
        "known": [d.lower() for d in data.get("knownTechnical", [])],
        "forums": [d.lower() for d in data.get("forums", [])],
    }


def domain_config() -> dict:
    custom = get_settings().web_official_domains_file
    return _domain_config(str(custom or _DEFAULT_FILE))


def host_of(url: str) -> str:
    host = (urlsplit(url).hostname or "").lower()
    return host[4:] if host.startswith("www.") else host


def _on_domain(host: str, domains: list[str]) -> bool:
    return any(host == d or host.endswith("." + d) for d in domains)


def official_domains(manufacturer: str | None) -> list[str]:
    """Official domains for a manufacturer ('Atlas Copco' -> ['atlascopco.com', ...])."""
    if not manufacturer:
        return []
    makers = domain_config()["manufacturers"]
    key = compact(manufacturer)
    if key in makers:
        return makers[key]
    # "Siemens AG", "ABB Robotics": match a known maker contained in the name.
    for name, domains in sorted(makers.items(), key=lambda kv: -len(kv[0])):
        if name and name in key:
            return domains
    return []


def classify(url: str, manufacturer: str | None) -> SourceClass:
    host = host_of(url)
    config = domain_config()
    if _on_domain(host, official_domains(manufacturer)):
        category = "official"
    elif _on_domain(host, config["forums"]) or host.startswith(("forum.", "forums.", "community.")):
        category = "forum"
    elif _on_domain(host, config["known"]):
        category = "known_technical"
    else:
        category = "third_party"
    return SourceClass(category, host, TRUST_WEIGHTS[category])
