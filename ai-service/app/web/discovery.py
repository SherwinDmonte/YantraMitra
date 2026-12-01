"""Live web discovery: targeted queries -> Tavily -> fetch -> extract -> verify.

Every accepted document keeps full provenance (URL, title, publisher domain,
document date, retrieval time, source class). Every rejected source is reported
with its reason, so nothing disappears silently.
"""

import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass, field
from datetime import UTC, datetime
from urllib.parse import urlsplit, urlunsplit

from app.core.config import get_settings
from app.core.logging import get_logger
from app.rag.error_codes import normalize_error_code
from app.schemas.common import MachineContext
from app.web import cache, compat, fetcher, search, trust
from app.web.extract import ExtractedDocument, ExtractionFailed, extract_html, extract_pdf_bytes

log = get_logger("web.discovery")

# Not remembered in the cache: retried on the next request.
_TRANSIENT = {"timeout", "network_error", "http_error", "deadline"}


@dataclass
class WebDocument:
    url: str
    title: str
    source: trust.SourceClass
    extracted: ExtractedDocument
    retrieved_at: str
    mentions_code: bool = False


@dataclass
class Discovery:
    queries: list[str]
    documents: list[WebDocument] = field(default_factory=list)
    rejected: list[dict] = field(default_factory=list)  # {url, reason}
    searches_made: int = 0  # real Tavily calls (credits spent)
    searches_cached: int = 0
    budget_exhausted: bool = False
    timed_out: bool = False  # the deadline stopped further searches / downloads
    latency_ms: float = 0


def build_queries(
    machine: MachineContext, error_code: str | None, problem: str | None, max_queries: int
) -> list[str]:
    """Most specific first: the code query, then the manual, then general troubleshooting."""
    maker, model = machine.manufacturer.strip(), machine.model.strip()
    queries: list[str] = []
    if error_code and error_code.strip():
        code = error_code.strip()
        queries.append(f'"{maker}" "{model}" error {code}')
        normalised = normalize_error_code(code)
        if normalised.lower() != code.lower().replace(" ", ""):
            queries.append(f'"{maker}" "{model}" alarm {normalised}')
    queries.append(f'"{maker}" "{model}" manual filetype:pdf')
    topic = " ".join((problem or "").split()[:12])
    queries.append(f'"{maker}" "{model}" troubleshooting {topic}'.strip())
    return list(dict.fromkeys(queries))[:max_queries]


def _canonical(url: str) -> str:
    """Drop fragments and tracking parameters so the same page is fetched once."""
    parts = urlsplit(url)
    query = "&".join(
        p
        for p in parts.query.split("&")
        if p and not p.lower().startswith(("utm_", "gclid", "fbclid"))
    )
    return urlunsplit((parts.scheme, parts.netloc.lower(), parts.path, query, ""))


def _load_document(
    url: str, deadline: float | None = None
) -> tuple[ExtractedDocument | None, str | None, str | None]:
    """(document, final_url, rejection_reason) - from the cache when possible."""
    settings = get_settings()
    cached = cache.get_page(url)
    if cached is not None:
        if cached.get("rejected"):
            return None, None, cached["rejected"]
        return ExtractedDocument.from_dict(cached["document"]), cached.get("final_url", url), None

    try:
        page = fetcher.fetch(url, deadline=deadline)
    except fetcher.FetchBlocked as exc:
        # Rules and restrictions are remembered for a day so the site is not asked again;
        # temporary failures are not cached and are retried next time.
        if exc.reason not in _TRANSIENT:
            cache.put_page(url, {"rejected": exc.reason})
        return None, None, exc.reason

    duplicate_of = cache.seen_content(cache.content_hash(page.body), url)
    if duplicate_of:
        cache.put_page(url, {"rejected": "duplicate_content"})
        return None, None, "duplicate_content"

    try:
        if page.content_type == "pdf":
            document = extract_pdf_bytes(page.body, settings.web_max_pdf_pages)
        else:
            document = extract_html(page.body, page.url)
    except ExtractionFailed as exc:
        cache.put_page(url, {"rejected": exc.reason})
        return None, None, exc.reason

    raw = page.body if page.content_type == "pdf" else None
    cache.put_page(url, {"document": document.as_dict(), "final_url": page.url}, raw=raw)
    return document, page.url, None


def discover(
    machine: MachineContext,
    error_code: str | None = None,
    problem: str | None = None,
    max_queries: int = 3,
    max_results: int = 5,
    deadline: float | None = None,
    sink: list | None = None,
) -> Discovery:
    """Search, download and verify web documents for a machine.

    `deadline` (time.monotonic()): no new search or download starts after it, and
    downloads in progress are cut off at it.
    `sink`: every accepted document is also appended here the moment it is verified, so
    a caller that stops waiting (its own budget ran out) keeps what has been found.
    """
    started = time.perf_counter()

    def late() -> bool:
        return deadline is not None and time.monotonic() >= deadline

    settings = get_settings()
    queries = build_queries(machine, error_code, problem, max_queries)
    result = Discovery(queries=queries)
    codes = [normalize_error_code(error_code)] if error_code and error_code.strip() else []

    # 1. Search (cached / budgeted).
    hits: dict[str, dict] = {}
    for query in queries:
        if late():
            result.timed_out = True
            break
        try:
            found, from_cache = search.search(query, max_results=max_results)
        except search.SearchBudgetExceeded:
            result.budget_exhausted = True
            log.warning("Daily web search budget (%d) reached", settings.web_daily_search_limit)
            break
        result.searches_cached += from_cache
        result.searches_made += not from_cache
        for item in found:
            hits.setdefault(_canonical(item["url"]), item)

    # 2. Classify and prioritise, so the fetch budget goes to the most promising pages:
    #    names the model (title / URL / snippet) > trust > PDF > search score.
    excluded = settings.web_excluded_domains
    for url in [
        u
        for u in hits
        if trust.host_of(u) in excluded or any(trust.host_of(u).endswith("." + d) for d in excluded)
    ]:
        result.rejected.append({"url": url, "reason": "excluded_domain"})
        del hits[url]

    def priority(entry):
        url, item, source = entry
        head = f"{item.get('title', '')} {url}"
        named = compat.mentions_model(f"{head} {item.get('snippet', '')}", machine.model)
        wrong = compat.is_different_model(head, machine.model)
        is_pdf = urlsplit(url).path.lower().endswith(".pdf")
        return (wrong, not named, -source.trust, not is_pdf, -(item.get("score") or 0))

    candidates = sorted(
        ((url, item, trust.classify(url, machine.manufacturer)) for url, item in hits.items()),
        key=priority,
    )
    to_fetch = candidates[: settings.web_max_fetches]
    for url, _, _ in candidates[settings.web_max_fetches :]:
        result.rejected.append({"url": url, "reason": "fetch_limit"})

    # 3. Fetch + extract (a few sites in parallel; each site is still rate-limited), then
    # 4. verify each page as soon as it arrives.
    def load(entry):
        return (None, None, "deadline") if late() else _load_document(entry[0], deadline)

    retrieved_at = datetime.now(UTC).isoformat()
    accepted: dict[int, WebDocument] = {}
    with ThreadPoolExecutor(max_workers=3) as pool:
        futures = {pool.submit(load, entry): i for i, entry in enumerate(to_fetch)}
        for future in as_completed(futures):
            i = futures[future]
            url, item, source = to_fetch[i]
            document, final_url, reason = future.result()
            if document is None:
                result.timed_out = result.timed_out or reason == "deadline"
                result.rejected.append({"url": url, "reason": reason})
                continue
            title = document.title or item.get("title") or url
            verdict = compat.verify(
                title=title,
                url=final_url or url,
                text=document.full_text,
                manufacturer=machine.manufacturer,
                model=machine.model,
                is_official=source.is_official,
                error_codes=codes,
            )
            if not verdict.accepted:
                result.rejected.append({"url": url, "reason": verdict.reason})
                continue
            document.document_date = document.document_date or item.get("published_date")
            web_doc = WebDocument(
                final_url or url, title, source, document, retrieved_at, verdict.mentions_code
            )
            accepted[i] = web_doc
            if sink is not None:
                sink.append(web_doc)
    # Same order as the fetch priority, whatever order the downloads finished in.
    result.documents = [accepted[i] for i in sorted(accepted)]

    result.latency_ms = round((time.perf_counter() - started) * 1000, 1)
    log.info(
        "web discovery %s %s: %d queries (%d new searches), %d accepted, %d rejected, %.0f ms",
        machine.manufacturer,
        machine.model,
        len(queries),
        result.searches_made,
        len(result.documents),
        len(result.rejected),
        result.latency_ms,
    )
    return result
