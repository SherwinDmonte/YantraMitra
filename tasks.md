# YantraMitra — Development Task Tracker

> **Your Intelligent Industrial Companion** · *Har Machine Ka Intelligent Saathi*
>
> This file is the single source of truth for development progress. It is updated continuously as work proceeds.
> At the start of every working session, read **Section 1 (Current Status)** first and resume from the task listed there.

---

## Status Legend

| Symbol | Meaning |
| ------ | ------- |
| ✅ | Completed: implemented **and** verified |
| 🔄 | In Progress |
| ⬜ | Pending |
| ⛔ | Blocked: waiting on manual action or a decision from the project owner |
| 👤 | Needs manual action from the project owner (API keys, accounts, installs, etc.) |
| ⏭ | Deferred to a later phase (see the Decision Log) |
| ❌ | Dropped by an owner decision (kept struck through for the record) |

**Workflow rules**

1. A phase starts only after the project owner explicitly approves it.
2. At the end of each phase, development stops, a completion report is posted in chat, and the next phase waits for approval.
3. A task is marked ✅ only after it has been verified (run, tested, or checked manually).
4. Any change in scope, technology, or design is recorded in **Section 5 (Decision Log)** before it is implemented, and only after approval.
5. No live hosting or cloud deployment. The project runs locally and is published only as a GitHub repository.

---

## 1. Current Status

| Item | Value |
| ---- | ----- |
| **Plan status** | ✅ Approved by owner (2026-11-28) |
| **Current phase** | Phase 13 in progress on `feature/phase-13-docs`: documentation done, awaiting the owner's screenshots, review (M13) and metadata approval |
| **Last completed task** | 13.3.3: fresh-clone test |
| **Next task** | 13.1.7 screenshots (owner), then owner review (M13), 13.3.4 metadata after approval, merge, 13.3.5 tag `v1.0.0` |
| **Last updated** | 2026-12-02 |

### Phase Overview

| # | Phase | Status |
| - | ----- | ------ |
| 1 | Project Foundation, Local Environment & Version Control | ✅ Completed & approved (merged into `main`) |
| 2 | Backend Core: Express, MongoDB, Data Models & Authentication | ✅ Completed & approved (merged into `main`) |
| 3 | Frontend Core: Design System, Layout, Routing & Auth UI | ✅ Completed & approved (merged into `main`) |
| 4 | Machine Management & Dashboard | ✅ Completed & approved (merged into `main`) |
| 5 | AI Service Foundation (FastAPI) & Node ↔ Python Integration | ✅ Completed & approved (merged into `main`) |
| 6 | Knowledge Base: Document Ingestion & Management | ✅ Completed & approved (merged into `main`) |
| 7 | Hybrid Retrieval Engine (Dense + BM25 + RRF + Reranker) | ✅ Completed & approved (merged into `main`) |
| 8 | Live Web RAG (Tavily Discovery & Extraction) | ✅ Completed & approved (merged into `main`) |
| 9 | AI Troubleshooting Engine (Gemini) & Report Generation | ✅ Completed & approved (merged into `main`) |
| 10 | Conversational Troubleshooting (Chat) & History | ✅ Completed & approved (merged into `main`) |
| 11 | Reports, PDF Export, Feedback, Profile & Settings | ✅ Completed & approved (merged into `main`) |
| 12 | UI/UX Polish, Testing & Quality Assurance | ✅ Completed & approved (merged into `main`) |
| 13 | Documentation & GitHub Showcase | 🔄 In progress: awaiting owner screenshots and review |

---

## 2. Project Reference (Summary)

### 2.1 Planned Repository Structure (monorepo)

```
YantraMitra/
├── client/              # React + Vite + Tailwind frontend
├── server/              # Node.js + Express backend (REST API, auth, MongoDB)
├── ai-service/          # Python + FastAPI (RAG, ingestion, retrieval, Gemini)
├── storage/             # Local data (git-ignored except .gitkeep files)
│   ├── uploads/         #   uploaded PDF documents
│   ├── chroma/          #   ChromaDB persistent vector store
│   ├── bm25/            #   cached BM25 index snapshots (rebuildable)
│   └── web_cache/       #   cached web search results and extracted pages
├── docs/                # Architecture diagrams, screenshots, API docs, Postman collection
├── tasks.md             # This file
└── README.md
```

### 2.2 Local Ports (proposed; the prompt's port table was left blank)

| Service | Port |
| ------- | ---- |
| React + Vite | `5173` |
| Node.js + Express | `5000` |
| Python + FastAPI | `8000` |
| ChromaDB | *No port.* Runs embedded inside the FastAPI process (`PersistentClient`) |

### 2.3 Request Flow

```
React (5173) → Express (5000) → FastAPI (8000) ─┬→ ChromaDB (embedded, storage/chroma)
                    │                            ├→ BM25 index (in memory, rank_bm25)
                    │                            ├→ Tavily API
                    └→ MongoDB Atlas             └→ Gemini API
```

- The browser talks **only** to Express. FastAPI is an internal service bound to `127.0.0.1` and protected by a shared internal API key.
- Express owns users, auth, MongoDB records, and file uploads. FastAPI owns ingestion, embeddings, retrieval, web RAG, and LLM generation.
- ChromaDB runs as a Python library inside FastAPI and saves to disk, so it needs no Docker or separate server. The `rank_bm25` keyword index is built from the same chunks stored in ChromaDB, so ChromaDB is the single source of truth for chunk text and metadata.

### 2.4 Retrieval Pipeline

```
Query ─┬→ BGE embedding → ChromaDB similarity search (metadata `where` filters) ─┐
       └→ technical tokeniser → rank_bm25 scoring (same metadata filters) ────────┴→ RRF fusion
          → error-code / model exact-match boost → BGE reranker → top-K evidence → Gemini
```

### 2.5 Key Dependencies

| Service | Main packages |
| ------- | ------------- |
| `client/` | react, react-dom, vite, tailwindcss, lucide-react, axios, react-router-dom |
| `server/` | express, mongoose, jsonwebtoken, bcrypt, multer, dotenv, cors, helmet, morgan, express-rate-limit, express-validator (or zod), axios |
| `ai-service/` | fastapi, uvicorn, pydantic, pydantic-settings, python-dotenv, **chromadb**, **rank_bm25**, sentence-transformers, torch (CPU build), langchain, langchain-text-splitters, langchain-google-genai, tavily-python, trafilatura, beautifulsoup4, pymupdf, httpx |

All versions will be pinned in `package.json` / `requirements.txt` during Phase 1.

### 2.6 Environment Variables (placeholders go in `.env.example`; real values only in git-ignored `.env`)

| File | Variables |
| ---- | --------- |
| `server/.env` | `PORT=5000`, `MONGODB_URI`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `CLIENT_URL=http://localhost:5173`, `AI_SERVICE_URL=http://127.0.0.1:8000`, `INTERNAL_API_KEY`, `UPLOAD_DIR=../storage/uploads`, `MAX_UPLOAD_MB` |
| `ai-service/.env` | `HOST=127.0.0.1`, `PORT=8000`, `INTERNAL_API_KEY`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `TAVILY_API_KEY`, `CHROMA_PERSIST_DIR=../storage/chroma`, `CHROMA_COLLECTION=yantramitra_chunks`, `BM25_CACHE_DIR=../storage/bm25`, `WEB_CACHE_DIR=../storage/web_cache`, `EMBEDDING_MODEL=BAAI/bge-small-en-v1.5`, `RERANKER_MODEL=BAAI/bge-reranker-base`, `HF_HOME` (optional model cache path), `RRF_K=60`, `DENSE_TOP_K`, `BM25_TOP_K`, `RERANK_TOP_N`, `FINAL_TOP_K`, `UPLOAD_DIR=../storage/uploads` |
| `client/.env` | `VITE_API_BASE_URL=http://localhost:5000/api` |

---

## 3. Manual Actions Register 👤

Everything the project owner must do personally. Each item is also flagged inside the phase where it is first needed.

| # | Action | Needed by | Status |
| - | ------ | --------- | ------ |
| M1 | Install / verify Node.js (LTS ≥ 20), npm, Git, Python 3.11 (64-bit, with `pip` and `venv`; tick "Add python.exe to PATH" in the installer), VS Code | Phase 1 | ✅ (Node 22.19, npm 10.9, Git 2.42, Python 3.11.9 64-bit) |
| M2 | Ensure ~4 GB free disk space for the Python dependencies (PyTorch CPU build) and the BGE models. *No Docker or WSL 2 needed.* | Phase 1 | ✅ (178 GB free) |
| M3 | Create a GitHub account (if not present) and an empty repository named `YantraMitra` | Phase 1 | ✅ |
| M4 | Configure Git identity (`git config user.name` / `user.email`) and GitHub authentication (HTTPS token or SSH key) | Phase 1 | ✅ |
| M5 | Create a MongoDB Atlas free (M0) cluster, a database user, a network access rule, and copy the connection string into `server/.env` | Phase 2 | ✅ |
| M6 | Choose a strong `JWT_SECRET` and place it in `server/.env` | Phase 2 | ✅ |
| M7 | Generate a shared `INTERNAL_API_KEY` and place it in both `server/.env` and `ai-service/.env` | Phase 5 | ✅ (identical in both .env files, verified) |
| M8 | Create a Google AI Studio account and a Gemini API key, placed in `ai-service/.env` | Phase 5 / 9 | ✅ (key verified against the Gemini API) |
| M9 | Allow the first-time download of the BGE embedding (~130 MB) and reranker (~1.1 GB) models from Hugging Face | Phase 6 / 7 | ✅ Both models downloaded (reranker in Phase 7, ~7 min first load) |
| M10 | Create a Tavily account and an API key (free tier), placed in `ai-service/.env` | Phase 8 | ✅ Free "Researcher" plan (1,000 credits/month, no card); key verified |
| M11 | Provide 2–5 sample PDF manuals you are legally allowed to use, for testing and demonstration | Phase 6 | ⬜ Optional: fictional sample manuals were generated instead (`docs/sample-manuals`); real manuals you may use are still welcome |
| M12 | Install Postman (optional but recommended) | Phase 2 | ⬜ Optional: import `docs/postman/YantraMitra.postman_collection.json` |
| M13 | Review and approve the screenshots and README before the final push | Phase 13 | ⬜ |

---

## 4. Phase-by-Phase Tasks

---

### Phase 1: Project Foundation, Local Environment & Version Control

**Goal:** A clean monorepo skeleton, version-controlled and pushed to GitHub, with ChromaDB installed and verified as an embedded, persistent vector store.

#### 1.1 Prerequisites
- ✅ **1.1.1** Verify installed versions: Node.js, npm, Python 3.11, pip, Git 👤 (M1, M2)
- ✅ **1.1.2** Document the minimum required versions for the README

#### 1.2 Repository & Git
- ✅ **1.2.1** Initialise the Git repository in the project root
- ✅ **1.2.2** Create the root `.gitignore` (node_modules, venv, `__pycache__`, `.env*` except `.env.example`, `storage/*`, model caches, build output, logs, OS/editor files)
- ✅ **1.2.3** Create `.gitattributes` for consistent line endings (Windows ↔ GitHub)
- ✅ **1.2.4** Define the branching and commit convention (e.g. `main` + `feature/<phase>-<name>` branches, Conventional Commits: `feat:`, `fix:`, `docs:`, `chore:`)
- ✅ **1.2.5** Connect to the GitHub remote `YantraMitra` 👤 (M3, M4): `origin` = https://github.com/SherwinDmonte/YantraMitra.git

#### 1.3 Monorepo Skeleton
- ✅ **1.3.1** Create the `client/`, `server/`, `ai-service/`, `storage/`, and `docs/` directories
- ✅ **1.3.2** Scaffold `client/` with Vite + React (JavaScript)
- ✅ **1.3.3** Scaffold `server/` with `package.json`, Express, and a basic folder structure (`config/`, `models/`, `routes/`, `controllers/`, `middleware/`, `services/`, `utils/`)
- ✅ **1.3.4** Scaffold `ai-service/` with a virtual environment, `requirements.txt`, and a basic folder structure (`app/api/`, `app/core/`, `app/schemas/`, `app/services/`, `app/rag/`)
- ✅ **1.3.5** Add `.env.example` files for `server/`, `ai-service/`, and `client/` (placeholders only)
- ✅ **1.3.6** Add a placeholder `README.md` (full README in Phase 13)

#### 1.4 ChromaDB & Local Storage
- ✅ **1.4.1** Create the `storage/uploads/`, `storage/chroma/`, `storage/bm25/`, and `storage/web_cache/` directories (each with `.gitkeep`; contents git-ignored)
- ✅ **1.4.2** Install `chromadb` and `rank_bm25` in the AI-service virtual environment (pinned versions in `requirements.txt`)
- ✅ **1.4.3** Smoke test: a script creates a `PersistentClient` at `CHROMA_PERSIST_DIR`, adds a test record, restarts, confirms the record persisted, then cleans up
- ✅ **1.4.4** Smoke test: `rank_bm25` scores a tiny sample corpus correctly

#### 1.5 Developer Experience
- ✅ **1.5.1** Configure ESLint + Prettier for `client/` and `server/` (template default `oxlint` replaced with ESLint for consistency)
- ✅ **1.5.2** Configure Python formatting/linting (Ruff or Black, both free): Ruff selected (lint + format)
- ✅ **1.5.3** Add root-level convenience scripts / notes for starting all services: `npm run dev` → `scripts/start-dev.ps1` (syntax-checked; owner to try the launcher once)
- ✅ **1.5.4** Verify that every service starts with "hello world" responses (Vite page, Express `/api/health`, FastAPI `/health`, ChromaDB smoke test)

#### 1.6 Phase Closure
- ✅ **1.6.1** Initial commit(s) and push to GitHub: `main` and `feature/phase-1-foundation` pushed
- ✅ **1.6.2** Update `tasks.md` and post the Phase 1 completion report

---

### Phase 2: Backend Core: Express, MongoDB, Data Models & Authentication

**Goal:** A secure Express API connected to MongoDB Atlas, with all data models defined and JWT authentication working.

#### 2.1 Server Setup
- ✅ **2.1.1** Express app with JSON parsing, CORS (restricted to `localhost:5173`), Helmet, and request logging (Morgan)
- ✅ **2.1.2** Centralised configuration loader with env validation (fails fast on missing variables)
- ✅ **2.1.3** Global error handler, `404` handler, async-error wrapper, and a standard response format
- ✅ **2.1.4** Rate limiting on auth routes (`express-rate-limit`)

#### 2.2 MongoDB Connection
- ✅ **2.2.1** Mongoose connection with retry logic and graceful shutdown 👤 (M5): *retry with exponential back-off, graceful shutdown*
- ✅ **2.2.2** Verify the Atlas connection from the local machine: *connected to Atlas database `yantramitra_db`*

#### 2.3 Mongoose Schemas (validation, indexes, timestamps)
- ✅ **2.3.1** `User`: name, email (unique), passwordHash, role, organisation, preferences
- ✅ **2.3.2** `Machine`: owner ref, category (enum + "other"), manufacturer, model, serialNumber, ageYears, operatingConditions
- ✅ **2.3.3** `Document`: owner ref, optional machine ref, title, originalName, storagePath, mimeType, size, checksum (SHA-256, for de-duplication), docType, manufacturer, model, category, revision, sourceType (upload/web), sourceUrl, status (queued/processing/indexed/failed), chunkCount, error, indexedAt
- ✅ **2.3.4** `TroubleshootingSession`: owner ref, machine ref, machine snapshot, errorCode, problemDescription, symptoms[], status, report ref
- ✅ **2.3.5** `TroubleshootingReport`: session ref, owner ref, structured sections (11 required sections), sources[], confidence, evidenceQuality, model metadata
- ✅ **2.3.6** `ChatMessage`: session ref, role (user/assistant), content, citations[], retrieval metadata
- ✅ **2.3.7** `Feedback`: owner ref, session/report/message ref, type (helpful / not_helpful / incorrect_diagnosis / missing_documentation / incorrect_source), comment
- ✅ **2.3.8** Indexes for common queries (owner + createdAt, errorCode, document status, checksum): *all indexes created and verified on Atlas*

#### 2.4 Authentication
- ✅ **2.4.1** Password hashing with bcrypt
- ✅ **2.4.2** `POST /api/auth/register` with input validation (express-validator or Zod): *Zod validation*
- ✅ **2.4.3** `POST /api/auth/login` that issues a JWT 👤 (M6)
- ✅ **2.4.4** `GET /api/auth/me`
- ✅ **2.4.5** `protect` middleware (JWT verification) and resource-ownership checks
- ✅ **2.4.6** `PUT /api/auth/me` (profile update) and `PUT /api/auth/password` (change password)
- ✅ **2.4.7** Logout strategy documented (client-side token removal; token expiry)

#### 2.5 Verification
- ✅ **2.5.1** Create the Postman collection for the auth endpoints (saved to `docs/postman/`) 👤 (M12): *`docs/postman/YantraMitra.postman_collection.json` + automated `npm run verify:auth`*
- ✅ **2.5.2** Manual test: register → login → me → invalid token → expired token: *`npm run verify:auth`: 22/22 checks passed against Atlas (incl. invalid, expired, forged and revoked tokens)*
- ✅ **2.5.3** Commit, push, update `tasks.md`, post the Phase 2 completion report: *pushed to `feature/phase-2-backend-core`*

---

### Phase 3: Frontend Core: Design System, Layout, Routing & Auth UI

**Goal:** A professional, industrial-themed React shell with working login and registration.

#### 3.1 Setup
- ✅ **3.1.1** Install and configure Tailwind CSS, Lucide React, Axios, and React Router: *Tailwind CSS 4 (Vite plugin), Lucide React, Axios, React Router 7*
- ✅ **3.1.2** Define design tokens: industrial colour palette (steel/graphite neutrals, safety-amber accent, status colours), typography, spacing, radii: *`@theme` tokens in `client/src/index.css`: steel neutrals, safety-amber brand, status colours*
- ✅ **3.1.3** Axios instance with base URL, JWT interceptor, and 401 handling: *`lib/api.js`: base URL, JWT interceptor, 401 → session end, `parseApiError` maps server field errors*

#### 3.2 Reusable UI Components
- ✅ **3.2.1** Button, Input, Select, Textarea, Badge, Card, Modal, Tabs, Table
- ✅ **3.2.2** Loader / Skeleton, EmptyState, ErrorState components
- ✅ **3.2.3** Toast notification system: *react-hot-toast wrapper (`lib/toast.jsx`), top-center*
- ✅ **3.2.4** Status indicators (e.g. document status, confidence level): *DocumentStatusBadge, SessionStatusBadge, ConfidenceMeter, EvidenceTypeBadge*

#### 3.3 Layout & Routing
- ✅ **3.3.1** App layout: collapsible sidebar navigation + top bar (user menu)
- ✅ **3.3.2** Route map for all 13 pages (placeholders for later phases): *all 13 pages routed; unbuilt pages show a placeholder naming their phase*
- ✅ **3.3.3** `AuthContext` (current user, login, logout, token persistence)
- ✅ **3.3.4** `ProtectedRoute` and public-only routes
- ✅ **3.3.5** 404 page

#### 3.4 Pages
- ✅ **3.4.1** Landing page (product intro, features, architecture highlights, CTA)
- ✅ **3.4.2** Login page (validation, error states)
- ✅ **3.4.3** Registration page (validation, password rules)
- ✅ **3.4.4** Logout flow

#### 3.5 Verification
- ✅ **3.5.1** End-to-end manual test: register → login → protected route → logout: *automated in Edge (Playwright): 29/29 checks passed (register, login, wrong password, reload, redirect-back, logout, invalid token)*
- ✅ **3.5.2** Responsive check (mobile / tablet / desktop): *390px / 820px / 1440px checked, no horizontal overflow; screenshots reviewed*
- ✅ **3.5.3** Commit, push, update `tasks.md`, post the Phase 3 completion report: *pushed to `feature/phase-3-frontend-core`*

---

### Phase 4: Machine Management & Dashboard

**Goal:** Users can manage their machines and see an informative dashboard.

#### 4.1 Machines API
- ✅ **4.1.1** `POST /api/machines`
- ✅ **4.1.2** `GET /api/machines` (pagination, filter by category, search by manufacturer/model): *pagination, category filter, regex-escaped search across name/manufacturer/model/serial/location, sort; includes per-machine session counts*
- ✅ **4.1.3** `GET /api/machines/:id`: *includes linked sessions (latest 10 + total) and documents*
- ✅ **4.1.4** `PUT /api/machines/:id`: *partial update; `null` clears optional fields; duplicate serial → 409*
- ✅ **4.1.5** `DELETE /api/machines/:id` (handle linked sessions safely): *sessions keep their machine snapshot and are unlinked; documents unlinked, not deleted*
- ✅ **4.1.6** Ownership enforcement on every endpoint: *other users' machines return 404 (verified)*

#### 4.2 Dashboard API
- ✅ **4.2.1** `GET /api/dashboard/stats` (total sessions, machines analysed, documents uploaded, recent error codes, recent reports, recent activity) via MongoDB aggregation *(an additional endpoint not in the original API list; see Decision D7)*: *totals, recent reports, distinct error codes (normalised), documents, merged activity feed, 30-day series in the user's time zone, sessions by category*

#### 4.3 Frontend
- ✅ **4.3.1** Machines list page (cards/table, filters, empty state): *filters stored in URL (survive reload), skeletons, empty / no-match / error states*
- ✅ **4.3.2** Add/Edit machine form (category selector incl. all 12 categories, validation): *category picker with all 12 categories; "Other" requires an equipment type*
- ✅ **4.3.3** Machine detail view (linked sessions and documents): *new route `/machines/:machineId`; delete confirmation explains kept sessions*
- ✅ **4.3.4** Dashboard: stat cards, recent reports, recent error codes, uploaded documents, recent activity, "Start Troubleshooting" quick action
- ✅ **4.3.5** Simple data visualisation (e.g. sessions over time, sessions by machine category): *Recharts: sessions per day + sessions by category, single brand-600 hue (contrast-validated), tooltips, chart/table toggle*

#### 4.4 Verification
- ✅ **4.4.1** Postman tests for the machine endpoints: *`npm run verify:machines`: 40/40 checks (incl. cross-user isolation); auth suite still 22/22*
- ✅ **4.4.2** Manual UI test of CRUD and dashboard empty/populated states: *Edge/Playwright: 36/36 UI checks incl. 390px mobile; screenshots reviewed*
- ✅ **4.4.3** Commit, push, update `tasks.md`, post the Phase 4 completion report: *pushed to `feature/phase-4-machines-dashboard`*

---

### Phase 5: AI Service Foundation (FastAPI) & Node ↔ Python Integration

**Goal:** A structured, secured FastAPI service that Express can call reliably.

#### 5.1 FastAPI Setup
- ✅ **5.1.1** App factory, routers, CORS disabled for public access (internal service only), bind to `127.0.0.1:8000`: *`create_app()` factory, routers, no CORS, bound to 127.0.0.1:8000 (verified unreachable from LAN IP)*
- ✅ **5.1.2** Settings management with `pydantic-settings` and `.env`: *strong `INTERNAL_API_KEY` (≥32) required; Gemini model + fallback list; body-size limit*
- ✅ **5.1.3** Structured logging and global exception handlers: *single-line logs with request ids; every error as `{success:false, error:{code,message,details}}`*
- ✅ **5.1.4** `GET /health` that reports ChromaDB (collection reachable, chunk count), BM25 index status, Gemini/Tavily key presence, and model-load status: *`/health` reports ChromaDB, BM25, models, Gemini/Tavily configuration (no secrets, no external calls)*
- ✅ **5.1.5** Lifespan startup: initialise a single ChromaDB `PersistentClient` and collection; run Uvicorn with **one worker** (embedded ChromaDB must not be opened by several processes at once): *single ChromaDB client opened in lifespan; one-worker rule documented in `app/main.py`*

#### 5.2 Internal Security
- ✅ **5.2.1** Shared-secret header (`X-Internal-API-Key`) dependency on all internal routes 👤 (M7): *constant-time key comparison; 401 on missing/wrong key for all `/internal/*` routes*
- ✅ **5.2.2** Request size limits and input validation: *413 above `MAX_REQUEST_BYTES` (also for chunked bodies); unknown fields rejected (422)*

#### 5.3 Pydantic Schemas (contracts for all internal endpoints)
- ✅ **5.3.1** Ingestion request/response
- ✅ **5.3.2** Embedding request/response
- ✅ **5.3.3** Knowledge-base retrieval, web search, hybrid retrieval, and rerank request/response
- ✅ **5.3.4** Generation and troubleshooting-report request/response (machine context, symptoms, evidence, citations)
- ✅ **5.3.5** Shared models: `MachineContext`, `EvidenceChunk`, `SourceMetadata`, `Citation`: *plus enums (categories, evidence types, confidence) and the full 11-section report model*

#### 5.4 Internal Endpoint Stubs
- ✅ **5.4.1** `/internal/ingest`, `/internal/embed`, `/internal/retrieve/kb`, `/internal/search/web`, `/internal/retrieve/hybrid`, `/internal/rerank`, `/internal/generate`, `/internal/report`, `/internal/documents/{id}` (delete vectors): *all contracts validated; handlers return 501 with the phase that implements them; plus `/internal/status`*
- ✅ **5.4.2** Auto-generated OpenAPI docs at `/docs` for local testing: *40 schemas in OpenAPI*

#### 5.5 Node Client for the AI Service
- ✅ **5.5.1** `server/services/aiClient.js`: Axios client with base URL, internal key, timeouts, retries, and error mapping: *built on Node's fetch (no new dependency); retries GET/DELETE only; maps errors to 501/502/503/504*
- ✅ **5.5.2** Gemini API key check: minimal connectivity test 👤 (M8): *key accepted; `gemini-2.5-flash` + 2 fallbacks available (checked via metadata, no token cost)*

#### 5.6 Verification
- ✅ **5.6.1** Express → FastAPI round-trip test through a health endpoint: *`GET /api/health` (AI reachability) + `GET /api/system/ai-status` (authenticated round trip); `npm run verify:ai` 13/13*
- ✅ **5.6.2** Verify that requests without the internal key are rejected: *pytest: 50/50 incl. 401 for every internal route*
- ✅ **5.6.3** Commit, push, update `tasks.md`, post the Phase 5 completion report: *pushed to `feature/phase-5-ai-service`*

---

### Phase 6: Knowledge Base: Document Ingestion & Management

**Goal:** Users can upload PDFs that are extracted, chunked, embedded, and stored in ChromaDB (and added to the BM25 index), with full lifecycle management.

#### 6.1 Upload (Express)
- ✅ **6.1.1** `POST /api/documents/upload` with Multer: PDF-only validation (MIME + magic bytes), size limit, sanitised filenames: *Multer: PDF MIME + extension + `%PDF-` signature check, 25 MB limit, random file names; rejected uploads leave no files*
- ✅ **6.1.2** Store files under `storage/uploads/<userId>/` and compute a SHA-256 checksum for duplicate detection: *SHA-256 duplicate detection per user (409 names the existing document)*
- ✅ **6.1.3** Capture metadata: title, document type, manufacturer, model, category, revision, linked machine: *linking a machine fills manufacturer / model / category*
- ✅ **6.1.4** Create the `Document` record with status `queued` and trigger ingestion asynchronously: *processing runs on a single background worker in the AI service*

#### 6.2 Extraction & Chunking (FastAPI)
- ✅ **6.2.1** PyMuPDF text extraction that preserves page numbers: *PyMuPDF, 1-based page numbers kept per line*
- ✅ **6.2.2** Heading/section detection (font size/weight heuristics, PDF outline/TOC when available): *font-size / bold heuristics + PDF outline*
- ✅ **6.2.3** Text cleaning (headers/footers, hyphenation, whitespace): *running headers/footers and page numbers removed; hyphenated line breaks joined*
- ✅ **6.2.4** Structure-aware chunking (section-based, then recursive splitting via LangChain text splitters; overlap), with each chunk tagged with page range and section path: *sections → RecursiveCharacterTextSplitter (1000 chars, 150 overlap); page range + section per chunk*
- ✅ **6.2.5** Error-code / identifier extraction per chunk (regex patterns such as `E-012`, `ALM 401`, `F0003`) stored as chunk metadata for boosting (as a delimited string, because ChromaDB metadata values must be scalars): *normalised codes (`ALM 2104` → `ALM2104`) stored as `|ALM2104|`*
- ✅ **6.2.6** Handle scanned/image-only PDFs: detect and mark as "no extractable text" (OCR listed as future work): *detected and reported as "scanned images; OCR is a future improvement"*

#### 6.3 Embeddings, Vector Storage & BM25 Index
- ✅ **6.3.1** Load `BAAI/bge-small-en-v1.5` once at startup (384-dim, normalised) 👤 (M9): *loaded in a background thread at startup; ~25 s from cache on this PC (first run includes ~130 MB download)*
- ✅ **6.3.2** Create the ChromaDB collection `yantramitra_chunks` with cosine distance (`hnsw:space = cosine`). Embeddings are computed by our BGE model and passed in explicitly; ChromaDB's default embedding function is not used.
- ✅ **6.3.3** Chunk metadata schema: `user_id`, `document_id`, `chunk_index`, `page_start`, `page_end`, `section`, `title`, `manufacturer`, `model`, `category`, `revision`, `doc_type`, `source_type`, `source_url`, `error_codes`
- ✅ **6.3.4** Batch embedding and `upsert` with deterministic chunk IDs (`<document_id>:<chunk_index>`)
- ✅ **6.3.5** BM25 index manager (`rank_bm25.BM25Okapi`): rebuilt from ChromaDB chunk text and metadata at startup; incrementally refreshed (rebuilt for the affected user) after ingest, delete, or re-index; optional snapshot to `BM25_CACHE_DIR` to speed up restarts: *per-user BM25Okapi, rebuilt lazily when stale; snapshot reused after restart only if chunk ids match*
- ✅ **6.3.6** Report ingestion progress/status back to Express (status callback or polling): *AI service POSTs status to `/api/internal/documents/:id/status` (internal key); polling fallback + reconcile for jobs lost in a restart*

#### 6.4 Document Management
- ✅ **6.4.1** `GET /api/documents` (filters: status, type, machine; pagination)
- ✅ **6.4.2** `GET /api/documents/:id` (metadata view) *(additional endpoint; see D7)*: *incl. revision links (replaces / superseded by)*
- ✅ **6.4.3** `DELETE /api/documents/:id`: deletes the file, the MongoDB record, **all ChromaDB chunks for that document** (`collection.delete(where={"document_id": ...})`), and refreshes the BM25 index: *vectors first, then file, then record; refused (503) while the AI service is down so nothing is orphaned*
- ✅ **6.4.4** `POST /api/documents/:id/reindex`: removes old chunks from ChromaDB, re-ingests, and refreshes the BM25 index
- ✅ **6.4.5** Revision tracking (new revision of an existing manual) and source tracking: *`previousRevision` link on upload; detail view shows both directions*

#### 6.5 Frontend
- ✅ **6.5.1** Knowledge Base page (overview: document count, indexed chunks, categories): *stats, pipeline explainer, recent documents, coverage by type and manufacturer*
- ✅ **6.5.2** Document Management page: upload form with metadata, drag-and-drop, progress bar: *drag & drop, client-side checks, upload progress bar*
- ✅ **6.5.3** Document list with status badges (queued / processing / indexed / failed), auto-refresh of status: *auto-refresh every 3 s while anything is queued/processing; processing stage shown*
- ✅ **6.5.4** Document detail drawer (metadata, chunk count, revision, source); delete with confirmation; re-index

#### 6.6 Verification
- ✅ **6.6.1** Ingest sample manuals 👤 (M11); inspect stored chunks and metadata with an inspection script / `GET /internal/debug/collection` (ChromaDB has no built-in dashboard): *synthetic manuals in `docs/sample-manuals`; chunks inspected via `GET /internal/debug/chunks`; `npm run verify:documents` 34/34*
- ✅ **6.6.2** Verify that duplicate uploads are detected
- ✅ **6.6.3** Verify that delete and re-index leave no orphan chunks in ChromaDB or the BM25 index
- ✅ **6.6.4** Verify that data persists across an AI-service restart (ChromaDB on disk; BM25 rebuilt): *ChromaDB data survived a restart; BM25 rebuilt lazily; upload while AI service down → clear "re-index" failure, recovered after restart*
- ✅ **6.6.5** Unit tests for the chunker and error-code extractor (pytest): *pytest 81/81 (chunker, error codes, tokenizer, extraction, ingestion API, path-traversal, BM25 isolation)*
- ✅ **6.6.6** Commit, push, update `tasks.md`, post the Phase 6 completion report: *pushed to `feature/phase-6-knowledge-base`; browser checks 27/27*

---

### Phase 7: Hybrid Retrieval Engine (Dense + BM25 + RRF + Reranker)

**Goal:** Accurate retrieval that handles both semantic questions and exact error codes / model identifiers.

#### 7.1 Query Understanding
- ✅ **7.1.1** Query builder that combines the machine context, error code, description, and symptoms: *`app/rag/query_builder.py`; machine names kept out of the search text (D14)*
- ✅ **7.1.2** Entity extraction: manufacturer, model, category, error code, technical terms (rule-based first; optional Gemini assist): *rule-based only; models/makers matched against the user's own documents*
- ✅ **7.1.3** Error-code normalisation (e.g. `E012`, `E-012`, `E 12` → one canonical form): *`code_key()` also ignores leading zeros; `code_pattern()` finds any spelling in raw text*

#### 7.2 Dense Retrieval
- ✅ **7.2.1** BGE query embedding (with BGE's query instruction prefix)
- ✅ **7.2.2** ChromaDB `collection.query()` similarity search with `where` metadata filters (`$and` / `$eq` / `$in` on user, manufacturer, model, category, revision): *`app/rag/filters.py` builds both the Chroma clause and the BM25 predicate*
- ✅ **7.2.3** Convert ChromaDB cosine distances into similarity scores and ranked lists

#### 7.3 Keyword Retrieval (BM25 via `rank_bm25`)
- ✅ **7.3.1** BM25Okapi scoring over the indexed chunks (Decision D3)
- ✅ **7.3.2** Technical tokeniser shared by indexing and querying: keeps error codes, part numbers, and abbreviations intact (e.g. does not split `E-012` or `M8x1.25`), lower-cases text, and emits normalised error-code variants: *plus light plural folding (D17); tokenizer version in the BM25 snapshot fingerprint*
- ✅ **7.3.3** Apply the same metadata filters as dense retrieval (restrict the candidate corpus before scoring): *`get_batch_scores` on the filtered subset*
- ✅ **7.3.4** Return chunk IDs that match ChromaDB IDs so results can be fused directly

#### 7.4 Fusion & Reranking
- ✅ **7.4.1** Reciprocal Rank Fusion: `score = Σ 1 / (k + rank)`, `k = RRF_K` (default 60), over the ChromaDB dense list and the BM25 list
- ✅ **7.4.2** Exact-match boost for chunks that contain the normalised error code / model identifier: *+1/(k+1) in fusion for a code, half for an identifier; +`CODE_MATCH_BONUS` after reranking*
- ✅ **7.4.3** Load `BAAI/bge-reranker-base` (cross-encoder) and rerank the top-N fused candidates: *sigmoid scores 0–1; falls back to fused order if the model is unavailable*
- ✅ **7.4.4** Relevance threshold: drop weak evidence and signal "insufficient evidence": *three checks (D16), calibrated on the evaluation set*
- ✅ **7.4.5** Model-compatibility filter: penalise or exclude chunks from a different model/revision: *×0.85 other model, ×0.6 other manufacturer; revision via the hard `revision` filter*

#### 7.5 Endpoints & Diagnostics
- ✅ **7.5.1** Implement `/internal/retrieve/kb`, `/internal/retrieve/hybrid`, and `/internal/rerank`: *`/retrieve/kb` takes a `strategy` (D15); `includeWeb` returns 501 until Phase 8*
- ✅ **7.5.2** Debug output (dense rank, BM25 rank, RRF score, rerank score per chunk) for evaluation: *`debug: true` adds the query plan, stage timings and every candidate with its drop reason*
- ✅ **7.5.3** Measure latency on CPU and tune candidate sizes: *dense ~0.1 s, BM25 ~0.02 s, rerank ~0.4 s/passage; `RERANK_TOP_N` 20 → 10 (D18), full pipeline ~4.2 s*

#### 7.6 Verification
- ✅ **7.6.1** Small evaluation set (10–20 queries with expected pages), comparing dense-only vs. BM25-only vs. hybrid vs. hybrid + rerank: *22 queries over the 5 uploaded manuals (`ai-service/eval/kb_eval_set.json`, `scripts/evaluate_retrieval.py`); Hit@1 dense 77% / BM25 82% / hybrid 77% / hybrid+rerank 86%; Hit@3 100% with rerank*
- ✅ **7.6.2** Unit tests for RRF, the tokeniser, and normalisation: *`tests/test_retrieval.py` (39 tests incl. endpoint tests); pytest 120/120*
- ✅ **7.6.3** Commit, push, update `tasks.md`, post the Phase 7 completion report: *committed; push needs GitHub sign-in from the owner's terminal*

---

### Phase 8: Live Web RAG (Tavily Discovery & Extraction)

**Goal:** Discover, verify, and extract trustworthy public documentation from the web, with full provenance.

#### 8.1 Search
- ✅ **8.1.1** Tavily client with API-key config and usage-safe defaults 👤 (M10): *basic depth (1 credit), no raw content/answer/images, excluded social/video domains*
- ✅ **8.1.2** Targeted query generation (e.g. `"<manufacturer> <model> error <code>"`, `"<model> manual filetype:pdf"`, `"<manufacturer> <model> troubleshooting"`): *code query first, plus a normalised-code variant when it differs*
- ✅ **8.1.3** Query budget per request (limits free-tier credit usage): *`maxQueries` (≤3 default) + `WEB_DAILY_SEARCH_LIMIT` (30/day) + 7-day search cache (D21)*

#### 8.2 Source Trust & Compliance
- ✅ **8.2.1** Source classification: official manufacturer domain / known technical source / third-party / forum
- ✅ **8.2.2** Configurable manufacturer → official-domain map plus a trust-scoring function: *`app/web/official_domains.json` (29 makers), override via `WEB_OFFICIAL_DOMAINS_FILE`; trust 1.0 / 0.85 / 0.7 / 0.5 (D22)*
- ✅ **8.2.3** `robots.txt` check before fetching; respect paywalls, logins, and access restrictions (no bypassing): *checked on every redirect hop; 401/402/403/407/451 and login/paywall redirects rejected (D19)*
- ✅ **8.2.4** Polite fetching: identifying User-Agent (generic, no personal data), timeouts, size limits, rate limiting: *`YantraMitraBot/0.1`, 20 s timeout, 3 MB HTML / 25 MB PDF streamed limits, 1 s per-site delay, no cookies*

#### 8.3 Extraction
- ✅ **8.3.1** HTML extraction with Trafilatura (BeautifulSoup fallback): *Markdown output keeps headings for section labels*
- ✅ **8.3.2** Public PDF download and extraction with PyMuPDF (reuses the Phase 6 pipeline): *also recognises PDFs served as generic binaries (`%PDF-` signature)*
- ✅ **8.3.3** Capture provenance: URL, title, publisher/domain, document date, retrieval timestamp, source classification

#### 8.4 Relevance & Compatibility
- ✅ **8.4.1** Model-compatibility verification: does the page/document actually reference the target manufacturer + model (+ error code)?
- ✅ **8.4.2** Reject content for similar but different models: *sibling models in title/URL rejected; ranges covering the model accepted (GA90–GA315 ⊃ GA250)*
- ✅ **8.4.3** Chunk, embed, and BM25-score web content in memory (temporary, not written to ChromaDB), then merge it into the hybrid pipeline (RRF + rerank together with KB results): *web scores × source trust; KB still answers if the web is unavailable (`stats.webStatus`)*

#### 8.5 Caching & De-duplication
- ✅ **8.5.1** Cache search results and extracted content in `WEB_CACHE_DIR` (keyed by query/URL, with TTL): *searches 7 days, content 30 days, rejections 24 h, temporary failures not cached (D20)*
- ✅ **8.5.2** URL + content-hash de-duplication so the same document is never downloaded twice
- ❌ **8.5.3** ~~Optional: persist verified, publicly accessible manuals into ChromaDB + BM25~~: *dropped by the owner (2026-12-01, D23): live web RAG stays separate from uploaded-document RAG; web evidence keeps its URL, metadata and citations; users may upload documents they have permission to store*

#### 8.6 Verification
- ✅ **8.6.1** Implement and test `/internal/search/web`: *pytest 156/156 (36 new web tests, fake Tavily + fake HTTP, no credits)*
- ✅ **8.6.2** Test with real machine/error-code examples; check that official sources rank first: *ABB IRB 14000 → official manual pp. 37/40/41; Siemens 828D alarm 207016 → official PDF (0.99); Bosch CytroPac → official + third-party PDFs*
- ✅ **8.6.3** Verify robots/restriction handling and cache hits: *live: 4 robots-blocked and 1 restricted source rejected; repeat run used 0 credits*
- ✅ **8.6.4** Commit, push, update `tasks.md`, post the Phase 8 completion report

---

### Phase 9: AI Troubleshooting Engine (Gemini) & Report Generation

**Goal:** End-to-end troubleshooting: form → hybrid retrieval → Gemini → structured, cited, evidence-based report.

#### 9.1 Gemini Integration
- ✅ **9.1.1** Gemini client via LangChain (`langchain-google-genai`); model name configurable via env (free-tier Flash model by default): *`app/services/llm.py`, JSON-schema structured output*
- ✅ **9.1.2** Retry/back-off for rate limits; timeout handling: *60 s per call, 3 attempts across `GEMINI_MODEL` + fallbacks; daily-quota errors skip the model until the Pacific-midnight reset, per-minute limits wait for Retry-After (≤ 20 s) else switch model; errors never contain the key (D27)*

#### 9.2 Prompt Engineering
- ✅ **9.2.1** System prompt: industrial troubleshooting role, grounding rules, safety rules (LOTO, electrical/hydraulic/pneumatic hazards, qualified-personnel warnings): *`app/report/prompts.py` (`report-v1`); never suggests bypassing interlocks*
- ✅ **9.2.2** Structured context block: machine details, symptoms, error code, KB passages, web passages, numbered source metadata: *sources fenced in `<source>` tags and declared untrusted (prompt-injection defence)*
- ✅ **9.2.3** Grounding rules: cite source IDs for every factual claim; separate "Confirmed from documentation", "Inferred from evidence", and "Requires technician verification"
- ✅ **9.2.4** Insufficient-evidence behaviour: state uncertainty clearly and do not answer machine-specific questions from pretrained knowledge alone: *enforced again in validation: no sources → every item "requires verification", confidence ≤ 0.2*

#### 9.3 Structured Output
- ✅ **9.3.1** JSON-schema / Pydantic structured output for the 11 report sections: *the model writes only the narrative parts; machine info, symptoms, sources and scores are added by code (D28)*
- ✅ **9.3.2** Citation validation: every cited ID must exist in the supplied evidence; strip or flag invented citations: *also downgrades uncited "confirmed" claims and replaces non-verbatim quotes; counts stored per report (D26)*
- ✅ **9.3.3** Confidence & evidence-quality scoring (based on rerank scores, source trust, official vs. third-party, model match): *plus error-code support and citation coverage; High needs relevance ≥ 0.50; signals clamped to 0–1; weights/thresholds configurable; shown as an evidence-quality estimate, not a probability (D25)*

#### 9.4 Orchestration
- ✅ **9.4.1** `/internal/report` pipeline: query understanding → KB retrieval ‖ web RAG (parallel) → fusion → rerank → generation → validation: *web search runs in a thread while the knowledge base is searched*
- ✅ **9.4.2** `POST /api/troubleshooting` (Express): creates the session, calls the AI service, saves the report: *202 + background runner, max 2 concurrent, 30 analyses/hour/user, configurable `DAILY_REPORT_LIMIT` (default 20/day), retry endpoint (D24, D27)*
- ✅ **9.4.3** `GET /api/troubleshooting` and `GET /api/troubleshooting/:id`
- ✅ **9.4.4** Progress feedback for long requests (status stages: retrieving → searching web → analysing → generating): *AI service pushes stages to Express; the page polls every 2 s; interrupted sessions are marked failed on restart*

#### 9.5 Frontend
- ✅ **9.5.1** New Troubleshooting page: select an existing machine or enter new details, error code, description, symptoms (tag input), operating conditions, optional document upload, toggle for web search: *inline upload waits for indexing and auto-selects the document*
- ✅ **9.5.2** Troubleshooting Results page: sectioned report, colour-coded confirmed/inferred/verify labels, inline citation chips, sources panel (official vs. third-party badges), confidence meter, prominent safety section: *live progress stepper, failed state with retry, insufficient-evidence banner*

#### 9.6 Verification
- ✅ **9.6.1** Test cases: KB-only, web-only, both, and no evidence (must express uncertainty): *`npm run verify:troubleshooting` 37/37; "both" checked on the owner's CytroPac manual + web (confidence high, 0 invented citations)*
- ✅ **9.6.2** Hallucination checks: no fabricated sources; citations map to real chunks/URLs: *in pytest (fake model inventing S42 → removed) and in the live end-to-end runs*
- ✅ **9.6.3** Commit, push, update `tasks.md`, post the Phase 9 completion report: *pytest 172, verify:troubleshooting 37, browser 38/38, earlier verify suites unchanged*
- ✅ **9.6.4** Implement the owner's D25/D27 changes (High-confidence relevance gate, configurable scoring, 60 s calls, thinking budget on the primary only, quota-aware retries, 270 s job deadline, daily report limit): *pytest 185, verify:report-limit 13/13, verify:troubleshooting 37/37, browser 44/44, verify:auth 23, machines 41, ai 14, documents 34*

---

### Phase 10: Conversational Troubleshooting (Chat) & History

**Goal:** Context-aware follow-up conversations inside a troubleshooting session.

#### 10.1 Backend
- ✅ **10.1.1** `POST /api/chat`: message within a session (machine context + report summary + recent turns): *synchronous (one model call), completed sessions only, one question at a time per session (409), 60 questions/hour/user, `DAILY_CHAT_LIMIT` (D31, D32)*
- ✅ **10.1.2** `GET /api/chat/:sessionId`: full conversation: *plus the session's machine/report context and whether an answer is in progress; `GET /api/chat/usage`*
- ✅ **10.1.3** Follow-up query rewriting (resolve "it", "that error", etc. into a standalone query) before retrieval: *rule-based, no extra model call: "that alarm" → session code, vague/referring questions borrow the previous topic, codes in the question win (D29)*
- ✅ **10.1.4** Per-turn retrieval with citations; conversation-memory window / summarisation to control token usage: *fresh hybrid retrieval each turn (optional web), sources S1..Sn per answer, same citation validation as reports; pinned context + last 6 turns × 1,500 chars (D30, D34)*
- ✅ **10.1.5** Persist `ChatMessage` documents with citations: *both turns saved only when the answer succeeds; citations keep document, pages, source class and a passage preview; insufficient-evidence flag, safety note, rewritten query and retrieval stats stored*

#### 10.2 Frontend
- ✅ **10.2.1** AI Chat Assistant page: machine context header panel (not a generic chatbot look), message thread, citation chips, source preview: *dark machine panel with code, report confidence and details; chips and a per-answer source strip open a passage preview; safety notes and "not covered" warnings*
- ✅ **10.2.2** Start a new session / continue an existing session: *Assistant page lists completed sessions by recent activity; "Ask a follow-up" on every report; new session → New Troubleshooting*
- ✅ **10.2.3** Troubleshooting History page: list of sessions with filters (machine, category, error code, date), search, status: *filters live in the URL; error code matches however it is typed; sort by newest/oldest/activity; question count*
- ✅ **10.2.4** Loading/typing indicators, error retry: *question shown at once with a typing indicator and elapsed time; failed questions keep their text with Retry/Edit; daily-limit state disables the input*

#### 10.3 Verification
- ✅ **10.3.1** Multi-turn test verifying that machine context is preserved: *pytest (4 turns, prompt and rewrite checked each turn) and `npm run verify:chat` 31/31 against real Gemini; browser 49/51 in the full run, the other 2 (a timing bug in the test, fixed) passed on a targeted re-run*
- ✅ **10.3.2** Commit, push, update `tasks.md`, post the Phase 10 completion report: *pytest 204; verify: auth 22, machines 40, ai 13, documents 33, report-limit 13, troubleshooting 37, chat 31*

---

### Phase 11: Reports, PDF Export, Feedback, Profile & Settings

**Goal:** Complete report management, PDF download, a feedback loop, and user account pages.

#### 11.1 Reports
- ✅ **11.1.1** `GET /api/reports` (pagination, filters) and `GET /api/reports/:id`: *filters: confidence, insufficient evidence, category, search, date range; the detail includes the session and the user's feedback*
- ✅ **11.1.2** `GET /api/reports/:id/pdf`: professional PDF with all 11 sections, sources, and a disclaimer (library per Decision D5): *pdfkit, A4: title block with confidence strip and insufficient-evidence banner, numbered sections 1–11, boxed safety items, sources with class/pages/URL/retrieval date, estimate note, disclaimer, page numbers; bundled Noto-based font with Hindi shaping and technical symbols (D35)*
- ✅ **11.1.3** Report Details page: full report, source review, download PDF, link to chat: *`/reports/:id`: full report, source review and generation details (model, prompt, time, source mix, citation checks), PDF download, chat link, feedback; PDF + details buttons also on the results page*

#### 11.2 Feedback
- ✅ **11.2.1** `POST /api/feedback` (helpful / not helpful / incorrect diagnosis / missing documentation / incorrect source + comment): *one feedback per user and target (report, chat answer, session), replaceable and withdrawable; ownership checked; questions cannot be rated (D36)*
- ✅ **11.2.2** Feedback widgets on reports and chat answers: *thumbs up / thumbs down with problem type + optional comment on reports; compact version on every chat answer*
- ✅ **11.2.3** Feedback summary on the dashboard (for evaluation): *helpful rate, count per type and target, latest problems with comments and links*

#### 11.3 Profile & Settings
- ✅ **11.3.1** User Profile page (view/edit profile, change password): *edit name, job title, organisation (email read-only); change password with the live rule checklist; the new token replaces the old one*
- ✅ **11.3.2** Settings page (default web-search on/off, preferred machine categories, theme if implemented, data management such as deleting the account's documents): *web-search default and preferred categories applied to the New Troubleshooting form and category pickers; delete all documents (incl. search index) or the whole history after typing DELETE; theme: light only (D37, D38)*

#### 11.4 Verification
- ✅ **11.4.1** Generate and review PDFs for several reports: *3 real reports (manual + error code, no evidence, web sources) downloaded through the UI and reviewed page by page; all 11 sections, no unprintable characters*
- ✅ **11.4.2** Commit, push, update `tasks.md`, post the Phase 11 completion report: *pytest 204; verify: reports 55 (new), auth 22, machines 40, ai 13, documents 33, report-limit 13, troubleshooting 37, chat 31; browser 49/49*
- ✅ **11.4.3** Implement the owner's Phase 11 decisions: bundled Noto Sans + Noto Sans Devanagari PDF font (D35), drop web-manual persistence (D23), 150 s web budget with a guaranteed generation reserve and partial web evidence (D39): *pytest 208; verify: reports 56, auth 22, machines 40, ai 13, documents 33, report-limit 13, troubleshooting 37, chat 31; `npm run check:pdf-font`; browser 49/49; 3 real-report PDFs reviewed*

---

### Phase 12: UI/UX Polish, Testing & Quality Assurance

**Goal:** A consistent, robust, well-tested application.

#### 12.1 UI/UX Polish
- ✅ **12.1.1** Consistency pass: spacing, typography, colours, icons across all pages: *one secondary-text colour (`steel-500`, 42 places that used the too-light `steel-400`), one link/accent text colour (`brand-700`), the same primary-button style everywhere (incl. the sidebar's "New troubleshooting"); screenshots of every page reviewed at desktop and mobile widths*
- ✅ **12.1.2** Every page has loading, empty, and error states: *checked page by page; signed-in pages also show a loader while their code chunk loads (12.1.5)*
- ✅ **12.1.3** Responsive and accessibility pass (keyboard navigation, contrast, labels): *axe-core on every page: 210 contrast failures → 0 (the logo wordmark is exempt under WCAG); dialogs trap focus and return it on close; the skip link now moves focus (it only scrolled); valid `<dl>` on machine details; source chips' accessible name contains their visible text; keyboard-only walkthrough 13/13; fixed a 30 px horizontal overflow on New Troubleshooting on mobile when a saved machine is selected. Colour changes: D41*
- ✅ **12.1.4** Toast coverage for all user actions: *toasts on sign-in/registration, machine, document, profile, settings, feedback, retry and PDF download actions (34 calls in 14 files); a chat answer appears in the thread itself and a failed question offers Retry inline (by design)*
- ✅ **12.1.5** Route-level code splitting (`React.lazy`) to bring the JS bundle under Vite's 500 kB warning (Recharts added in Phase 4): *signed-in pages load on demand; main bundle 943 kB → 401 kB, no Vite warning*

#### 12.2 Automated Testing
- ✅ **12.2.1** Backend: Jest + Supertest for auth, machines, documents, troubleshooting (with a test database or `mongodb-memory-server`): *Node's built-in test runner instead of Jest (D40) + Supertest + `mongodb-memory-server` and a fake AI service; 52 tests (`npm test` in `server/`) incl. chat, reports/PDF and security; refuses to run against a non-local database. Found and fixed: tokens issued up to ~2 s before a password change stayed valid*
- ✅ **12.2.2** AI service: pytest for chunking, tokenisation, BM25 index sync, RRF, citation validation, schemas (external APIs mocked; ChromaDB tests use a temporary persist directory): *the 208 existing tests already cover every listed area; nothing to add*
- ✅ **12.2.3** Frontend: key component tests with Vitest + React Testing Library: *25 tests (report view, citations, chat thread, feedback, forms, `useApi`, modal focus trap); `npm test` in `client/`*

#### 12.3 Security & Robustness Review
- ✅ **12.3.1** Input validation and sanitisation audit; file-upload hardening: *covered by `security.test.js`: NoSQL-operator injection, malformed and oversized JSON, wrong file types and fake PDFs rejected by content, random storage names*
- ✅ **12.3.2** Ownership/authorisation audit on every endpoint: *401 on all 31 protected endpoints; forged, expired, `alg: none` and deleted-user tokens rejected; other users' machines, documents, sessions and reports return 404 (not 403); the internal key is required on AI-service callbacks*
- ✅ **12.3.3** Secret-leak check (no keys in code or git history): *`npm run check:secrets` scans every commit on every branch (values masked); PASS, 71 commits*
- ✅ **12.3.4** `npm audit` / `pip-audit` dependency review: *npm: 0 vulnerabilities in server and client; pip-audit: 4 `chromadb` advisories remain (no fixed release; they concern the HTTP server and its auth, which we do not run; accepted risk, section 6); `setuptools` raised to ≥ 84.1.0*
- ✅ **12.3.5** Fix the critical `cross-spawn` advisory (server dev dependency via `eslint`): find a compatible patched version, update without forcing incompatible versions, then run the complete regression suite (owner decision 2026-12-01): *7.0.6 → 7.1.2 (same major, within `eslint`'s declared range, lockfile update only, no `overrides`/`--force`) in server and client; full regression passed*

#### 12.4 RAG Evaluation
- ✅ **12.4.1** Final retrieval and answer-quality evaluation on the test set; record results for the README: *retrieval unchanged since Phase 7 (hybrid + rerank Hit@1 86%, Hit@3 100%, MRR 0.92); new `scripts/evaluate_answers.py`: 22/22 answers cite sources, 22/22 cite the expected manual page, 0 invented citations, 4/4 off-topic questions declined, median 5.1 s (`gemini-3.5-flash-lite`). Tables in the README*

#### 12.5 Verification
- ✅ **12.5.1** Full end-to-end walkthrough of every feature: *browser walkthroughs 232/232 (Phases 3, 4, 6, 9, 10, 11: 28 + 35 + 25 + 44 + 51 + 49); verify suites: auth 23, machines 41, ai 13, documents 34, report-limit 13, reports 56, troubleshooting 37, chat 31; pytest 208; server 52; client 25; lint, format, build, `check:secrets`, `check:pdf-font` pass*
- ✅ **12.5.2** Commit, push, update `tasks.md`, post the Phase 12 completion report

---

### Phase 13: Documentation & GitHub Showcase

**Goal:** A polished, well-documented GitHub repository that presents the project.

#### 13.1 README.md
- ✅ **13.1.1** Project overview, tagline, problem statement, key features: *README: tagline, problem statement, key features*
- ✅ **13.1.2** Architecture section with diagrams (system architecture, RAG pipeline, data model); Mermaid or images in `docs/`: *two Mermaid diagrams in the README (system, RAG pipeline); `docs/ARCHITECTURE.md` adds the data model, ingestion and report sequence diagrams*
- ✅ **13.1.3** Technology stack with justification: *table with a reason for each choice*
- ✅ **13.1.4** Prerequisites, installation, environment variables (referencing `.env.example` files): *prerequisites incl. free accounts and disk space, step-by-step install, required and useful variables; a Windows long-path warning added after the fresh-clone test (13.3.3)*
- ✅ **13.1.5** Local execution guide (AI service with embedded ChromaDB → server → client) and troubleshooting tips (e.g. resetting `storage/chroma`, rebuilding the BM25 index): *`npm run dev` and the manual start order, URLs, first steps with the sample manuals, a troubleshooting table (MongoDB access, internal key, slow first start, scanned PDFs, quota, resetting `storage/chroma` + Re-index, rebuilding `storage/bm25`, web cache)*
- ✅ **13.1.6** API overview (link to the Postman collection and FastAPI `/docs`): *README API section linking `docs/API.md`, the Postman collection and FastAPI `/docs`*
- 👤 **13.1.7** Screenshots of the key pages 👤 (M13): *the owner takes the screenshots (D43); the README lists the 8 shots with file names, `docs/screenshots/README.md` gives tips; images are linked in once provided*
- ✅ **13.1.8** Evaluation results, limitations, and future improvements (OCR, multilingual support, image-based diagnosis, etc.): *retrieval and answer tables (Phase 12), limitations and seven possible improvements*
- ✅ **13.1.9** Legal/ethics note: source respect, safety disclaimer, no bundled copyrighted manuals: *"Responsible use": safety disclaimer, robots.txt and access restrictions, fictional sample manuals only, where data goes*

#### 13.2 Supporting Documents
- ✅ **13.2.1** `docs/ARCHITECTURE.md` (detailed design and RAG decisions): *system overview, layout, data model, ingestion, hybrid retrieval, web retrieval, report generation, chat, security, testing, limits; each choice linked to its decision*
- ✅ **13.2.2** `docs/API.md` (endpoint reference): *every Express route with bodies, filters, limits and status codes, plus the internal AI endpoints; checked against the validators*
- ✅ **13.2.3** `LICENSE` (e.g. MIT; owner to choose): *MIT (D42)*
- ❌ ~~**13.2.4** Optional `CONTRIBUTING.md`~~: *not written (owner decision, D43)*

#### 13.3 Repository Hygiene
- ✅ **13.3.1** Verify `.gitignore` coverage; no `node_modules`, venv, caches, models, uploads, ChromaDB data, BM25 snapshots, or `.env` files committed: *292 tracked files: no `.env`, `node_modules`, venv, caches, models, uploads, ChromaDB data or BM25 snapshots (only `.gitkeep` placeholders); largest tracked file 164 kB*
- ✅ **13.3.2** Verify that `requirements.txt` and `package.json` files are complete and pinned: *both npm lockfiles committed (exact versions via the lockfile); every top-level Python package pinned with `==`. Transitive Python packages are not locked (no lock tool, to keep pip-only setup)*
- ✅ **13.3.3** Fresh-clone test: follow the README from scratch on a clean folder: *clean clone into a new folder, README steps followed exactly: npm install 34 s, Python setup 16 min (PyTorch and the model libraries); server 52, client 25, pytest 208, build OK; all three services started and connected. Found: in a deep folder `pip install` fails on Windows' 260-character path limit, so the README now warns about it. The clone (with copied `.env` files) was deleted afterwards*
- ⛔ **13.3.4** GitHub repository metadata: description, topics, About section: *description and topics proposed in the Phase 13 report; applied only after owner approval (D43)*
- ⛔ **13.3.5** Optional: tag release `v1.0.0`: *tag `v1.0.0` on `main` after the final merge is approved (D43)*

#### 13.4 Phase Closure
- 🔄 **13.4.1** Final push, final `tasks.md` update, final project completion report: *branch pushed and report posted; final closure after the screenshots, metadata approval and merge*

---

## 5. Decision Log

All decisions below were approved with the task plan on 2026-11-28. New decisions are added as **Proposed** until the owner confirms them.

| ID | Decision | Recommendation | Status |
| -- | -------- | -------------- | ------ |
| D1 | Repository layout | Single monorepo (`client/`, `server/`, `ai-service/`) | ✅ Approved (2026-11-28) |
| D2 | Local ports | 5173 (React) / 5000 (Express) / 8000 (FastAPI). ChromaDB needs no port (embedded). | ✅ Approved (2026-11-28) |
| D3 | Keyword retrieval | **`rank_bm25` (BM25Okapi) in Python**, kept separate from ChromaDB. The index is built in memory from the chunks stored in ChromaDB, filtered by metadata before scoring, and refreshed on ingest/delete/re-index. | ✅ Owner-requested (2026-11-28) |
| D4 | Node ↔ Python security | Shared `X-Internal-API-Key` header; FastAPI bound to `127.0.0.1` only | ✅ Approved (2026-11-28) |
| D5 | PDF report generation | `pdfkit` in Node (free, lightweight); alternative: `ReportLab` in Python | ✅ Approved (2026-11-28) |
| D6 | Additional free libraries | Multer, Helmet, Morgan, express-rate-limit, express-validator/Zod, a toast library (e.g. `react-hot-toast`), a chart library (e.g. `recharts`), Jest/Supertest (Jest replaced by `node:test`, D40), Vitest, pytest, Ruff. All are free and open source. | ✅ Approved (2026-11-28) |
| D7 | Additional endpoints beyond the original API list | `GET /api/dashboard/stats`, `GET /api/documents/:id`, `PUT /api/auth/me`, `PUT /api/auth/password` | ✅ Approved (2026-11-28) |
| D8 | Gemini model | `gemini-2.5-flash` (responded reliably in testing; newer `gemini-3.x-flash` returned 503 "high demand"), configurable via `GEMINI_MODEL`, with `GEMINI_FALLBACK_MODELS` = `gemini-2.5-flash-lite`, `gemini-3.5-flash-lite` | ✅ Approved (2026-11-28); model chosen in Phase 5 |
| D9 | Ingestion execution | FastAPI `BackgroundTasks` (no extra queue infrastructure such as Redis/Celery for local use) | ✅ Approved (2026-11-28) |
| D10 | Branching strategy | `main` + one feature branch per phase, merged after phase approval | ✅ Approved (2026-11-28) |
| D11 | Vector database | **ChromaDB** replaces Qdrant. Docker is removed from the stack. | ✅ Owner-requested (2026-11-28) |
| D12 | ChromaDB mode | Embedded `PersistentClient` inside FastAPI, persisting to `storage/chroma/`; one collection with metadata filters for user and machine scoping; cosine distance; embeddings supplied by BGE. *Client/server mode (`chroma run`) is not used.* | ✅ Approved (2026-11-28) |
| D13 | Fusion & reranking | RRF (`k = 60`, configurable) over ChromaDB dense + BM25 results, exact error-code/model boost, then `BAAI/bge-reranker-base` | ✅ Owner-requested (2026-11-28) |
| D14 | Query text content | Dense, BM25 and the reranker search with the problem description + error codes only. Manufacturer/model names are **not** added (they match title pages and legal notices); the machine is applied through filters and the compatibility factor | ✅ Approved (2026-11-29) |
| D15 | Evaluation hook | `POST /internal/retrieve/kb` accepts `strategy` = `dense` / `bm25` / `hybrid` / `hybrid_rerank` (default) so the stages can be compared; responses carry per-stage scores and an optional `debug` block | ✅ Approved (2026-11-29) |
| D16 | Evidence thresholds | A chunk is dropped if its dense similarity is < `MIN_DENSE_SIMILARITY` (0.6, unless it contains the requested code) or its reranker score is < `RELEVANCE_THRESHOLD` (0.05); if the best remaining chunk is < `MIN_TOP_SCORE` (0.15) the answer is "insufficient evidence". Calibrated on 22 real + 8 off-topic queries | ✅ Approved (2026-11-29) |
| D17 | Tokeniser plural folding | Plain words lose a plural `-s` / `-ies` (`valves` → `valve`); identifiers with digits are never changed. Not a full stemmer, no new dependency | ✅ Approved (2026-11-29) |
| D18 | Rerank candidates | `RERANK_TOP_N` 20 → 10: same quality on the evaluation set, ~2x faster on CPU. ONNX/quantised reranking (would need `onnxruntime`) is noted as a possible later speed-up | ✅ Approved (2026-11-29) |
| D19 | Web fetching | Tavily only *discovers* URLs; pages are downloaded by our own fetcher so `robots.txt` (every redirect hop) and access restrictions are enforced. Unreadable/forbidden `robots.txt` = do not fetch (RFC 9309). Generic UA `YantraMitraBot/0.1`, no cookies | ✅ Approved (2026-11-29) |
| D20 | Web cache lifetimes | Search results 7 days, extracted documents 30 days, rejections 24 h, temporary failures (timeouts, 5xx, network) not cached; all under `storage/web_cache/` (git-ignored) | ✅ Approved (2026-11-29) |
| D21 | Tavily credit protection | Basic search only (1 credit), ≤3 queries per request, `WEB_DAILY_SEARCH_LIMIT` = 30/day, excluded domains (video/social/`tavily.com`); tests can never call the real API | ✅ Approved (2026-11-29) |
| D22 | Web trust & fetch priority | Trust weights official 1.0 / known technical 0.85 / third-party 0.7 / forum 0.5 multiply web scores; the 6 downloads per request go to pages naming the model first, then by trust, PDF, search score | ✅ Approved (2026-11-29) |
| D23 | Persisting web manuals (8.5.3) | **Dropped** (owner, 2026-12-01): third-party web manuals are not saved into the knowledge base. Live web RAG stays separate from uploaded-document RAG; web evidence keeps its source URL, metadata and citations (and pages are cached for 7 days). Users may upload documents they have permission to store | ✅ Decided (2026-12-01) |
| D24 | Report execution | `POST /api/troubleshooting` returns 202 and the analysis runs in an in-process background queue (max `MAX_CONCURRENT_REPORTS` = 2, `REPORT_TIMEOUT_MS` = 300 s). The AI service pushes progress stages to Express; the page polls. Sessions interrupted by a restart are marked failed and can be retried. 30 new analyses per hour per user; plus a configurable `DAILY_REPORT_LIMIT` (see D27) | ✅ Approved (2026-12-01) |
| D25 | Confidence scoring | Computed from evidence, not the model's opinion: confidence = 0.35 relevance + 0.15 trust + 0.15 model match + 0.15 error-code support + 0.20 citation coverage (≤ 0.2 when evidence is insufficient); evidence quality = 0.5 relevance + 0.25 trust + 0.25 model match; ≥ 0.7 high, ≥ 0.45 medium. **Approved with changes:** High also requires relevance ≥ 0.50 (`HIGH_MIN_RELEVANCE`), otherwise Medium; every signal is clamped to 0–1 (reranker sigmoid scores are already 0–1; relevance counts as 0 when the reranker could not run); all weights and thresholds are env settings, validated to sum to 1; the score is presented as an evidence-quality estimate, not a calibrated probability (report rationale, results page, README) | ✅ Approved with changes (2026-12-01) |
| D26 | Citation validation | Unknown source ids are removed; "confirmed"/"inferred" items left without a valid citation become "requires verification"; quotes not found verbatim in their source are replaced by the closest real sentence; evidence labels written into text are stripped. Counts are stored with each report | ✅ Approved (2026-12-01) |
| D27 | Gemini call settings | temperature 0.2, 3 attempts across `GEMINI_MODEL` + fallbacks with back-off; tests can never call the real API. **Approved with changes:** 60 s per-call timeout (`GEMINI_TIMEOUT`); 1,024-token thinking budget on the primary model only; `gemini-3.5-flash-lite` kept as third fallback (availability verified: `models.get` + a 9-token test call); daily-quota exhaustion (429 "PerDay") marks the model unusable until the Pacific-midnight reset and switches at once, while per-minute limits wait for the server's Retry-After/retryDelay if ≤ 20 s (`GEMINI_MAX_RETRY_WAIT`) or switch model; whole-job deadline 270 s (`REPORT_DEADLINE_SECONDS`, below Express's 300 s) with web discovery limited to 90 s and abandoned when late, and every call's timeout capped by the remaining time (the HTTP timeout cancels the request); `DAILY_REPORT_LIMIT` (server, default 20, 0 = off) counts new and retried analyses per Pacific day with an atomic MongoDB counter and returns 429 when reached | ✅ Approved with changes (2026-12-01) |
| D28 | Report assembly | The model fills only the narrative sections (summary, code analysis, causes, steps, actions, evidence quotes, safety, rationale). Machine details, symptoms, numbered sources and scores are added by code, so they cannot be altered or invented | ✅ Approved (2026-12-01) |
| D29 | Follow-up query rewriting | Rule-based instead of an extra Gemini call (which would halve the free daily quota): "that alarm/this code" → the session's code; a question that refers back or has < 4 content words gets the previous question (or the original problem) appended as context; codes written in the question win, otherwise the session code is used only for follow-ups. Machine names are never added (D14) | ✅ Approved (2026-12-01) |
| D30 | Conversation memory | Pinned context (machine, original problem, report summary + top causes) on every turn plus the last `CHAT_HISTORY_TURNS` = 6 turns, each cut to 1,500 characters, with old [S#] markers removed. No LLM summarisation (it costs a model call); older turns stay stored and visible but are not sent | ✅ Approved (2026-12-01) |
| D31 | Chat execution | `POST /api/chat` is synchronous (one model call, typically 2–15 s; AI deadline 90 s, Express `CHAT_TIMEOUT_MS` 120 s) instead of the report's background queue. Only completed sessions; one question at a time per session (409); the question and answer are saved together only when the answer succeeds, so a failure leaves nothing half-saved and the page offers Retry | ✅ Approved (2026-12-01) |
| D32 | Chat limits | `DAILY_CHAT_LIMIT` (default 60/day, per US Pacific day, same atomic counter as `DAILY_REPORT_LIMIT`, 0 = off) and 60 questions/hour/user; web search per question is off by default (opt-in checkbox, at most 2 Tavily searches) | ✅ Approved (2026-12-01) |
| D33 | Retired Gemini models | Found live: `gemini-2.5-flash-lite` now returns 404 "no longer available to new users" (the metadata check used in Phase 9 still lists it). A 404/NOT_FOUND model is now skipped for the rest of the process instead of failing the request, so the chain reaches `gemini-3.5-flash-lite`. Approved and applied: `gemini-2.5-flash-lite` removed from the default `GEMINI_FALLBACK_MODELS` and `.env.example` (the local `.env` does not override it), so the chain is now `gemini-2.5-flash` → `gemini-3.5-flash-lite` | ✅ Approved (2026-12-01) |
| D34 | Chat citations | Each answer numbers its own sources S1..Sn; only ids supplied for that turn survive validation; stored citations carry the document, pages, source class and a 400-character passage preview shown in the source preview | ✅ Approved (2026-12-01) |
| D35 | PDF text and fonts | **Approved with changes:** bundle Noto Sans and Noto Sans Devanagari. Implemented as "YantraMitra PDF Sans" (Regular/Bold, WOFF, ~120 KB each, OFL): subsets of Noto Sans, Noto Sans Devanagari (with all shaping data), Noto Sans Math (≤ ≥ ≠ ≈ → √ ∞ ⌀ - not in Noto Sans) and Noto Sans Symbols 2 (✓ ✗), merged into one font per weight with text line metrics; text is drawn in script runs so Hindi is shaped correctly inside English sentences; characters still missing fall back to ASCII or "?". Rebuilt by `server/scripts/fonts/build_pdf_fonts.py`, checked by `npm run check:pdf-font` | ✅ Approved with changes (2026-12-01) |
| D36 | Feedback model | One feedback per user and target (report, chat answer or session); sending again replaces it, and it can be withdrawn. Types: helpful, not helpful, incorrect diagnosis, missing documentation, incorrect source, with an optional comment. The dashboard summary covers the signed-in user's own feedback | ✅ Approved (2026-12-01) |
| D37 | Data management | Settings can delete all documents (files, records and search-index entries) or the whole troubleshooting history (sessions, reports, chats, feedback); both need the user to type DELETE and are refused while something is still processing. Machines and the account are kept; account deletion and a dark theme are not implemented | ✅ Approved (2026-12-01) |
| D38 | Applying preferences | "Web search by default" sets the New Troubleshooting checkbox (follow-up questions keep web search off by default, D32); preferred categories are listed first in category pickers, and a single preferred category is pre-selected | ✅ Approved (2026-12-01) |
| D39 | Report web-search budget | **Owner decision 2026-12-01:** `REPORT_WEB_BUDGET_SECONDS` 90 → 150, overall deadline stays 270 s. Web search must also end by deadline − `REPORT_GENERATION_RESERVE_SECONDS` (90 s, validated to fit one full Gemini call) − 5 s grace, so generation and validation always keep their time. Discovery verifies each page as soon as it downloads and hands it over at once; when the budget runs out, documents already verified are used (`webPartialDocuments` in the report metadata) and only unfinished downloads are left out. Each download's timeout is cut to the time left, and a late fetch makes no request (not cached, retried next time). Chat uses the same mechanism (40 s budget, 45 s reserve) | ✅ Approved (2026-12-01) |
| D40 | Backend test runner (changes D6) | **Node's built-in test runner (`node:test`)** with Supertest and `mongodb-memory-server` instead of Jest. Every current Jest 30 release adds moderate `npm audit` advisories through its dependencies, while `node:test` needs no package. Tests run against an in-memory MongoDB and a fake AI service (no API keys, no Gemini calls) and refuse to start against a non-local database | ✅ Owner decision (2026-12-01, chosen when asked during 12.2.1) |
| D41 | Accessibility colour changes | To meet WCAG 2.1 AA contrast: primary buttons (and the sidebar's "New troubleshooting") use **dark text on the brand orange** (`steel-950` on `brand-500`) instead of white text (contrast 2.7:1 → 6.9:1; AA needs 4.5:1); `steel-500` darkened `#66758c` → `#5b687e` (5.6:1 on white, so it also passes on the light grey panels) and used for all secondary text in place of `steel-400` (3.1:1); orange text and links use `brand-700`; the user's chat bubble and the "analysing" badge use `brand-700` with white text (5.8:1). The look stays the same palette; buttons read as orange with dark labels | ✅ Approved (2026-12-02) |
| D42 | License | **MIT**, copyright the project owner; `LICENSE` at the repository root (the `package.json` files already declared MIT) | ✅ Owner decision (2026-12-02) |
| D43 | Phase 13 scope | The owner takes the README screenshots (13.1.7): the README gets a "Screenshots" section with the shot list, and the images are wired in once provided. `CONTRIBUTING.md` (13.2.4) is not written. GitHub description/topics (13.3.4) are proposed in the phase report and applied with the GitHub CLI only after approval. Tag `v1.0.0` (13.3.5) is created on `main` only after the final merge is approved | ✅ Owner decision (2026-12-02) |

---

## 6. Known Constraints & Risks

| Risk / Constraint | Impact | Mitigation |
| ----------------- | ------ | ---------- |
| Gemini free-tier rate limits | Requests may be throttled during testing; free daily quotas are small and Google changes them without notice | Quota-aware retries (Retry-After respected, exhausted models skipped until the reset), fallback models, max 2 concurrent reports, 30 analyses/hour/user, configurable `DAILY_REPORT_LIMIT`; clear messages for daily-quota and timeout failures; a failed analysis can be retried. Check current limits at aistudio.google.com/rate-limit |
| Confidence read as a probability | Users may over-trust a High score | Labelled as an evidence-quality estimate on every report; High requires relevance ≥ 0.50 |
| Gemini models retired or renamed by Google | A configured model stops working without notice (seen: `gemini-2.5-flash-lite`, 2026-12-01) | Retired models are skipped automatically (D33); keep at least two working models in `GEMINI_FALLBACK_MODELS`; `npm run verify:ai` checks the primary |
| Non-Latin scripts beyond Devanagari in PDFs | The bundled PDF font covers Latin, Greek, Devanagari and technical symbols only; other scripts (e.g. Tamil, Chinese) print as "?" | Add the matching Noto subset to `build_pdf_fonts.py` if needed (D35) |
| Chat memory limited to recent turns | Details from early in a long conversation are not sent to the model | Pinned report summary + last 6 turns (configurable); the full conversation stays stored and visible |
| First web lookup can be slow | Seen 2026-12-01: an Atlas Copco GA 30 lookup took 98.8 s and exceeded the old 90 s budget, so all its documents were dropped | Budget raised to 150 s with a guaranteed generation reserve; documents verified before the budget runs out are now kept (D39); pages are cached for 7 days |
| ~~Critical advisory in a dev-only dependency~~ | Resolved in 12.3.5: `cross-spawn` 7.0.6 → 7.1.2 (server and client); `npm audit` now reports 0 vulnerabilities | Re-run `npm audit` before each release |
| `chromadb` advisories without a fix (pip-audit) | 4 advisories concern ChromaDB's HTTP server and its authentication/authorisation | Accepted: the app uses the embedded `PersistentClient` only (D12) and never starts that server; FastAPI listens on `127.0.0.1` only. Upgrade when a fixed release appears |
| Gemini answer model varies with availability | The answer evaluation (12.4.1) ran on the fallback `gemini-3.5-flash-lite`; results can differ on the primary model | Re-run `scripts/evaluate_answers.py` after model changes; citations are validated whichever model answers |
| Report latency (20–90 s: web search + one Gemini call) | Users wait for results | Background processing with live progress stages; results saved even if the page is closed |
| Tavily free-tier monthly credit limit | Web search may run out | Query budget per request, result caching, KB-first option |
| CPU-only inference for BGE + reranker | Slower ingestion and retrieval: the cross-encoder costs ~0.4 s per passage, so full retrieval takes ~4 s | Batch embedding, rerank only the top 10 fused candidates, load models once; ONNX/quantisation as a later option |
| Reranker model size (~1.1 GB) | Disk use and first-run download | Documented in README; cache directory git-ignored |
| Scanned PDFs without a text layer | No text extracted | Detect and flag; OCR listed as a future improvement |
| Website restrictions and copyright | Some manuals cannot be fetched | Respect robots.txt/terms, link instead of storing, never bypass |
| JavaScript-only support portals (e.g. Siemens SIOS pages) | No text without a browser; reported as `no_main_content` | Their downloadable PDFs are found and used instead; no headless browser (would be a new dependency) |
| First web lookup is slow (10–100 s: several sites, large PDFs, 1 s per-site delay) | Slower first answer for a machine | Caching makes repeats fast; downloads run 3 in parallel; limits are configurable |
| Embedded ChromaDB is single-process | Running several Uvicorn workers could corrupt or lock the store | Run the AI service with one worker; one shared client per process |
| BM25 index lives in memory | Memory use grows with corpus size; startup rebuild takes time | Fine for a local/student-scale corpus; snapshot to `storage/bm25/`; per-user corpus filtering |
| ChromaDB metadata limits (scalars only) | Lists such as error codes cannot be stored directly | Store as delimited strings; exact matching is handled by BM25 + the boost step |
| ChromaDB version changes | API differences between releases | Pin the exact `chromadb` version in `requirements.txt` |
| MongoDB Atlas network access | Connection fails if the IP isn't allowed | Setup guide for the Atlas network access list |

---

## 7. Change Log

| Date | Change |
| ---- | ------ |
| 2026-11-28 | Initial `tasks.md` created from the master project prompt, awaiting owner review |
| 2026-11-28 | Replaced Qdrant with embedded ChromaDB; BM25 moved to the separate `rank_bm25` library; RRF + BGE reranker retained; Docker/WSL 2 removed from prerequisites; added dependency, environment-variable, and retrieval-pipeline sections (2.4–2.6); updated Phases 1, 5, 6, 7, 8, 12, 13, decisions, and risks |
| 2026-11-28 | Plan approved. Phase 1 implemented: Git repo, monorepo scaffold (Vite 8 + React 19 client, Express 5 server, FastAPI AI service with embedded ChromaDB 1.5.9 + rank-bm25 0.2.2), lint/format tooling, smoke tests, dev launcher. Push pending GitHub repo URL. Fixed `.gitignore` `models/` rule that would have hidden `server/src/models/` |
| 2026-11-28 | GitHub remote added; `main` and `feature/phase-1-foundation` pushed. Phase 1 complete, awaiting approval |
| 2026-11-28 | Phase 1 approved and merged into `main`. Phase 2 started: env validation (Zod), MongoDB connection, 7 Mongoose models, JWT auth endpoints, error handling, rate limiting, Postman collection, verify script. Replaced `nodemon` (audit warning) with built-in `node --watch`. Added `MONGODB_DB_NAME`, `BCRYPT_SALT_ROUNDS` env vars. Chose Zod for request validation (D6) |
| 2026-11-28 | Atlas connection verified; all 7 collections' indexes created; auth verification 22/22 passed; real server start + CORS checked. Phase 2 complete, awaiting approval |
| 2026-11-28 | Phase 2 approved and merged. Phase 3 complete: design tokens, UI component library, sidebar/topbar layout, auth context + guards, landing/login/register/404/dashboard shell, placeholders for later pages. JWT kept in localStorage (trade-off documented in `lib/tokenStorage.js`). Verified with 29 automated browser checks (test users removed from Atlas afterwards) |
| 2026-11-28 | Phase 3 approved and merged. Phase 4 complete: Machines CRUD API + dashboard stats API, machines list/detail/form UI, live dashboard with charts. Fixed mobile chart overflow and an uncapped error-code total. Added task 12.1.5 (bundle code-splitting) |
| 2026-11-28 | Phase 4 approved and merged. Phase 5 complete: FastAPI app factory, structured logging, error format, internal-key security, body-size limit, all Pydantic contracts, internal endpoint stubs (501), Gemini status check, Node `aiClient` with timeouts/retries/error mapping, `/api/system/ai-status`. Tests: pytest 50/50, verify:ai 13/13, earlier suites unchanged |
| 2026-11-28 | Phase 5 approved and merged. Phase 6 complete: PDF extraction, structure-aware chunking, error-code tagging, BGE embeddings, ChromaDB storage, per-user BM25 index, ingestion worker with status callbacks, document upload/list/detail/delete/re-index/stats API, Knowledge Base + Document Management pages. Fixed: Axios sending FormData as JSON, table header escaping its scroll box on mobile, sample-manual header stripping on 2-page PDFs. Verified: pytest 81, verify:documents 34, browser 27, restart/outage recovery |
| 2026-11-29 | Phase 6 approved and merged into `main`. Phase 7 complete: rule-based query understanding, error-code keys ignoring separators and leading zeros, shared Chroma/BM25 filters, filtered BM25 scoring, RRF, exact-match boost, compatibility factor, cross-encoder reranking with fallback, three-level evidence thresholds, `/internal/retrieve/kb` + `/hybrid` + `/rerank`, debug output, evaluation script. Found and fixed: machine names in the query pulled in title pages; missing plural handling in BM25. Verified: pytest 120/120; eval Hit@1 86% / Hit@3 100% / MRR 0.92 with reranking; 7 of 8 off-topic queries flagged insufficient |
| 2026-11-29 | Phase 7 and decisions D14–D18 approved; Phase 7 merged into `main`. Phase 8 on hold until the owner starts it |
| 2026-11-29 | Phase 8 complete: Tavily discovery with credit protection, polite robots-respecting fetcher, Trafilatura/PyMuPDF extraction, source trust classification, model verification (incl. sibling-model rejection), in-memory web scoring fused into hybrid retrieval, caching and de-duplication, `/internal/search/web` and `includeWeb`. Found and fixed: a test could reach the real Tavily key (3 credits spent; now impossible), junk domains wasting the fetch budget, PDFs served as generic binaries, failures cached too long. Verified: pytest 156/156, live checks on 4 machines; 13 credits used in total |
| 2026-11-29 | Phase 8 and decisions D19–D23 approved; Phase 8 merged into `main`. Phase 9 on hold until the owner starts it |
| 2026-12-01 | Phase 9 complete: Gemini structured generation with retries/fallbacks, grounded prompt with safety rules and prompt-injection fencing, citation validation, evidence-based confidence scoring, `/internal/report` pipeline with parallel web search and progress callbacks, Express background runner (`/api/troubleshooting` create/list/get/retry), New Troubleshooting and Results pages. Found and fixed: a test could call the real Gemini API (blocked), evidence labels leaking into safety text, stale form error banner, an outdated 501 check that spent a Gemini call. Verified: pytest 172, verify:troubleshooting 37/37, browser 38/38, verify:auth/machines/ai/documents unchanged |
| 2026-12-01 | D24, D26, D28 approved; D25 and D27 approved with changes, now implemented on the Phase 9 branch: High-confidence relevance gate (≥ 0.50), clamped signals, configurable weights/thresholds, "evidence-quality estimate" wording; 60 s Gemini calls, thinking budget on the primary only, daily-quota vs per-minute handling with Retry-After, 270 s job deadline with a 90 s web budget, configurable `DAILY_REPORT_LIMIT` (atomic per-Pacific-day counter, usage shown on the form), 429 and timeout messages. Found and fixed during testing: the slot-release function ignored its day argument. Verified: pytest 185, verify:report-limit 13/13, verify:troubleshooting 37/37, browser 44/44, earlier suites unchanged. Not merged into `main` |
| 2026-12-01 | Phase 9 approved by the owner and merged into `main`. Phase 10 on hold until the owner starts it |
| 2026-12-01 | Phase 10 complete: `/internal/generate` (rule-based follow-up rewriting, per-turn hybrid retrieval with optional web search, pinned context + 6-turn memory, citation validation, passage previews), Express `/api/chat` (+ usage, conversation), `DAILY_CHAT_LIMIT`, History filters (machine, category, error code, dates, activity sort), AI Assistant, chat and History pages, "Ask a follow-up" on reports. Found and fixed: `gemini-2.5-flash-lite` retired by Google (404) stopped the fallback chain (now skipped, D33); "this lathe" mistaken for a follow-up reference; source chips overflowing answer cards on mobile; chat errors said "report". Verified: pytest 204, verify:chat 31/31, browser 49/51 + 2 re-run after a test timing fix, all earlier verify suites pass |
| 2026-12-01 | Phase 10 and decisions D29–D34 approved; D33 applied (`gemini-2.5-flash-lite` removed from the default fallback models); Phase 10 merged into `main`. Phase 11 on hold until the owner starts it |
| 2026-12-01 | Phase 11 complete: reports API (list/detail/PDF with pdfkit), Report Details page, feedback on reports and chat answers with a dashboard summary, Profile (details, password) and Settings (defaults applied to the New Troubleshooting form, delete all documents / history). Found and fixed: web source class was not stored on reports since Phase 9 (official web pages showed as third-party); the browser could not read the PDF file name (CORS header). Found and reported: a first web lookup exceeded the 90 s budget. Verified: pytest 204, verify:reports 55, browser 49/49, all earlier verify suites pass |
| 2026-12-01 | D36–D38 approved; D35 approved with changes and implemented (bundled Noto Sans + Devanagari PDF font with math/symbol glyphs, script-run shaping); D23 / 8.5.3 dropped; D39: web budget 150 s with a 90 s generation reserve and partial web evidence kept; `cross-spawn` scheduled for Phase 12 (12.3.5). Found and fixed while implementing: WOFF2 fonts cannot be embedded by pdfkit (WOFF used), merged font line spacing too tall (metrics set), a section heading left alone at a page end. Verified: pytest 208, verify:reports 56, all verify suites, browser 49/49. Not merged |
| 2026-12-01 | Phase 11 approved by the owner and merged into `main`. Phase 12 on hold until the owner starts it |
| 2026-12-02 | Phase 12 complete: `cross-spawn` 7.1.2 (12.3.5); backend tests with `node:test` + Supertest + in-memory MongoDB (52, D40); client tests with Vitest + React Testing Library (25); `check:secrets` history scan; route-level code splitting (943 → 401 kB); WCAG 2.1 AA pass (contrast, focus trap, skip link, semantics; colour changes proposed as D41); answer-quality evaluation script; README Testing, Evaluation and Accessibility sections. Found and fixed: tokens issued ~2 s before a password change stayed valid; dialogs did not keep focus; the skip link did not move focus; 210 contrast failures; a mobile overflow on New Troubleshooting. Cleaned up test residue left by Phase 12 UI audits (50 search-index chunks and 15 upload folders of deleted test accounts). Verified: pytest 208, server 52, client 25, all 8 verify suites, browser walkthroughs 232/232, keyboard 13/13, axe 0 violations, npm audit 0. Not merged |
| 2026-12-02 | Phase 12 and decision D41 approved by the owner; Phase 12 merged into `main`. Phase 13 on hold until the owner starts it |
| 2026-12-02 | Phase 13 started (owner decisions D42 MIT license, D43 scope). README rewritten (overview, problem, features, diagrams, stack with reasons, install, configuration, troubleshooting, API, testing, evaluation, limitations, responsible use); `docs/ARCHITECTURE.md`, `docs/API.md`, `LICENSE`, screenshot shot list; repository hygiene checked; fresh-clone test passed (found and documented the Windows long-path limit). Waiting for the owner's screenshots and review |
