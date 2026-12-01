"""Polite, rule-respecting page fetcher.

Rules (never bypassed):
- robots.txt is checked for every URL *and* every redirect hop, using our own
  User-Agent; a robots.txt that cannot be read because of a server error, or that
  is forbidden (401/403), means "do not fetch" (RFC 9309 behaviour).
- Access restrictions are respected: 401 / 402 / 403 / 407 / 451 responses, and
  redirects to login / sign-in / paywall pages, are treated as "restricted". No
  cookies, credentials or tricks are ever used to get past them.
- A generic identifying User-Agent (no personal data), timeouts, a per-site delay
  between requests and hard size limits (the download stops when exceeded).
"""

import re
import threading
import time
from dataclasses import dataclass
from urllib.parse import urljoin, urlsplit
from urllib.robotparser import RobotFileParser

import httpx

from app.core.config import get_settings
from app.core.logging import get_logger

log = get_logger("web.fetch")

_RESTRICTED_STATUS = {401, 402, 403, 407, 451}
_LOGIN_PATH = re.compile(
    r"/(login|log-in|signin|sign-in|sso|auth|account/login|paywall|subscribe)\b", re.I
)
_MAX_REDIRECTS = 5
_ROBOTS_TTL = 24 * 3600


class FetchBlocked(Exception):
    """The page may not or cannot be fetched. `reason` is a short machine-readable code."""

    def __init__(self, reason: str, detail: str = "") -> None:
        super().__init__(f"{reason}: {detail}" if detail else reason)
        self.reason = reason


@dataclass
class FetchedPage:
    url: str  # final URL after redirects
    content_type: str  # "pdf" | "html"
    body: bytes
    status: int


def _client() -> httpx.Client:
    """New client per fetch: no cookie jar is carried between sites. Tests replace this."""
    settings = get_settings()
    return httpx.Client(
        headers={
            "User-Agent": settings.web_user_agent,
            "Accept": "text/html,application/pdf;q=0.9,*/*;q=0.5",
        },
        timeout=settings.web_fetch_timeout,
        follow_redirects=False,
    )


# ------------------------------------------------------------------ rate limit


_last_hit: dict[str, float] = {}
_rate_lock = threading.Lock()


def _wait_for_host(host: str) -> None:
    delay = get_settings().web_host_delay
    with _rate_lock:
        now = time.monotonic()
        wait = _last_hit.get(host, 0) + delay - now
        _last_hit[host] = max(now, _last_hit.get(host, 0) + delay)
    if wait > 0:
        time.sleep(wait)


# ------------------------------------------------------------------ robots.txt


_robots: dict[str, tuple[float, RobotFileParser | None, bool]] = {}
_robots_lock = threading.Lock()


def _load_robots(origin: str) -> tuple[RobotFileParser | None, bool]:
    """(parser, allow_all). allow_all=True when robots.txt is absent (4xx except 401/403)."""
    host = urlsplit(origin).hostname or ""
    _wait_for_host(host)
    try:
        with _client() as client:
            response = client.get(f"{origin}/robots.txt", follow_redirects=True)
    except httpx.HTTPError:
        return None, False  # unreachable -> do not fetch
    if response.status_code in (401, 403):
        return None, False
    if 400 <= response.status_code < 500:
        return None, True
    if response.status_code >= 500:
        return None, False
    parser = RobotFileParser()
    parser.parse(response.text.splitlines())
    return parser, False


def robots_allows(url: str) -> bool:
    parts = urlsplit(url)
    origin = f"{parts.scheme}://{parts.netloc}"
    with _robots_lock:
        entry = _robots.get(origin)
    if entry is None or time.time() - entry[0] > _ROBOTS_TTL:
        parser, allow_all = _load_robots(origin)
        entry = (time.time(), parser, allow_all)
        with _robots_lock:
            _robots[origin] = entry
    _, parser, allow_all = entry
    if parser is None:
        return allow_all
    return parser.can_fetch(get_settings().web_user_agent, url)


def clear_robots_cache() -> None:
    with _robots_lock:
        _robots.clear()
    with _rate_lock:
        _last_hit.clear()


# ------------------------------------------------------------------ fetch


_GENERIC_TYPES = ("application/octet-stream", "binary/octet-stream", "application/download", "")


def _kind(url: str, content_type: str) -> str | None:
    """'pdf', 'html', 'sniff' (generic type: decide from the first bytes) or None."""
    ct = content_type.lower().split(";")[0].strip()
    if "pdf" in ct:
        return "pdf"
    if "html" in ct or "xml" in ct or ct.startswith("text/"):
        return "html"
    if ct in _GENERIC_TYPES or urlsplit(url).path.lower().endswith(".pdf"):
        return "sniff"
    return None


def fetch(url: str, deadline: float | None = None) -> FetchedPage:
    """Download one page or PDF, following up to 5 redirects. Raises FetchBlocked.

    `deadline` (time.monotonic()): each request's timeout is cut to the time left, so a
    slow download cannot run past the caller's web budget ("deadline" if none is left).
    """
    settings = get_settings()
    current = url
    for _ in range(_MAX_REDIRECTS + 1):
        timeout = settings.web_fetch_timeout
        if deadline is not None:
            timeout = min(timeout, deadline - time.monotonic())
            if timeout < 1:  # checked first, so a late fetch makes no request at all
                raise FetchBlocked("deadline", current)
        if urlsplit(current).scheme not in ("http", "https"):
            raise FetchBlocked("unsupported_scheme", current)
        if _LOGIN_PATH.search(urlsplit(current).path):
            raise FetchBlocked("restricted", "login or paywall page")
        if not robots_allows(current):
            raise FetchBlocked("robots_disallowed", current)

        _wait_for_host(urlsplit(current).hostname or "")
        try:
            with _client() as client, client.stream("GET", current, timeout=timeout) as response:
                if response.is_redirect:
                    location = response.headers.get("location")
                    if not location:
                        raise FetchBlocked("bad_redirect")
                    current = urljoin(current, location)
                    continue
                if response.status_code in _RESTRICTED_STATUS:
                    raise FetchBlocked("restricted", f"HTTP {response.status_code}")
                if response.status_code >= 400:
                    raise FetchBlocked("http_error", f"HTTP {response.status_code}")

                kind = _kind(current, response.headers.get("content-type", ""))
                if kind is None:
                    raise FetchBlocked("unsupported_type", response.headers.get("content-type", ""))
                html_limit = settings.web_max_html_bytes
                limit = html_limit if kind == "html" else settings.web_max_pdf_bytes
                declared = int(response.headers.get("content-length") or 0)
                if declared > limit:
                    raise FetchBlocked("too_large", f"{declared} bytes")
                body = bytearray()
                for piece in response.iter_bytes():
                    body.extend(piece)
                    if kind == "sniff" and len(body) >= 5:
                        # Servers often label PDFs as generic binaries: check the signature.
                        if not bytes(body[:5]).startswith(b"%PDF-"):
                            raise FetchBlocked("unsupported_type", "not a PDF or HTML page")
                        kind = "pdf"
                    if len(body) > limit:
                        raise FetchBlocked("too_large", f"> {limit} bytes")
                if kind == "sniff":
                    raise FetchBlocked("unsupported_type", "empty response")
                return FetchedPage(current, kind, bytes(body), response.status_code)
        except httpx.TimeoutException as exc:
            raise FetchBlocked("timeout", current) from exc
        except httpx.HTTPError as exc:
            raise FetchBlocked("network_error", type(exc).__name__) from exc
    raise FetchBlocked("too_many_redirects", url)
