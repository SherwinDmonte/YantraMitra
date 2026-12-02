<div align="center">

<img src="docs/assets/logo.webp" alt="YantraMitra logo" width="260" />

# YantraMitra

### Your Intelligent Industrial Companion
*Har Machine Ka Intelligent Saathi*

**Describe a machine fault. Get a cited diagnosis from your own manuals.**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
![Node.js 20+](https://img.shields.io/badge/Node.js-20%2B-339933?logo=nodedotjs&logoColor=white)
![Python 3.11](https://img.shields.io/badge/Python-3.11-3776AB?logo=python&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Express 5](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Atlas-47A248?logo=mongodb&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![ChromaDB](https://img.shields.io/badge/ChromaDB-embedded-FF6446)
![Gemini](https://img.shields.io/badge/Google-Gemini-8E75B2?logo=googlegemini&logoColor=white)
![Tests](https://img.shields.io/badge/tests-pytest%20%7C%20node%3Atest%20%7C%20Vitest-brightgreen)

[**Features**](#key-features) ·
[**Screenshots**](#screenshots) ·
[**Architecture**](#architecture) ·
[**Quick start**](#getting-started) ·
[**Evaluation**](#evaluation) ·
[**API**](docs/API.md) ·
[**Design docs**](docs/ARCHITECTURE.md)

</div>

---

YantraMitra is an AI troubleshooting assistant for industrial machines. Describe a fault and
an error code, and it searches your own equipment manuals (and, if you allow it, official
documentation online) to write a structured, cited diagnosis: likely causes, diagnostic
steps, corrective actions and safety precautions, each linked to the page it came from.

It combines a MERN application with a Python FastAPI service running a **hybrid RAG**
pipeline: ChromaDB semantic search plus BM25 keyword search, fused with Reciprocal Rank
Fusion, reranked by a BGE cross-encoder, and grounded in Google Gemini with citation
validation. It runs on your own computer, using open-source models and free tiers.

<table>
  <tr>
    <td align="center" width="25%"><b>100%</b><br/><sub>of evaluated answers cite a source</sub></td>
    <td align="center" width="25%"><b>100%</b><br/><sub>right manual page in the top 3 results</sub></td>
    <td align="center" width="25%"><b>0</b><br/><sub>invented citations</sub></td>
    <td align="center" width="25%"><b>5.1 s</b><br/><sub>median answer time</sub></td>
  </tr>
</table>

<sub>Measured on 22 questions over five public manufacturer manuals; see <a href="#evaluation">Evaluation</a>.</sub>

<details>
<summary><b>Table of contents</b></summary>

- [The problem](#the-problem)
- [Key features](#key-features)
- [Screenshots](#screenshots)
- [Architecture](#architecture)
- [Technology stack](#technology-stack)
- [Getting started](#getting-started)
- [Configuration](#configuration)
- [Running and troubleshooting](#running-and-troubleshooting)
- [API](#api)
- [Testing](#testing)
- [Evaluation](#evaluation)
- [Accessibility](#accessibility)
- [Limitations and future work](#limitations-and-future-work)
- [Responsible use](#responsible-use)
- [License](#license)

</details>

## The problem

When a machine stops with an alarm, a maintenance technician has to find the right
manual, the right page and the right procedure, often across hundreds of PDF pages and
several manufacturers, while production waits. General-purpose chatbots answer quickly
but can confidently invent part numbers, parameters and procedures, which is unacceptable
when the advice is about high-voltage, hydraulic or rotating equipment.

YantraMitra answers only from evidence it can show. Every claim cites a numbered source
with its page, unsupported claims are marked "requires verification", and when the
documents do not cover a question it says so instead of guessing.

## Key features

<table>
  <tr>
    <td width="50%" valign="top">
      <h4>📚 Knowledge base</h4>
      Upload PDF manuals and service guides. They are split along the manual's own headings,
      tagged with the error codes they mention, and indexed for meaning and exact keywords.
    </td>
    <td width="50%" valign="top">
      <h4>🔎 Hybrid retrieval</h4>
      Dense (BGE + ChromaDB) and keyword (BM25) search, fused with Reciprocal Rank Fusion,
      boosted for exact error codes, filtered to the machine and reranked by a cross-encoder.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h4>🌐 Live web evidence <sub>(optional)</sub></h4>
      Finds official manuals and bulletins for the exact model. Pages are fetched only where
      <code>robots.txt</code> allows it, checked to be about the right model, and weighted by
      source trust.
    </td>
    <td valign="top">
      <h4>🧾 Cited troubleshooting reports</h4>
      An 11-section report (causes, diagnostic steps, corrective actions, safety and more)
      with <code>[S1]</code> citations you can open, and live progress while it is written.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h4>🛡️ Hallucination controls</h4>
      Citations are validated against the evidence actually supplied: invented source ids
      are removed, unsupported claims are downgraded, and quotes must match word for word.
    </td>
    <td valign="top">
      <h4>📊 Evidence-based confidence</h4>
      Computed from relevance, source trust, model match, error-code support and citation
      coverage, not from the model's own opinion.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h4>💬 Follow-up chat</h4>
      Ask "how do I check it?" after a report: the assistant keeps the session's context,
      retrieves fresh evidence for every question and cites it.
    </td>
    <td valign="top">
      <h4>🗂️ History, reports and PDF export</h4>
      Search past sessions by machine, category, error code, status and date, and download
      any report as a PDF (Hindi text and technical symbols included).
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h4>🌗 Light and dark themes</h4>
      Follows your device's setting or your choice, with every page, chart and dialog
      designed and contrast-checked for both.
    </td>
    <td valign="top">
      <h4>🏭 Machine registry and dashboard</h4>
      Record machines with category, model, serial number and operating conditions; the
      dashboard shows activity, service status and feedback at a glance.
    </td>
  </tr>
</table>

<p align="right"><a href="#yantramitra">Back to top ↑</a></p>

## Screenshots

<p align="center">
  <img src="docs/screenshots/landing.png" alt="Landing page: headline and a live, cited diagnosis card" width="100%" />
  <br/><sub><b>Landing page</b> · dark theme</sub>
</p>

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/dashboard.png" alt="Dashboard with greeting, quick actions and activity cards" />
      <p align="center"><sub><b>Dashboard</b> · greeting, quick actions and activity at a glance</sub></p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/documents.png" alt="Document management with five indexed manuals" />
      <p align="center"><sub><b>Document management</b> · uploaded manuals, indexed into searchable chunks</sub></p>
    </td>
  </tr>
  <tr>
    <td valign="top">
      <img src="docs/screenshots/new-troubleshooting.png" alt="New troubleshooting form with machine categories" />
      <p align="center"><sub><b>New troubleshooting</b> · machine, error code and problem description</sub></p>
    </td>
    <td valign="top">
      <img src="docs/screenshots/history.png" alt="Troubleshooting history with search and filters, light theme" />
      <p align="center"><sub><b>History</b> · search and filter every session (light theme)</sub></p>
    </td>
  </tr>
  <tr>
    <td valign="top">
      <img src="docs/screenshots/assistant.png" alt="AI Assistant page, light theme" />
      <p align="center"><sub><b>AI Assistant</b> · follow-up questions per session (light theme)</sub></p>
    </td>
    <td valign="top">
      <img src="docs/screenshots/machines.png" alt="Machines page, light theme" />
      <p align="center"><sub><b>Machines</b> · the equipment you maintain (light theme)</sub></p>
    </td>
  </tr>
</table>

<p align="right"><a href="#yantramitra">Back to top ↑</a></p>

## Architecture

```mermaid
flowchart LR
    B["React client<br/>:5173"] -- "REST + JWT" --> E["Express API<br/>:5000"]
    E --> M[("MongoDB Atlas")]
    E -- "internal key" --> A["FastAPI AI service<br/>127.0.0.1:8000"]
    A --> C[("ChromaDB<br/>embedded")]
    A --> K[("BM25 index")]
    A --> G["Gemini"]
    A --> T["Tavily + official<br/>web pages"]
```

The browser talks only to Express, which handles accounts, ownership, validation, limits
and storage. The AI service is reachable only from the same machine and only with a
shared key.

```mermaid
flowchart LR
    Q["Problem + error code"] --> D["Dense search<br/>BGE + ChromaDB"]
    Q --> S["Keyword search<br/>BM25"]
    Q -. optional .-> W["Web discovery<br/>Tavily, fetch, verify"]
    D --> F["RRF fusion<br/>+ error-code boost"]
    S --> F
    W --> F
    F --> R["Cross-encoder<br/>rerank"]
    R --> G["Gemini<br/>grounded prompt"]
    G --> V["Citation validation<br/>+ confidence"]
    V --> O["Cited report"]
```

The full design, with the data model, ingestion, security and the reasons behind each
choice, is in **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**.

<p align="right"><a href="#yantramitra">Back to top ↑</a></p>

## Technology stack

| Layer | Technology | Why |
| ----- | ---------- | --- |
| Frontend | React 19, Vite, React Router 7, Tailwind CSS 4, Framer Motion, Recharts, Axios, lucide-react | Fast development builds; one set of design tokens drives the light and dark themes; animations load only with the pages that use them |
| Backend | Node.js 20+, Express 5, Mongoose 9, Zod, JWT, bcrypt, Multer, Helmet, express-rate-limit, pdfkit | The MERN core; Zod validates every request; pdfkit builds PDFs without a headless browser |
| Database | MongoDB Atlas (free M0) | Flexible documents for reports and chat, free hosted tier |
| AI service | Python 3.11, FastAPI, Pydantic, Uvicorn | Python's ML ecosystem behind typed, documented internal contracts |
| Vector store | ChromaDB (embedded `PersistentClient`) | No server or Docker needed; metadata filters for user and machine scoping |
| Keyword search | `rank_bm25` (BM25Okapi) | Exact error codes and part numbers that embeddings blur |
| Embeddings | `BAAI/bge-small-en-v1.5` (sentence-transformers) | Strong retrieval quality for its size; runs locally on a CPU, no paid API |
| Reranker | `BAAI/bge-reranker-base` cross-encoder | The biggest single accuracy gain in the evaluation |
| LLM | Google Gemini (`gemini-2.5-flash`, fallbacks configurable) via LangChain | Free tier, structured JSON output |
| Web search | Tavily (free tier), Trafilatura, BeautifulSoup | Finds official documentation; extracts the main text of web pages |
| PDF parsing | PyMuPDF | Fast, and keeps the font information used to detect headings |
| Testing | pytest, Node test runner + Supertest + mongodb-memory-server, Vitest + React Testing Library, axe-core | Tests at every layer without API keys or a real database |

Every tool is free and open source, apart from the hosted free tiers of MongoDB Atlas,
Gemini and Tavily.

## Getting started

### Prerequisites

- Windows 10/11 (the dev launcher is a PowerShell script; the code itself is
  cross-platform)
- Node.js 20 or later, with npm
- Python 3.11 (64-bit)
- Git
- About 4 GB of free disk space (PyTorch CPU build and the two local models)
- Free accounts: [MongoDB Atlas](https://www.mongodb.com/atlas) (M0 cluster),
  [Google AI Studio](https://aistudio.google.com) (Gemini API key), and optionally
  [Tavily](https://app.tavily.com) (web search, 1,000 free credits per month)

No Docker is needed: ChromaDB runs inside the Python service.

> **Windows path length.** Some Python packages install files with very long paths.
> Clone into a short folder such as `C:\Projects\YantraMitra` (under about 100
> characters), or [enable long paths](https://pip.pypa.io/warnings/enable-long-paths);
> otherwise `pip install` fails with "No such file or directory".

### Installation

```powershell
git clone https://github.com/SherwinDmonte/YantraMitra.git
cd YantraMitra

# 1. JavaScript dependencies (client and server)
npm run install:all

# 2. Python environment for the AI service
cd ai-service
py -3.11 -m venv .venv
# CPU-only PyTorch first (much smaller than the default CUDA build)
.\.venv\Scripts\python -m pip install torch==2.15.0 --index-url https://download.pytorch.org/whl/cpu
.\.venv\Scripts\python -m pip install -r requirements-dev.txt
cd ..

# 3. Environment files (then fill in the values, see Configuration)
copy server\.env.example server\.env
copy ai-service\.env.example ai-service\.env
copy client\.env.example client\.env
```

### Start

```powershell
npm run dev
```

This opens three terminal windows: the AI service, Express and the React client. To
start them by hand instead, start them in this order, each in its own terminal:

```powershell
# 1. AI service (one worker: embedded ChromaDB is single-process)
cd ai-service; .\.venv\Scripts\python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
# 2. Express API
cd server; npm run dev
# 3. React client
cd client; npm run dev
```

| Service | URL |
| ------- | --- |
| App | http://localhost:5173 |
| Express API health | http://localhost:5000/api/health |
| AI service health | http://127.0.0.1:8000/health (OpenAPI docs at `/docs`) |

The first start of the AI service downloads the BGE embedding model (~130 MB) and the
reranker (~1.1 GB) from Hugging Face; after that both run offline on the CPU.

### First steps

1. Register an account and add a machine.
2. Upload a manual on **Knowledge Base**. To try it without your own manuals, use the
   fictional sample manuals in [docs/sample-manuals](docs/sample-manuals).
3. Wait until the document shows **Indexed**, then start a **New Troubleshooting**
   session with a problem description and an error code from the manual.

## Configuration

<details>
<summary><b>Environment files, secrets and useful settings</b></summary>

All settings live in `.env` files created from the committed `.env.example` files, which
document every variable. Real `.env` files are git-ignored and must never be committed.

| File | Required values |
| ---- | --------------- |
| `server/.env` | `MONGODB_URI` (Atlas connection string), `JWT_SECRET` (32+ random characters), `INTERNAL_API_KEY` |
| `ai-service/.env` | `INTERNAL_API_KEY` (identical to the server's), `GEMINI_API_KEY`; optional `TAVILY_API_KEY` |
| `client/.env` | `VITE_API_BASE_URL` (default `http://localhost:5000/api`) |

Generate the secrets with:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Useful limits and settings:

| Variable | Default | Purpose |
| -------- | ------- | ------- |
| `DAILY_REPORT_LIMIT` (server) | 20 | Analyses per day across all users, to stay within the Gemini free quota (0 = off) |
| `DAILY_CHAT_LIMIT` (server) | 60 | Follow-up answers per day (0 = off) |
| `MAX_UPLOAD_MB` (server) | 25 | Largest PDF upload |
| `GEMINI_MODEL` / `GEMINI_FALLBACK_MODELS` (AI) | `gemini-2.5-flash` / `gemini-3.5-flash-lite` | Primary model, and the models tried when it is busy or out of quota |
| `WEB_DAILY_SEARCH_LIMIT` (AI) | 30 | Tavily searches per day (each lookup uses at most 3) |
| `REPORT_WEB_BUDGET_SECONDS` (AI) | 150 | Time web search may take within the 270 s report deadline; 90 s is always kept for the model |
| `RRF_K`, `RERANK_TOP_N`, `FINAL_TOP_K`, `MIN_TOP_SCORE` (AI) | 60, 10, 8, 0.15 | Retrieval tuning |
| `CONFIDENCE_W_*`, `LEVEL_*_THRESHOLD` (AI) | see the file | Confidence weights and levels |

The confidence shown on a report is an evidence-quality estimate (relevance, trust,
model match, error-code support, citation coverage), not a calibrated probability that
the diagnosis is correct.

</details>

<p align="right"><a href="#yantramitra">Back to top ↑</a></p>

## Running and troubleshooting

<details>
<summary><b>Common problems and fixes</b></summary>

| Symptom | Fix |
| ------- | --- |
| Express exits with "Could not connect to MongoDB" | Check `MONGODB_URI`, and add your current IP address under **Network Access** in Atlas |
| The app says the AI service is not reachable | Start the AI service first, and check that `AI_SERVICE_URL` matches its port |
| AI calls fail with a configuration error | `INTERNAL_API_KEY` must be identical in `server/.env` and `ai-service/.env` |
| The first AI start is slow | The models are downloading (once); later starts take about a minute to load them |
| A document fails with "no extractable text" | The PDF is scanned images without a text layer; OCR is not supported yet |
| "The AI model is busy" or "daily limit reached" | Gemini's free quota or the daily limit is used up; wait, or raise the limit if your quota allows |
| Search results look out of date, or the vector store is damaged | Stop the AI service, delete the contents of `storage/chroma`, start it again, and press **Re-index** on each document (the files are kept in `storage/uploads`) |
| Keyword results look wrong | Delete the files in `storage/bm25`; the keyword index is rebuilt from ChromaDB on the next search |
| Web results never change | Pages are cached for 7 days in `storage/web_cache`; delete its contents to fetch them again |

Run the AI service with a single worker: several workers would open the embedded
ChromaDB store at the same time.

</details>

<p align="right"><a href="#yantramitra">Back to top ↑</a></p>

## API

The browser uses the Express REST API under `/api`: auth, machines, dashboard,
documents, troubleshooting, chat, reports and feedback. The AI service exposes internal
endpoints for ingestion, retrieval, web search and generation.

- Endpoint reference: **[docs/API.md](docs/API.md)**
- Postman collection: [docs/postman/YantraMitra.postman_collection.json](docs/postman/YantraMitra.postman_collection.json)
- AI service OpenAPI (while it runs): http://127.0.0.1:8000/docs

## Testing

| Part | Command | What it covers |
| ---- | ------- | -------------- |
| Express API | `npm test` in `server/` | 52 integration tests (Node's built-in test runner + Supertest) against an in-memory MongoDB and a fake AI service: auth, machines, documents, troubleshooting, chat, reports, and security (401 on every protected route, forged/expired tokens, injection, upload validation, security headers) |
| Frontend | `npm test` in `client/` | 25 component and hook tests (Vitest + React Testing Library) |
| AI service | `.venv\Scripts\python -m pytest` in `ai-service/` | 208 tests: text processing and ingestion, hybrid retrieval, report and chat generation with citation validation, web search filtering, API contracts |
| End to end | `npm run verify:<suite>` in `server/` | Real Express ↔ FastAPI ↔ Gemini runs (`auth`, `machines`, `ai`, `documents`, `troubleshooting`, `report-limit`, `chat`, `reports`); uses a few free-tier Gemini requests |
| Secrets | `npm run check:secrets` (repository root) | Scans every commit for API keys, tokens and connection strings; values are masked in the output |
| Lint and format | `npm run lint` (root); `ruff check .` and `ruff format --check .` in `ai-service/` | ESLint, Prettier and Ruff |

The unit and integration tests need no API keys and never touch your own database.

<p align="right"><a href="#yantramitra">Back to top ↑</a></p>

## Evaluation

Measured with the 22 questions in `ai-service/eval/kb_eval_set.json` on five publicly
available manufacturer manuals (Atlas Copco GA250 compressor, Bosch Rexroth CytroPac
hydraulic unit, ABB IRB 14000 robot, Siemens SINUMERIK 828D CNC, WEG W22 motor), downloaded
from the manufacturers and uploaded locally. The manuals are not included in this
repository; each question records the expected manual and page.

**Retrieval** (`ai-service/scripts/evaluate_retrieval.py`):

| Strategy | Hit@1 | Hit@3 | MRR |
| -------- | ----- | ----- | --- |
| Dense (BGE) only | 77% | 95% | 0.86 |
| BM25 only | 82% | 91% | 0.87 |
| Hybrid (RRF) | 77% | 95% | 0.86 |
| **Hybrid + reranker (used)** | **86%** | **100%** | **0.92** |

**Answers** (`ai-service/scripts/evaluate_answers.py`, real pipeline, model
`gemini-3.5-flash-lite`, no web search; full results in
`ai-service/eval/answer_eval_results.json`):

| Metric | Result |
| ------ | ------ |
| Answers citing at least one source | 100% |
| Answers citing the expected manual page | 100% |
| Invented citations (removed by validation) | 0 |
| Answers that said the documents do not fully cover the question | 2 of 22 |
| Off-topic questions declined instead of answered from general knowledge | 4 of 4 |
| Median answer time | 5.1 s |

This is a small set (22 questions, 5 manuals); it shows the pipeline behaves as designed,
not how it performs on every manual.

<p align="right"><a href="#yantramitra">Back to top ↑</a></p>

## Accessibility

The interface targets WCAG 2.1 AA: text and controls meet contrast requirements, every
page works with the keyboard alone (skip link, visible focus, focus kept inside dialogs
and returned on close), and form fields, icon-only buttons and status messages are
labelled for screen readers. Both themes were checked with axe-core on every page, on
desktop and mobile, and with a keyboard-only walkthrough. Animations respect the system
"reduce motion" setting.

## Limitations and future work

<details>
<summary><b>Current limitations and possible improvements</b></summary>

**Current limitations**

- Scanned PDFs without a text layer cannot be read (no OCR).
- Retrieval models are English-only: manuals and questions in other languages are not
  matched well (Hindi is supported in PDF output only).
- The embedding model and reranker run on the CPU: retrieval takes about 4 s, and a
  report 20–90 s including web search and the model.
- Embedded ChromaDB is single-process, which suits a local, single-team setup rather than
  a large multi-user deployment.
- Free Gemini and Tavily quotas are small and change without notice.
- The evaluation set is small: 22 questions on 5 manuals.

**Possible improvements**

- OCR for scanned manuals (e.g. Tesseract) and table extraction
- Multilingual retrieval (e.g. BGE-M3) for Hindi and other Indian languages
- Image-based diagnosis: photos of a control panel, nameplate or damaged part
- A faster ONNX or quantised reranker
- Wiring diagrams and parts lists as structured data
- A larger evaluation set covering more manufacturers and document types
- `httpOnly` cookie sessions and a client/server ChromaDB for a hosted, multi-user deployment

</details>

<p align="right"><a href="#yantramitra">Back to top ↑</a></p>

## Responsible use

- **Safety first.** YantraMitra is a decision-support tool, not a substitute for a
  qualified technician or the manufacturer's instructions. Always follow lockout/tagout
  and your site's safety procedures, and verify every step against the official
  documentation before acting. Reports and PDFs carry this disclaimer.
- **Respect for sources.** The web fetcher obeys `robots.txt` for every URL and redirect,
  identifies itself, waits between requests to the same site, and never bypasses logins,
  paywalls or other access restrictions. Web pages are cited with their URL and are not
  added to the knowledge base.
- **No copyrighted manuals are included.** The sample manuals in `docs/sample-manuals`
  are fictional documents written for this project. Upload only documents you are allowed
  to use.
- **Where your data goes.** Uploaded files and search indexes stay on your computer, and
  account data is stored in your own MongoDB Atlas cluster. Gemini receives the question,
  the machine details and the passages needed to answer it; Tavily receives only search
  queries.

## License

[MIT](LICENSE) © 2026 Sherwin Dmonte

Design decisions and their reasons are recorded in [docs/DECISIONS.md](docs/DECISIONS.md);
branch and commit conventions are in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).
