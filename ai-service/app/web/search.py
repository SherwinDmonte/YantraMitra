"""Tavily web search with usage-safe defaults.

Credit protection (free tier: 1,000 credits / month):
- "basic" search depth only (1 credit per search; "advanced" costs 2)
- no Tavily answer, raw content or images (pages are fetched by our own polite
  fetcher instead, so robots.txt and access restrictions are respected)
- every query result is cached for WEB_SEARCH_CACHE_HOURS (default 7 days)
- a daily cap of WEB_DAILY_SEARCH_LIMIT real searches (default 30)
- a per-request cap of `max_queries` (see web.discovery)
"""

import threading

from app.core.config import get_settings
from app.core.errors import ServiceError
from app.core.logging import get_logger
from app.web import cache

log = get_logger("web.search")

_client = None
_client_lock = threading.Lock()


class SearchBudgetExceeded(Exception):
    """Today's Tavily search budget is used up (WEB_DAILY_SEARCH_LIMIT)."""


def _tavily():
    global _client
    settings = get_settings()
    if not settings.tavily_configured:
        raise ServiceError(503, "tavily_not_configured", "TAVILY_API_KEY is not set")
    with _client_lock:
        if _client is None:
            from tavily import TavilyClient

            _client = TavilyClient(api_key=settings.tavily_api_key)
    return _client


def reset_client() -> None:
    global _client
    with _client_lock:
        _client = None


def _call_tavily(query: str, max_results: int, include_domains: list[str] | None) -> list[dict]:
    """The only place that spends credits. Tests replace this function."""
    settings = get_settings()
    response = _tavily().search(
        query,
        search_depth=settings.web_search_depth,
        max_results=max_results,
        include_domains=include_domains or None,
        exclude_domains=settings.web_excluded_domains or None,
        include_answer=False,
        include_raw_content=False,
        include_images=False,
        timeout=30,
    )
    return [
        {
            "url": r.get("url"),
            "title": r.get("title") or "",
            "snippet": (r.get("content") or "")[:1000],
            "score": r.get("score"),
            "published_date": r.get("published_date"),
        }
        for r in response.get("results", [])
        if r.get("url", "").startswith(("http://", "https://"))
    ]


def search(
    query: str, max_results: int = 5, include_domains: list[str] | None = None
) -> tuple[list[dict], bool]:
    """Results for a query and whether they came from the cache.

    Raises SearchBudgetExceeded when a real search is needed but today's budget is spent.
    """
    key = f"{query}|{max_results}|{','.join(sorted(include_domains or []))}"
    cached = cache.get_search(key)
    if cached is not None:
        return cached, True
    if not cache.try_spend_search():
        raise SearchBudgetExceeded
    try:
        results = _call_tavily(query, max_results, include_domains)
    except ServiceError:
        raise
    except Exception as exc:  # network error, invalid key, Tavily quota exhausted
        log.warning("Tavily search failed for %r: %s", query, type(exc).__name__)
        raise ServiceError(502, "web_search_failed", "Web search failed") from exc
    cache.put_search(key, results)
    log.info(
        "Tavily search %r -> %d results (searches today: %d)",
        query,
        len(results),
        cache.searches_today(),
    )
    return results, False
