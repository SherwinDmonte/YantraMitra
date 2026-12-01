# YantraMitra

**Your Intelligent Industrial Companion** · *Har Machine Ka Intelligent Saathi*

YantraMitra is an AI-powered industrial troubleshooting and maintenance assistant. It combines a MERN-stack application with a Python FastAPI service that runs a **Hybrid RAG** pipeline: ChromaDB semantic search plus BM25 keyword search, fused with Reciprocal Rank Fusion, reranked with a BGE cross-encoder, and grounded in Google Gemini. Tavily adds live web discovery of manuals and error-code references.

> 🚧 **Work in progress.** This README is a placeholder; the full documentation (architecture, screenshots, detailed setup) is written in Phase 13. Development progress is tracked in [tasks.md](tasks.md).

## Repository Structure

| Folder | Description |
| ------ | ----------- |
| `client/` | React + Vite frontend |
| `server/` | Node.js + Express REST API (auth, MongoDB) |
| `ai-service/` | Python + FastAPI service (ingestion, hybrid retrieval, Gemini) |
| `storage/` | Local data: uploads, ChromaDB store, BM25 cache, web cache (git-ignored) |
| `docs/` | Architecture diagrams, API docs, Postman collection |
| `scripts/` | Developer convenience scripts |

## Prerequisites

- Node.js ≥ 20 and npm
- Python 3.11 (64-bit)
- Git

No Docker is required: ChromaDB runs embedded inside the Python service.

## Quick Start (local development)

```powershell
# 1. Install JavaScript dependencies
npm run install:all

# 2. Create the Python virtual environment
cd ai-service
py -3.11 -m venv .venv
# CPU-only PyTorch first (much smaller than the CUDA build)
.\.venv\Scripts\python -m pip install torch==2.15.0 --index-url https://download.pytorch.org/whl/cpu
.\.venv\Scripts\python -m pip install -r requirements-dev.txt
cd ..

# 3. Create .env files from the examples and fill in values
copy server\.env.example server\.env
copy ai-service\.env.example ai-service\.env
copy client\.env.example client\.env

# 4. Start all services (opens three terminal windows)
npm run dev
```

The first start of the AI service downloads the BGE embedding model (~130 MB) and the
`bge-reranker-base` cross-encoder (~1.1 GB) from Hugging Face; both then run locally on the CPU.
To compare retrieval strategies on your own uploaded manuals, run
`.venv\Scripts\python scripts\evaluate_retrieval.py --user-id <your user id>` from `ai-service/`
(the set of questions is in `ai-service/eval/kb_eval_set.json`).

Live web search uses a free [Tavily](https://app.tavily.com) key (`TAVILY_API_KEY` in
`ai-service/.env`; free plan: 1,000 credits/month, no credit card). Each lookup uses at most
3 basic searches (1 credit each), results are cached for 7 days, and a daily cap
(`WEB_DAILY_SEARCH_LIMIT`, default 30) protects the quota. Pages are fetched only where
`robots.txt` allows it, and access restrictions are never bypassed.
Sample manuals for trying the knowledge base are in [docs/sample-manuals](docs/sample-manuals) (fictional machines).

Troubleshooting reports use Gemini (`GEMINI_API_KEY`, free tier). An analysis runs in the background and
takes about 20–90 seconds; the results page shows live progress. Every report cites its numbered
sources, and citations are validated against the evidence actually supplied to the model.
The confidence shown on a report is an evidence-quality estimate (source relevance, trust, model
match, error-code support and citation coverage), not a calibrated probability that the diagnosis
is correct; the formula and thresholds are configurable in `ai-service/.env`. Gemini calls time
out after 60 s, a whole analysis is stopped after 270 s, and models whose free daily quota is
used up are skipped until the reset. Web search gets up to 150 s but always leaves 90 s for
the model and validation; documents it has verified by then are used even if other downloads
are still running. `DAILY_REPORT_LIMIT` in `server/.env` (default 20, 0 = off)
caps the analyses started per day.
End-to-end check (AI service running): `npm run verify:troubleshooting` from `server/`.

Once a report is ready, **Ask a follow-up** opens the AI Assistant for that session. Each question is
answered from your documents for that machine (optionally also official documentation online),
with its own numbered, previewable sources. The machine, the original problem and the report
summary are sent with every question, plus the last few turns, so vague follow-ups such as
"how do I check it?" stay in context. `DAILY_CHAT_LIMIT` in `server/.env` (default 60, 0 = off)
caps answers per day. **History** lists every session with filters for machine, category, error
code, status and date. End-to-end check: `npm run verify:chat` from `server/`.

Every report can be downloaded as a PDF (all 11 sections, numbered sources with links, and a
disclaimer) from the results page or **Report details**, which also shows how the report was
produced. Reports and chat answers can be rated (helpful, or what was wrong); the dashboard
summarises the ratings. **Profile** edits your details and password; **Settings** sets the
defaults for new analyses (web search, preferred machine categories) and can delete all your
documents or your troubleshooting history. Check: `npm run verify:reports` from `server/`.
PDFs use a bundled font built from the free Noto fonts (OFL), so Hindi text, units and technical
symbols (≤ ≥ ± ° Ω µ → ✓ ⌀ ₹) print correctly; see `server/assets/fonts/README.md`.

| Service | URL |
| ------- | --- |
| Frontend | http://localhost:5173 |
| Express API | http://localhost:5000/api/health |
| AI service | http://127.0.0.1:8000/health (OpenAPI docs at `/docs`) |

## License

To be added in Phase 13.

## Development Workflow

See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) for branching and commit conventions.
