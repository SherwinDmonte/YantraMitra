"""On-disk cache for web discovery, in WEB_CACHE_DIR (git-ignored under storage/).

    search/<sha>.json         Tavily results for one query (TTL: WEB_SEARCH_CACHE_HOURS)
    pages/<sha>.json          extracted document for one URL (TTL: WEB_CONTENT_CACHE_HOURS)
    pages/<sha>.bin           raw downloaded bytes (PDFs are re-read from here)
    content_index.json        content hash -> URL, so identical documents found under
                              different URLs are processed once
    usage.json                Tavily searches made per day (the daily budget)

Everything is plain JSON so it can be inspected or deleted safely at any time.
"""

import hashlib
import json
import threading
import time
from datetime import date
from pathlib import Path

from app.core.config import get_settings

_lock = threading.Lock()


def _key(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()[:32]


def _dir(*parts: str) -> Path:
    path = get_settings().web_cache_dir.joinpath(*parts)
    path.mkdir(parents=True, exist_ok=True)
    return path


def _read_json(path: Path) -> dict | None:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def _write_json(path: Path, data: dict) -> None:
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    tmp.replace(path)


def _fresh(entry: dict | None, hours: float) -> bool:
    return bool(entry) and (time.time() - entry.get("cached_at", 0)) < hours * 3600


# ------------------------------------------------------------------ search results


def get_search(query_key: str) -> list[dict] | None:
    entry = _read_json(_dir("search") / f"{_key(query_key)}.json")
    if _fresh(entry, get_settings().web_search_cache_hours):
        return entry["results"]
    return None


def put_search(query_key: str, results: list[dict]) -> None:
    path = _dir("search") / f"{_key(query_key)}.json"
    _write_json(path, {"cached_at": time.time(), "query": query_key, "results": results})


# ------------------------------------------------------------------ pages


def page_paths(url: str) -> tuple[Path, Path]:
    base = _dir("pages") / _key(url)
    return base.with_suffix(".json"), base.with_suffix(".bin")


# Rejections (robots rules, restrictions, unusable content) are remembered for a day
# only: sites change their rules, and extraction improvements should get a new chance.
REJECTION_CACHE_HOURS = 24


def get_page(url: str) -> dict | None:
    """Cached extraction result (30 days) or rejection (24 h) for a URL."""
    entry = _read_json(page_paths(url)[0])
    hours = REJECTION_CACHE_HOURS if entry and entry.get("rejected") else None
    if _fresh(entry, hours if hours is not None else get_settings().web_content_cache_hours):
        return entry
    return None


def put_page(url: str, entry: dict, raw: bytes | None = None) -> None:
    meta_path, raw_path = page_paths(url)
    if raw is not None:
        raw_path.write_bytes(raw)
    _write_json(meta_path, {**entry, "url": url, "cached_at": time.time()})


# ------------------------------------------------------------------ de-duplication


def content_hash(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()


def seen_content(digest: str, url: str) -> str | None:
    """Record that `url` has content `digest`; return the *other* URL if already seen."""
    path = get_settings().web_cache_dir / "content_index.json"
    with _lock:
        _dir()
        index = _read_json(path) or {}
        first = index.get(digest)
        if first and first != url:
            return first
        index[digest] = url
        _write_json(path, index)
    return None


# ------------------------------------------------------------------ daily search budget


def searches_today() -> int:
    data = _read_json(get_settings().web_cache_dir / "usage.json") or {}
    return int(data.get(date.today().isoformat(), 0))


def try_spend_search() -> bool:
    """Reserve one Tavily search from today's budget. False when the budget is used up."""
    settings = get_settings()
    path = settings.web_cache_dir / "usage.json"
    with _lock:
        _dir()
        data = _read_json(path) or {}
        today = date.today().isoformat()
        used = int(data.get(today, 0))
        if used >= settings.web_daily_search_limit:
            return False
        # Keep only the last 60 days.
        data = {k: v for k, v in data.items() if k >= _days_ago(60)}
        data[today] = used + 1
        _write_json(path, data)
    return True


def _days_ago(days: int) -> str:
    return date.fromordinal(date.today().toordinal() - days).isoformat()
