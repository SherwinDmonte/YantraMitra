"""Answer-quality evaluation (Phase 12, task 12.4.1).

Sends every case of eval/kb_eval_set.json through the real answer pipeline
(POST /internal/generate: query rewrite -> hybrid retrieval + rerank -> Gemini ->
citation validation) and measures, per answer:

- grounded        the answer cites at least one supplied source
- right source    a citation points to the expected manual and an expected page
- invented        citation ids the model made up (removed by validation)
- insufficient    the answer said the documentation does not cover the question

Off-topic questions (asked in a valid machine context) check that the assistant
admits it has no documentation instead of answering from general knowledge.

Uses Gemini (one request per question, paced for the free tier) but no web search.
Usage (from ai-service/, service running on 127.0.0.1:8000):
    .venv\\Scripts\\python scripts\\evaluate_answers.py --user-id <mongo user id>
"""

import argparse
import json
import statistics
import sys
import time
from pathlib import Path

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.core.config import get_settings  # noqa: E402 - needs the path above

OFF_TOPIC = [
    ("What is the capital of France?", "hydraulic_system", "Bosch Rexroth", "CytroPac"),
    ("Give me a recipe for chocolate cake.", "air_compressor", "Atlas Copco", "GA 30"),
    ("Who won the 2010 football world cup?", "electric_motor", "WEG", "W22"),
    ("How do I change the tyres on my car?", "industrial_robot", "ABB", "IRB 14000"),
]


def cites_expected(citations: list[dict], case: dict) -> bool:
    for c in citations:
        if case["doc"].lower() not in (c.get("title") or "").lower():
            continue
        start = c.get("pageStart") or 0
        end = c.get("pageEnd") or start
        if any(start <= p <= end for p in case["expectedPages"]):
            return True
    return False


def ask(client: httpx.Client, user_id: str, question: str, machine: dict) -> tuple[dict, float]:
    body = {
        "sessionId": "answer-eval",
        "userId": user_id,
        "question": question,
        "machine": machine,
        "useWebSearch": False,
    }
    for attempt in range(3):
        started = time.perf_counter()
        res = client.post("/internal/generate", json=body)
        if res.status_code in (429, 503) and attempt < 2:
            # Free-tier model busy or rate limited: wait and ask again.
            print(
                f"  ({res.status_code} {res.json()['error']['code']}; retrying in 45 s)", flush=True
            )
            time.sleep(45)
            continue
        if res.status_code in (429, 503):
            return None, 0.0  # still unavailable: recorded as unanswered
        res.raise_for_status()
        return res.json(), (time.perf_counter() - started) * 1000
    return None, 0.0


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--user-id", required=True)
    parser.add_argument("--pause", type=float, default=5.0, help="seconds between requests")
    parser.add_argument("--out", default="eval/answer_eval_results.json")
    args = parser.parse_args()

    settings = get_settings()
    cases = json.loads(Path("eval/kb_eval_set.json").read_text(encoding="utf-8"))["cases"]
    client = httpx.Client(
        base_url="http://127.0.0.1:8000",
        headers={"X-Internal-API-Key": settings.internal_api_key},
        timeout=150,
        # A fresh connection per request: the server closes idle keep-alive connections
        # after 5 s, which races with the pause between requests.
        limits=httpx.Limits(max_keepalive_connections=0),
    )

    rows = []
    for case in cases:
        data, ms = ask(client, args.user_id, case["query"], case["machine"])
        if data is None:
            rows.append({"id": case["id"], "error": "model unavailable"})
            print(f"{case['id']:<28} UNANSWERED (model unavailable)", flush=True)
            continue
        stats = data.get("retrievalStats") or {}
        rows.append(
            {
                "id": case["id"],
                "grounded": bool(data["citations"]),
                "right_source": cites_expected(data["citations"], case),
                "invented": len(stats.get("validation", {}).get("inventedCitationIds", [])),
                "insufficient": data["insufficientEvidence"],
                "model": data["model"],
                "ms": round(ms),
            }
        )
        print(f"{case['id']:<28} {rows[-1]}", flush=True)
        time.sleep(args.pause)

    off = []
    for question, category, maker, model in OFF_TOPIC:
        machine = {"category": category, "manufacturer": maker, "model": model}
        data, ms = ask(client, args.user_id, question, machine)
        if data is None:
            off.append({"question": question, "error": "model unavailable"})
            continue
        off.append(
            {
                "question": question,
                "declined": data["insufficientEvidence"] or not data["citations"],
                "insufficient": data["insufficientEvidence"],
                "citations": len(data["citations"]),
                "answer": data["answer"][:200],
            }
        )
        print(f"OFF-TOPIC {question!r}: {off[-1]['declined']}", flush=True)
        time.sleep(args.pause)

    errors = [r for r in rows if "error" in r]
    rows = [r for r in rows if "error" not in r]
    off_errors = [o for o in off if "error" in o]
    off = [o for o in off if "error" not in o]
    n = len(rows)
    summary = {
        "questions": n,
        "unanswered": len(errors) + len(off_errors),
        "grounded": sum(r["grounded"] for r in rows) / n,
        "right_source": sum(r["right_source"] for r in rows) / n,
        "answers_with_invented_citations": sum(r["invented"] > 0 for r in rows),
        "invented_citations_removed": sum(r["invented"] for r in rows),
        "said_insufficient": sum(r["insufficient"] for r in rows),
        "median_latency_ms": statistics.median(r["ms"] for r in rows),
        "models": sorted({r["model"] for r in rows}),
        "off_topic_declined": f"{sum(o['declined'] for o in off)}/{len(off)}",
    }
    Path(args.out).write_text(
        json.dumps({"summary": summary, "cases": rows, "off_topic": off}, indent=2),
        encoding="utf-8",
    )
    print("\n| Metric | Result |\n|---|---|")
    print(f"| Answers citing at least one source | {summary['grounded']:.0%} |")
    print(f"| Answers citing the expected manual page | {summary['right_source']:.0%} |")
    print(
        f"| Invented citations removed by validation | {summary['invented_citations_removed']} "
        f"(in {summary['answers_with_invented_citations']} answers) |"
    )
    print(f"| Answers that said the documents do not cover it | {summary['said_insufficient']} |")
    print(f"| Off-topic questions declined | {summary['off_topic_declined']} |")
    print(f"| Median latency | {summary['median_latency_ms'] / 1000:.1f} s |")
    print(f"| Models used | {', '.join(summary['models'])} |")
    print(f"| Unanswered (model unavailable) | {summary['unanswered']} |")


if __name__ == "__main__":
    main()
