"""Phase 8: live web discovery - without the internet and without spending credits.

Tavily is replaced by a fake (`search._call_tavily`), and every HTTP request goes
to an in-memory site (`httpx.MockTransport`) that serves robots.txt files, HTML
pages, PDFs, redirects and access-restricted pages.
"""

import httpx
import pytest

from app.schemas.common import MachineContext
from app.web import compat, discovery, search, trust
from tests.test_ingestion import VORTEX

# The real Tavily call, kept before any test replaces it (it fails before network use
# when no key is configured).
REAL_TAVILY_CALL = search._call_tavily

GA250 = {"category": "air_compressor", "manufacturer": "Atlas Copco", "model": "GA250"}

LONG = (
    "If condensate is not discharged from the moisture trap during loading, check the discharge "
    "pipe for clogging and remove, clean and check the float valve assembly. "
) * 3


def page(title: str, body: str) -> bytes:
    return (
        f"<html><head><title>{title}</title><meta name='date' content='2021-05-01'></head>"
        f"<body><nav>Home | Products | Contact</nav><article><h1>{title}</h1>"
        f"<h2>Condensate drain</h2><p>{body}</p></article><footer>(c) site</footer></body></html>"
    ).encode()


class FakeWeb:
    """A tiny internet: url -> (status, headers, body). Records every request."""

    def __init__(self):
        self.routes: dict[str, tuple[int, dict, bytes]] = {}
        self.requests: list[str] = []

    def add(self, url, body=b"", status=200, ctype="text/html", headers=None):
        self.routes[url] = (status, {"content-type": ctype, **(headers or {})}, body)

    def handler(self, request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        self.requests.append(url)
        if url not in self.routes:
            return httpx.Response(404, text="not found")
        status, headers, body = self.routes[url]
        return httpx.Response(status, headers=headers, content=body)


@pytest.fixture
def web(env, monkeypatch):
    """Isolated web cache, no per-site delay, a fake Tavily key and the fake internet."""
    from app.core.config import get_settings
    from app.web import fetcher

    monkeypatch.setenv("WEB_CACHE_DIR", str(env["tmp"] / "web_cache"))
    monkeypatch.setenv("WEB_HOST_DELAY", "0")
    monkeypatch.setenv("TAVILY_API_KEY", "tvly-test-key")
    get_settings.cache_clear()
    trust._domain_config.cache_clear()
    fetcher.clear_robots_cache()
    search.reset_client()

    fake = FakeWeb()
    monkeypatch.setattr(
        fetcher,
        "_client",
        lambda: httpx.Client(transport=httpx.MockTransport(fake.handler), follow_redirects=False),
    )
    results: dict[str, list[dict]] = {}
    calls: list[str] = []

    def fake_tavily(query, max_results, include_domains):
        calls.append(query)
        return results.get("*", [])

    monkeypatch.setattr(search, "_call_tavily", fake_tavily)
    fake.results, fake.calls = results, calls
    return fake


ALLOW_ALL = b"User-agent: *\nAllow: /\n"
DENY_ALL = b"User-agent: *\nDisallow: /\n"


def robots(fake, origin, rules):
    fake.add(f"{origin}/robots.txt", rules, ctype="text/plain")


def _hit(url, title="", score=0.5):
    return {"url": url, "title": title, "snippet": "", "score": score, "published_date": None}


def _search(client, auth, **body):
    payload = {"machine": GA250, "problem": "condensate not discharged", **body}
    response = client.post("/internal/search/web", json=payload, headers=auth)
    assert response.status_code == 200, response.text
    return response.json()


# ------------------------------------------------------------------ pure functions


def test_queries_are_targeted_and_capped():
    machine = MachineContext(**GA250)
    queries = discovery.build_queries(machine, "E-012", "oil temperature high", max_queries=5)
    assert queries[0] == '"Atlas Copco" "GA250" error E-012'
    assert '"Atlas Copco" "GA250" alarm E012' in queries
    assert '"Atlas Copco" "GA250" manual filetype:pdf' in queries
    assert queries[-1].startswith('"Atlas Copco" "GA250" troubleshooting oil temperature')
    assert len(discovery.build_queries(machine, "E-012", None, max_queries=2)) == 2


@pytest.mark.parametrize(
    "url,maker,category",
    [
        ("https://support.industry.siemens.com/cs/doc/123", "Siemens AG", "official"),
        ("https://www.atlascopco.com/en-us/compressors", "Atlas Copco", "official"),
        ("https://www.reddit.com/r/cnc/comments/x", "Siemens", "forum"),
        ("https://forum.example.org/t/1", "Siemens", "forum"),
        ("https://www.machinerylubrication.com/Read/1", "WEG", "known_technical"),
        ("https://www.manualslib.com/manual/1.html", "Atlas Copco", "third_party"),
        ("https://atlascopco.com.fake-site.net/x", "Atlas Copco", "third_party"),
    ],
)
def test_source_classification(web, url, maker, category):
    source = trust.classify(url, maker)
    assert source.category == category
    assert source.trust == trust.TRUST_WEIGHTS[category]


@pytest.mark.parametrize(
    "title,model,different",
    [
        ("GA75 instruction book", "GA250", True),
        ("GA 75 and GA 90 manual", "GA250", True),
        ("GA90 - GA315 instruction book", "GA250", False),  # range covers GA250
        ("GA250 service manual", "GA 250", False),
        ("SINUMERIK 840D alarms", "SINUMERIK 828D", True),
        ("SINUMERIK 828D/840D alarms", "SINUMERIK 828D", False),
        ("CytroPac data sheet", "CytroPac", False),  # no model number: never "different"
    ],
)
def test_different_model_detection(title, model, different):
    assert compat.is_different_model(title, model) is different


def test_blank_domains_file_setting_uses_builtin_map(web, monkeypatch):
    from app.core.config import get_settings

    monkeypatch.setenv("WEB_OFFICIAL_DOMAINS_FILE", "")
    get_settings.cache_clear()
    assert get_settings().web_official_domains_file is None
    assert trust.classify("https://new.abb.com/robotics", "ABB").is_official


def test_verify_requires_model_and_manufacturer():
    common = {"url": "https://x.example/p", "manufacturer": "Atlas Copco", "model": "GA250"}
    ok = compat.verify(
        title="GA250 drain", text="Atlas Copco GA250 ...", is_official=False, **common
    )
    assert ok.accepted
    no_model = compat.verify(
        title="Compressors", text="Atlas Copco GA90", is_official=False, **common
    )
    assert no_model.reason == "model_not_mentioned"
    no_maker = compat.verify(title="GA250", text="generic text", is_official=False, **common)
    assert no_maker.reason == "manufacturer_not_mentioned"
    # On the official domain the manufacturer name is implied.
    assert compat.verify(title="GA250", text="generic text", is_official=True, **common).accepted


# ------------------------------------------------------------------ discovery end to end


def test_official_page_is_verified_extracted_and_ranked_first(web, client, auth):
    official = "https://www.atlascopco.com/ga250/condensate"
    forum = "https://www.reddit.com/r/compressors/ga250"
    web.add(
        "https://www.atlascopco.com/robots.txt", b"User-agent: *\nAllow: /\n", ctype="text/plain"
    )
    robots(web, "https://www.reddit.com", ALLOW_ALL)
    web.add(official, page("Atlas Copco GA250 condensate drain", LONG))
    web.add(forum, page("Atlas Copco GA250 drain question", LONG.replace("check", "maybe check")))
    web.results["*"] = [_hit(forum, score=0.9), _hit(official, score=0.4)]

    data = _search(client, auth, debug=True)
    assert data["searchesMade"] == len(data["queries"]) and data["cached"] is False
    assert {s["sourceClass"] for s in data["sources"]} == {"official", "forum"}
    top = data["chunks"][0]
    assert top["source"]["url"] == official and top["source"]["isOfficial"] is True
    assert top["source"]["origin"] == "web" and top["source"]["publisher"] == "atlascopco.com"
    assert top["scores"]["trust"] == 1.0
    forum_scores = [c["scores"]["trust"] for c in data["chunks"] if "reddit" in c["source"]["url"]]
    assert forum_scores and all(t == trust.TRUST_WEIGHTS["forum"] for t in forum_scores)
    assert data["sources"][0]["documentDate"].startswith("2021-05-01")


def test_repeat_request_uses_cache_and_no_credits(web, client, auth):
    url = "https://www.atlascopco.com/ga250/condensate"
    web.add("https://www.atlascopco.com/robots.txt", b"", ctype="text/plain")
    web.add(url, page("Atlas Copco GA250 condensate drain", LONG))
    web.results["*"] = [_hit(url)]

    first = _search(client, auth)
    page_requests = web.requests.count(url)
    second = _search(client, auth)
    assert first["searchesMade"] > 0
    assert second["searchesMade"] == 0 and second["cached"] is True
    assert len(web.calls) == first["searchesMade"]  # Tavily not called again
    assert web.requests.count(url) == page_requests  # page not downloaded again
    assert second["chunks"][0]["text"] == first["chunks"][0]["text"]


def test_robots_disallow_is_respected(web, client, auth):
    url = "https://blocked.example.com/ga250.html"
    web.add(
        "https://blocked.example.com/robots.txt",
        b"User-agent: *\nDisallow: /\n",
        ctype="text/plain",
    )
    web.add(url, page("Atlas Copco GA250", LONG))
    web.results["*"] = [_hit(url)]

    data = _search(client, auth)
    assert data["chunks"] == [] and data["insufficientEvidence"] is True
    assert {"url": url, "reason": "robots_disallowed"} in data["rejected"]
    assert url not in web.requests  # the page itself was never requested


def test_robots_rule_for_our_agent_and_unreadable_robots(web, client, auth):
    ours = "https://agent.example.com/ga250.html"
    broken = "https://broken.example.com/ga250.html"
    rules = b"User-agent: YantraMitraBot\nDisallow: /\n\nUser-agent: *\nAllow: /\n"
    web.add("https://agent.example.com/robots.txt", rules, ctype="text/plain")
    web.add("https://broken.example.com/robots.txt", b"oops", status=503, ctype="text/plain")
    for url in (ours, broken):
        web.add(url, page("Atlas Copco GA250", LONG))
    web.results["*"] = [_hit(ours), _hit(broken)]

    reasons = {r["url"]: r["reason"] for r in _search(client, auth)["rejected"]}
    assert reasons == {ours: "robots_disallowed", broken: "robots_disallowed"}


@pytest.mark.parametrize("status", [401, 402, 403, 451])
def test_access_restrictions_are_not_bypassed(web, client, auth, status):
    url = "https://paywall.example.com/ga250.pdf"
    web.add(url, b"", status=status)
    web.results["*"] = [_hit(url)]
    assert {"url": url, "reason": "restricted"} in _search(client, auth)["rejected"]


def test_redirect_to_login_and_cross_site_robots(web, client, auth):
    login = "https://docs.example.com/manual/ga250"
    hop = "https://mirror.example.net/ga250"
    web.add(login, status=302, headers={"location": "/account/login?next=/manual/ga250"})
    web.add(hop, status=301, headers={"location": "https://nofetch.example.org/ga250"})
    web.add(
        "https://nofetch.example.org/robots.txt",
        b"User-agent: *\nDisallow: /\n",
        ctype="text/plain",
    )
    web.add("https://nofetch.example.org/ga250", page("Atlas Copco GA250", LONG))
    web.results["*"] = [_hit(login), _hit(hop)]

    reasons = {r["url"]: r["reason"] for r in _search(client, auth)["rejected"]}
    assert reasons[login] == "restricted"
    assert reasons[hop] == "robots_disallowed"
    assert "https://nofetch.example.org/ga250" not in web.requests


def test_size_limit_stops_the_download(web, client, auth, monkeypatch):
    from app.core.config import get_settings

    monkeypatch.setenv("WEB_MAX_HTML_BYTES", "20000")
    get_settings.cache_clear()
    url = "https://big.example.com/ga250.html"
    web.add(url, page("Atlas Copco GA250", LONG * 200))
    web.results["*"] = [_hit(url)]
    assert {"url": url, "reason": "too_large"} in _search(client, auth)["rejected"]


def test_wrong_model_and_duplicate_content_are_rejected(web, client, auth):
    good = "https://a.example.com/ga250"
    copy = "https://b.example.com/ga250-copy"
    other = "https://c.example.com/ga75-manual"
    body = page("Atlas Copco GA250 condensate", LONG)
    web.add(good, body)
    web.add(copy, body)  # byte-identical mirror
    web.add(other, page("Atlas Copco GA75 condensate", LONG + " GA250 is a bigger model."))
    web.results["*"] = [_hit(good, score=0.9), _hit(copy, score=0.8), _hit(other, score=0.7)]

    data = _search(client, auth)
    reasons = {r["url"]: r["reason"] for r in data["rejected"]}
    assert reasons[other] == "different_model"
    assert sorted(reasons.get(u) for u in (good, copy) if u in reasons) == ["duplicate_content"]
    assert len(data["sources"]) == 1


def test_public_pdf_is_extracted_with_pages(web, client, auth, sample_pdfs):
    url = "https://www.vortex-example.com/docs/vl200-manual.pdf"
    web.add(url, sample_pdfs[VORTEX].read_bytes(), ctype="application/pdf")
    web.results["*"] = [_hit(url, title="VL-200 manual")]
    body = {
        "machine": {"category": "cnc_machine", "manufacturer": "Vortex", "model": "VL-200"},
        "errorCode": "ALM 2104",
        "problem": "spindle overtemperature",
    }
    data = client.post("/internal/search/web", json=body, headers=auth).json()
    top = data["chunks"][0]
    assert "ALM 2104" in top["text"] and top["scores"]["exactMatch"] is True
    assert top["source"]["pageStart"] >= 1 and top["source"]["sourceClass"] == "third_party"


def test_pdf_with_generic_content_type_is_recognised(web, client, auth, sample_pdfs):
    url = "https://www.vortex-example.com/media/2db3f164"  # no .pdf, octet-stream
    web.add(url, sample_pdfs[VORTEX].read_bytes(), ctype="application/octet-stream")
    binary = "https://www.vortex-example.com/media/blob"
    web.add(binary, b"\x89PNG not a document", ctype="application/octet-stream")
    web.results["*"] = [_hit(url, title="VL-200"), _hit(binary)]
    body = {"machine": {"category": "cnc_machine", "manufacturer": "Vortex", "model": "VL-200"}}
    data = client.post("/internal/search/web", json=body, headers=auth).json()
    assert [s["url"] for s in data["sources"]] == [url]
    assert {"url": binary, "reason": "unsupported_type"} in data["rejected"]


def test_excluded_domains_and_fetch_priority(web, client, auth, monkeypatch):
    from app.core.config import get_settings

    monkeypatch.setenv("WEB_MAX_FETCHES", "1")
    get_settings.cache_clear()
    generic = "https://www.atlascopco.com/en/compressors/wiki/condensate"  # official, no model
    named = "https://parts.example.com/atlas-copco-ga250-drain"  # third party, names GA250
    video = "https://www.youtube.com/watch?v=abc"
    web.add(generic, page("Condensate explained", LONG + " Atlas Copco"))
    web.add(named, page("Atlas Copco GA250 drain", LONG))
    web.results["*"] = [_hit(video, score=0.99), _hit(generic, score=0.9), _hit(named, score=0.1)]

    data = _search(client, auth)
    reasons = {r["url"]: r["reason"] for r in data["rejected"]}
    assert reasons[video] == "excluded_domain"
    assert reasons[generic] == "fetch_limit"  # the one fetch went to the page naming the model
    assert [s["url"] for s in data["sources"]] == [named]
    assert video not in web.requests


def test_temporary_failures_are_retried_but_rejections_are_remembered(web, client, auth):
    flaky = "https://flaky.example.com/ga250"
    blocked = "https://closed.example.com/ga250"
    web.add(flaky, b"", status=503)
    web.add(blocked, b"", status=403)
    web.results["*"] = [_hit(flaky), _hit(blocked)]
    _search(client, auth)
    web.add(flaky, page("Atlas Copco GA250 condensate", LONG))  # the site recovers
    web.add(blocked, page("Atlas Copco GA250 condensate", LONG))
    data = _search(client, auth)
    assert [s["url"] for s in data["sources"]] == [flaky]  # retried, now accepted
    assert {"url": blocked, "reason": "restricted"} in data["rejected"]  # remembered
    assert web.requests.count(blocked) == 1


def test_tests_cannot_spend_real_credits(env):
    from app.web import search

    with pytest.raises(Exception, match="tavily_not_configured|TAVILY_API_KEY"):
        search._tavily()


def test_daily_budget_limits_searches(web, client, auth, monkeypatch):
    from app.core.config import get_settings

    monkeypatch.setenv("WEB_DAILY_SEARCH_LIMIT", "1")
    get_settings.cache_clear()
    data = _search(client, auth, errorCode="E-012")
    assert data["searchesMade"] == 1 and data["budgetExhausted"] is True
    assert data["searchesToday"] == 1 and data["dailySearchLimit"] == 1
    assert len(web.calls) == 1


def test_search_web_without_key_is_503(web, client, auth, monkeypatch):
    from app.core.config import get_settings

    monkeypatch.setenv("TAVILY_API_KEY", "")
    get_settings.cache_clear()
    monkeypatch.setattr(search, "_call_tavily", REAL_TAVILY_CALL)
    response = client.post("/internal/search/web", json={"machine": GA250}, headers=auth)
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "tavily_not_configured"


# ------------------------------------------------------------------ hybrid with the web


@pytest.fixture
def kb_and_web(web, client, auth, env, sample_pdfs, monkeypatch):
    from app.rag.reranker import reranker
    from tests.test_ingestion import _ingest, _place, _wait
    from tests.test_retrieval import _fake_rerank

    monkeypatch.setattr(reranker, "score", _fake_rerank)
    meta = {"manufacturer": "Atlas Copco", "model": "GA250", "category": "air_compressor"}
    _ingest(client, auth, "lathe", _place(env, sample_pdfs, VORTEX), **meta)
    assert _wait(client, auth, "lathe")["status"] == "indexed"
    url = "https://www.atlascopco.com/ga250/condensate"
    web.add(url, page("Atlas Copco GA250 condensate drain", LONG))
    web.results["*"] = [_hit(url)]
    return url


def test_hybrid_fuses_web_and_knowledge_base(kb_and_web, client, auth):
    body = {
        "query": "condensate is not discharged from the moisture trap float valve",
        "filters": {"userId": "u1"},
        "machine": GA250,
        "includeWeb": True,
        "debug": True,
    }
    data = client.post("/internal/retrieve/hybrid", json=body, headers=auth).json()
    stats = data["stats"]
    assert stats["webStatus"] == "ok" and stats["webDocuments"] == 1 and stats["webCandidates"]
    origins = {c["source"]["origin"] for c in data["chunks"]}
    assert "web" in origins
    web_chunk = next(c for c in data["chunks"] if c["source"]["origin"] == "web")
    assert web_chunk["source"]["url"] == kb_and_web and web_chunk["chunkId"].startswith("web:")
    assert data["debug"]["web"]["accepted"] == [kb_and_web]


def test_hybrid_still_answers_from_kb_when_web_is_unavailable(
    kb_and_web, client, auth, monkeypatch
):
    from app.core.errors import ServiceError
    from app.web import search

    def down(*_args):
        raise ServiceError(502, "web_search_failed", "Web search failed")

    monkeypatch.setattr(search, "_call_tavily", down)
    body = {
        "query": "spindle bearing temperature alarm",
        "filters": {"userId": "u1"},
        "machine": GA250,
        "includeWeb": True,
    }
    response = client.post("/internal/retrieve/hybrid", json=body, headers=auth)
    assert response.status_code == 200
    data = response.json()
    assert data["stats"]["webStatus"] == "unavailable"
    assert data["chunks"] and all(c["source"]["origin"] == "knowledge_base" for c in data["chunks"])
