"""Compare retrieval strategies on a labelled query set (Phase 7, task 7.6.1).

Runs every case against the *running* AI service (ChromaDB is embedded in that
process, so a second process must not open it) with each strategy:

    dense          BGE vectors only
    bm25           keyword only
    hybrid         dense + BM25 fused with RRF (+ exact-match boost)
    hybrid_rerank  hybrid + cross-encoder rerank + relevance threshold
    +machine       hybrid_rerank via /retrieve/hybrid with the machine context
                   (adds the model-compatibility factor)

Metrics: Hit@1 / Hit@3 / Hit@5 (an expected page is among the first k chunks),
MRR (mean reciprocal rank of the first hit, within the returned chunks), mean latency.

Usage (from ai-service/, service running on 127.0.0.1:8000):
    .venv\\Scripts\\python scripts\\evaluate_retrieval.py --user-id <mongo user id>
"""

import argparse
import json
import statistics
import sys
from pathlib import Path

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.core.config import get_settings  # noqa: E402 - needs the path above

STRATEGIES = ["dense", "bm25", "hybrid", "hybrid_rerank", "+machine"]


def first_hit(chunks: list[dict], case: dict) -> int | None:
    """1-based rank of the first chunk from the right document covering an expected page."""
    expected = set(case["expectedPages"])
    for rank, chunk in enumerate(chunks, start=1):
        src = chunk["source"]
        if case["doc"].lower() not in (src.get("title") or "").lower():
            continue
        start = src.get("pageStart") or 0
        end = src.get("pageEnd") or start
        if expected & set(range(start, end + 1)):
            return rank
    return None


def run(client: httpx.Client, case: dict, strategy: str, user_id: str, top_k: int) -> dict:
    filters = {"userId": user_id}
    codes = [case["errorCode"]] if case.get("errorCode") else []
    if strategy == "+machine":
        body = {"query": case["query"], "filters": filters, "machine": case["machine"]}
        if codes:
            body["errorCode"] = codes[0]
        path = "/internal/retrieve/hybrid"
    else:
        body = {"query": case["query"], "filters": filters, "strategy": strategy}
        body["errorCodes"] = codes
        path = "/internal/retrieve/kb"
    body["topK"] = top_k
    response = client.post(path, json=body)
    response.raise_for_status()
    data = response.json()
    return {
        "rank": first_hit(data["chunks"], case),
        "latency": data["stats"]["latencyMs"],
        "returned": len(data["chunks"]),
        "insufficient": data["stats"]["insufficientEvidence"],
        "top": [
            f"{c['source']['title'][:18]} p{c['source'].get('pageStart')}"
            f" ({c['scores'].get('finalScore')})"
            for c in data["chunks"][:3]
        ],
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--user-id", required=True)
    parser.add_argument("--base-url", default="http://127.0.0.1:8000")
    parser.add_argument("--set", default=str(Path(__file__).parents[1] / "eval/kb_eval_set.json"))
    parser.add_argument("--top-k", type=int, default=8)
    parser.add_argument("--out", help="write per-case results as JSON")
    args = parser.parse_args()

    cases = json.loads(Path(args.set).read_text(encoding="utf-8"))["cases"]
    headers = {"X-Internal-API-Key": get_settings().internal_api_key}
    results: dict[str, list[dict]] = {s: [] for s in STRATEGIES}

    with httpx.Client(base_url=args.base_url, headers=headers, timeout=300) as client:
        # Warm-up so model loading is not counted as query latency.
        run(client, cases[0], "hybrid_rerank", args.user_id, args.top_k)
        for case in cases:
            for strategy in STRATEGIES:
                results[strategy].append(run(client, case, strategy, args.user_id, args.top_k))

    print(f"\n{len(cases)} queries, top_k={args.top_k}\n")
    print("| Strategy | Hit@1 | Hit@3 | Hit@5 | MRR | No answer | Mean latency |")
    print("|---|---|---|---|---|---|---|")
    for strategy in STRATEGIES:
        rows = results[strategy]
        ranks = [r["rank"] for r in rows]
        hits = [sum(1 for r in ranks if r and r <= k) / len(ranks) for k in (1, 3, 5)]
        mrr = sum(1 / r for r in ranks if r) / len(ranks)
        empty = sum(1 for r in rows if r["insufficient"])
        latency = statistics.mean(r["latency"] for r in rows)
        print(
            f"| {strategy} | {hits[0]:.0%} | {hits[1]:.0%} | {hits[2]:.0%} | {mrr:.2f} "
            f"| {empty} | {latency:.0f} ms |"
        )

    print("\nPer query (rank of first correct chunk; '-' = not returned):\n")
    print("| Case | " + " | ".join(STRATEGIES) + " |")
    print("|---|" + "---|" * len(STRATEGIES))
    for i, case in enumerate(cases):
        cells = [str(results[s][i]["rank"] or "-") for s in STRATEGIES]
        print(f"| {case['id']} | " + " | ".join(cells) + " |")

    if args.out:
        detail = {
            case["id"]: {s: results[s][i] for s in STRATEGIES} for i, case in enumerate(cases)
        }
        Path(args.out).write_text(json.dumps(detail, indent=2), encoding="utf-8")
        print(f"\nDetails written to {args.out}")


if __name__ == "__main__":
    main()
