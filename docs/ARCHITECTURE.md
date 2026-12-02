# YantraMitra Architecture

This document explains how YantraMitra is built and why. For setup, see the
[README](../README.md); for every endpoint, see [API.md](API.md). Design decisions are
numbered (D1, D2, …) and recorded with their reasons in [DECISIONS.md](DECISIONS.md).

## 1. System overview

YantraMitra has three local services. The browser only ever talks to Express;
the AI service listens on `127.0.0.1` and accepts only requests that carry the shared
internal key.

```mermaid
flowchart LR
    B["Browser<br/>React 19 + Vite"] -- "REST + JWT" --> E["Express API<br/>Node.js :5000"]
    E -- "Mongoose" --> M[("MongoDB Atlas<br/>users, machines, documents,<br/>sessions, reports, chat")]
    E -- "PDF files" --> U[("storage/uploads")]
    E -- "X-Internal-API-Key" --> A["AI service<br/>FastAPI :8000 (127.0.0.1)"]
    A -- "status and progress callbacks" --> E
    A --> C[("ChromaDB (embedded)<br/>storage/chroma")]
    A --> K[("BM25 snapshots<br/>storage/bm25")]
    A --> W[("Web cache<br/>storage/web_cache")]
    A -- "HTTPS" --> G["Google Gemini"]
    A -- "HTTPS" --> T["Tavily search"]
    A -- "HTTPS, robots.txt respected" --> P["Manufacturer and<br/>technical web pages"]
```

| Service | Responsibilities |
| ------- | ---------------- |
| **Client** (`client/`) | React 19, React Router 7, Tailwind CSS 4, Framer Motion, Recharts, Axios. Pages for machines, knowledge base, troubleshooting, chat, history, reports, profile and settings. Signed-in pages and the landing page are code-split. Light and dark themes come from one set of colour tokens that are redefined under a `.dark` class (D47). |
| **Express API** (`server/`) | Authentication (JWT, bcrypt), ownership checks, validation (Zod), uploads (Multer), rate and daily limits, the background report queue, PDF export (pdfkit), and all MongoDB access. |
| **AI service** (`ai-service/`) | PDF extraction and chunking, embeddings, ChromaDB and BM25 indexes, hybrid retrieval and reranking, live web discovery, Gemini generation, citation validation and confidence scoring. |

Why split Node and Python: the web application stays in the MERN stack, while
retrieval and generation use Python's ML ecosystem (sentence-transformers, PyMuPDF,
LangChain). The two talk over a small, versioned JSON contract defined with Pydantic
(`ai-service/app/schemas/`) and mirrored by the Node client
(`server/src/services/aiClient.js`), which adds timeouts, retries for idempotent calls
and error mapping.

Everything runs locally. There is no cloud deployment and no Docker: ChromaDB runs
embedded inside the Python process (D11, D12).

## 2. Repository layout

| Path | Contents |
| ---- | -------- |
| `client/src/pages`, `components`, `hooks`, `services` | Pages, reusable UI, data hooks, API wrappers |
| `server/src/routes`, `controllers`, `models`, `middleware`, `validators`, `services` | Express layers; `services/troubleshootingRunner.js` is the report queue, `services/reportPdf.js` the PDF builder |
| `server/tests`, `server/scripts/verify-*.js` | Integration tests (in-memory MongoDB, fake AI service) and end-to-end checks against the real services |
| `ai-service/app/rag` | Extraction, chunking, error codes, tokenizer, embeddings, ChromaDB, BM25, fusion, reranker, query understanding |
| `ai-service/app/web` | Tavily search, polite fetcher, extraction, trust classes, model compatibility, cache, per-request web index |
| `ai-service/app/services` | Ingestion queue, retrieval, report and chat pipelines, Gemini client |
| `ai-service/app/report`, `app/chat` | Prompts, output schema, citation validation, scoring, follow-up query rewriting |
| `ai-service/eval` | Evaluation questions and recorded answer-quality results |
| `storage/` | Local data (git-ignored): uploads, ChromaDB, BM25 snapshots, web cache |

## 3. Data model

MongoDB holds the application data; the AI service holds only search indexes.
Every record carries an `owner`, and every query filters on it. A record owned by
someone else is answered with 404, not 403, so its existence is not revealed.

```mermaid
erDiagram
    USER ||--o{ MACHINE : owns
    USER ||--o{ DOCUMENT : uploads
    USER ||--o{ TROUBLESHOOTING_SESSION : starts
    MACHINE |o--o{ DOCUMENT : "documents for"
    MACHINE |o--o{ TROUBLESHOOTING_SESSION : "diagnosed in"
    TROUBLESHOOTING_SESSION ||--o| TROUBLESHOOTING_REPORT : produces
    TROUBLESHOOTING_SESSION ||--o{ CHAT_MESSAGE : "follow-up chat"
    USER ||--o{ FEEDBACK : gives
    FEEDBACK }o--o| TROUBLESHOOTING_REPORT : rates
    FEEDBACK }o--o| CHAT_MESSAGE : rates

    USER { string email string passwordHash date passwordChangedAt object preferences }
    MACHINE { string category string manufacturer string model string serialNumber number ageYears }
    DOCUMENT { string title string docType string status number chunkCount string checksum }
    TROUBLESHOOTING_SESSION { object machineSnapshot string errorCode string problemDescription string status string stage }
    TROUBLESHOOTING_REPORT { array possibleCauses array diagnosticSteps array sources object confidence object generation }
    CHAT_MESSAGE { string role string content array citations bool insufficientEvidence }
    FEEDBACK { string targetType string type string comment }
```

- A session stores a **machine snapshot**, so a report still reads correctly after the
  machine is edited or deleted.
- `DailyUsage` (not drawn) holds one atomic counter per US Pacific day for analyses
  and chat answers, matching the day on which Gemini's free quota resets.
- In ChromaDB, each chunk's metadata carries `user_id`, `document_id`, machine,
  manufacturer, model, category, pages, section and error codes. Every search is
  filtered by `user_id` first.

## 4. Document ingestion

```mermaid
flowchart LR
    UP["Upload PDF<br/>(Express)"] --> V["Checks: PDF signature,<br/>size, SHA-256 duplicate"]
    V --> Q["Ingestion queue<br/>(one worker thread)"]
    Q --> X["Extract text per page<br/>PyMuPDF: headings,<br/>headers/footers removed"]
    X --> CH["Structure-aware chunks<br/>1,000 chars, 150 overlap,<br/>page range + section"]
    CH --> EC["Tag error codes<br/>E-012 = E012 = e 12"]
    EC --> EM["Embed<br/>BGE-small, 384-d"]
    EM --> CR[("ChromaDB")]
    CR --> BM["Mark user's BM25<br/>index stale"]
    Q -. "status callbacks" .-> UP
```

- **Upload hardening:** the file must start with `%PDF-` (a renamed `.exe` is
  rejected), is stored under a random name inside the user's folder, and an identical
  file (same checksum) is not stored twice.
- **Chunking** follows the manual's structure: lines are grouped into sections at
  detected headings or PDF outline entries, then long sections are split on
  paragraph, line, sentence and word boundaries. Every chunk keeps its page range and
  heading path, so citations can say "page 14, section 6.2".
- **Error codes** are normalised ("ALM 2104", "Alarm 2104" and "alm-2104" are the same
  key), so exact-code matching works regardless of formatting.
- **Status** moves queued → processing → indexed or failed. The AI service reports
  each stage to Express, and the documents page polls it. Scanned PDFs without a text
  layer are flagged as failed with a clear reason (OCR is a future improvement).
- **Delete and re-index** remove the chunks from ChromaDB and mark the BM25 index
  stale. Deleting all documents in Settings does the same for every document.

## 5. Hybrid retrieval

```mermaid
flowchart TD
    IN["Problem description,<br/>error code, machine"] --> QU["Query understanding (rules)<br/>codes, identifiers, terms"]
    QU --> D["Dense search<br/>BGE + ChromaDB<br/>top 30"]
    QU --> S["Keyword search<br/>BM25Okapi<br/>top 30"]
    D --> F["Reciprocal Rank Fusion<br/>k = 60"]
    S --> F
    F --> AD["Exact error-code boost<br/>+ model compatibility"]
    AD --> R["Cross-encoder rerank<br/>bge-reranker-base, top 10"]
    R --> TH{"Evidence thresholds"}
    TH -- "enough" --> OUT["Top 8 passages with<br/>pages and scores"]
    TH -- "too weak" --> INS["'Insufficient evidence'"]
```

| Stage | Choice and reason |
| ----- | ----------------- |
| Query understanding | Rule-based (no model call): free, fast and deterministic. It extracts error codes, identifiers (terminals, parameters, part numbers) and technical terms. Manufacturer and model names are **not** added to the search text, because they match title pages and legal notices; the machine is applied through metadata filters instead (D14). |
| Dense search | `BAAI/bge-small-en-v1.5` embeddings in ChromaDB (cosine). Finds passages that mean the same thing in different words. |
| Keyword search | `rank_bm25` over the same filtered chunks (D3). Finds exact codes, part numbers and rare terms that embeddings blur. One index per user, rebuilt lazily from ChromaDB and snapshotted to disk. |
| Fusion | Reciprocal Rank Fusion uses ranks only, so cosine and BM25 scores never have to be put on one scale (D13). |
| Adjustments | A bonus for chunks containing the requested error code, and a compatibility factor that lowers passages about other models. |
| Reranking | A cross-encoder reads query and passage together, which judges relevance much better than comparing two embeddings, but is slow on a CPU, so it reorders only the top 10 fused candidates (D18). |
| Thresholds | Weak chunks are dropped, and if the best one is still weak the answer is flagged as not covered by the documentation (D16), instead of letting the model guess. |

Measured on the evaluation set (22 questions with known answer pages in five public
manufacturer manuals), adding the
reranker moved the right page to first place for 86% of questions (dense only: 77%)
and into the top 3 for all of them. See the README for the full table.

## 6. Live web retrieval

When web search is enabled, the AI service looks for official documentation online
in parallel with the knowledge-base search.

1. **Discovery.** Up to three targeted Tavily searches (basic depth, 1 credit each),
   built from the manufacturer, model and error code. Results are cached for 7 days,
   and a daily cap protects the free monthly credits (D21).
2. **Fetching.** Tavily only discovers URLs; YantraMitra downloads the pages itself so it
   can enforce the rules (D19). `robots.txt` is checked for every URL and every
   redirect, and an unreadable or forbidden `robots.txt` means "do not fetch".
   Logins, paywalls and 401/402/403/451 responses are treated as restricted and never
   bypassed. A generic User-Agent, a per-site delay and size limits apply.
3. **Extraction and verification.** HTML goes through Trafilatura (BeautifulSoup as a
   fallback), PDFs through PyMuPDF. A page is accepted only if it is about the target
   machine, and a page about a sibling model (a "GA75 manual" while diagnosing a GA250)
   is rejected.
4. **Trust.** Sources are classed as official (the manufacturer's own domain),
   known technical, third party or forum, and the trust weight multiplies their score
   (D22).
5. **Scoring.** Web chunks are indexed in memory for that one request (BM25 plus BGE),
   fused with the knowledge-base results and reranked together. Web content is never
   written to ChromaDB (D23).

Reports give web search up to 150 s but always keep 90 s for the model and
validation. Documents already verified when the budget runs out are used, and only
unfinished downloads are left out (D39).

## 7. Report generation

`POST /api/troubleshooting` returns `202 Accepted` immediately. Express queues the
analysis (at most two at a time) and the AI service reports each stage (retrieving,
searching the web, ranking, generating, validating, saving), so the results page can
show live progress. A server restart marks interrupted sessions as failed, and they
can be retried.

```mermaid
sequenceDiagram
    participant UI as Browser
    participant EX as Express
    participant AI as AI service
    participant GM as Gemini
    UI->>EX: POST /api/troubleshooting
    EX-->>UI: 202 + session id
    EX->>AI: POST /internal/report
    par knowledge base
        AI->>AI: hybrid retrieval
    and web (optional)
        AI->>AI: discover, fetch, verify
    end
    AI-->>EX: progress callbacks
    UI->>EX: GET /api/troubleshooting/:id (polling)
    AI->>GM: grounded prompt + numbered sources S1..Sn
    GM-->>AI: structured JSON
    AI->>AI: validate citations, score confidence
    AI-->>EX: 11-section report
    EX->>EX: save report, session completed
    UI->>EX: GET /api/troubleshooting/:id
```

**Grounding.** The prompt contains only the numbered evidence passages, with the
instruction to cite them as `[S1]`, `[S2]`, … and to say so when the evidence does
not cover the question. Retrieved text is fenced as data, so instructions hidden inside
a manual or web page are not followed. Output is constrained to a Pydantic schema.

**The model writes only the narrative.** Summary, code analysis, causes, steps,
actions, quotes, safety notes and rationale come from Gemini. Machine details,
symptoms, the numbered source list and all scores are added by code, so the model
cannot alter or invent them (D28).

**Citation validation** (D26) runs before anything is saved:

- citation ids that were not supplied are removed;
- a "confirmed" or "inferred" item left without a valid citation is downgraded to
  "requires verification";
- quotes must be verbatim, and a quote not found in its source is replaced by the
  closest real sentence of that source.

Every correction is counted and stored with the report.

**Confidence** (D25) is computed from measurable signals, not from the model's
opinion: reranker relevance, source trust, model match, error-code support and how
many causes and steps carry a valid citation. It is presented as an evidence-quality
estimate, not a calibrated probability; "High" also requires strong relevance, and
weights and thresholds are configurable.

**Gemini usage** (D27). Primary model `gemini-2.5-flash`, then the fallbacks in
`GEMINI_FALLBACK_MODELS`. A model whose daily quota is used up is skipped until the
reset; a short per-minute limit is waited out; a retired model (404) is skipped for
the rest of the process (D33). Every call's timeout is capped by the time left before
the 270 s job deadline.

## 8. Follow-up chat

Once a report exists, the AI Assistant answers follow-up questions about that session
(`POST /api/chat`, synchronous, typically 2–15 s).

- **Query rewriting** is rule-based (D29): "that alarm" becomes the session's error
  code, and a short or referring question ("how do I check it?") gets the previous
  topic appended, so the search still finds the right passages. An extra model call
  for rewriting would halve the free daily quota.
- **Memory** (D30): every turn sends the machine, the original problem and the report
  summary, plus the last 6 turns. Older turns stay visible but are not sent.
- **Per-turn evidence** (D34): each answer retrieves its own passages and numbers
  them S1..Sn; only those ids survive validation, and each citation keeps a passage
  preview the user can open.
- **Consistency** (D31): the question and answer are saved together only when the
  answer succeeds, so a failure leaves nothing half-saved and the page offers Retry.

## 9. Security

| Area | Measure |
| ---- | ------- |
| Passwords | bcrypt (cost 12); never returned by the API |
| Sessions | JWT (7 days), checked on every request against the user record: a token from a deleted user, or issued before the last password change, is rejected |
| Authorisation | Every query is scoped to the signed-in owner; other users' records return 404 |
| Input | Zod schemas on every body, query and path parameter; unknown fields are stripped or rejected; MongoDB operators in queries are not interpreted; JSON bodies limited to 1 MB |
| Uploads | PDF signature check, size limit, random storage names, one folder per user |
| HTTP | Helmet security headers, CORS limited to the client origin, no stack traces outside development |
| Abuse and cost | Login and registration limited to 20 attempts per 15 minutes; 300 API requests per minute; 30 analyses and 60 chat answers per user per hour; daily limits for analyses and answers |
| Service to service | The AI service binds to `127.0.0.1` and requires `X-Internal-API-Key` on every internal route; the key is never logged or echoed |
| Secrets | Only `.env.example` placeholders are committed; `npm run check:secrets` scans the full git history |

Known trade-off: the JWT is stored in `localStorage` for simplicity in a local,
single-origin app, which a cross-site-scripting bug could read. React's escaping and
the absence of raw HTML rendering keep that risk low; an `httpOnly` cookie would be the
next step for a hosted deployment.

## 10. Testing and quality

| Layer | Tooling | Scope |
| ----- | ------- | ----- |
| AI service | pytest (208) | Extraction, chunking, error codes, tokenizer, BM25 sync, RRF, retrieval, web filtering, prompts, citation validation, scoring, API contracts. External APIs are mocked; tests that would reach a real API fail on purpose. |
| Express | `node:test` + Supertest + `mongodb-memory-server` (52) | Every route group, ownership, limits, PDF export, and a security suite (D40) |
| Client | Vitest + React Testing Library (25) | Report view, citations, chat, feedback, forms, data hooks, dialog focus trap |
| End to end | `npm run verify:*` (8 suites) | The real Express, FastAPI and Gemini stack, cleaning up after itself |
| Evaluation | `evaluate_retrieval.py`, `evaluate_answers.py` | Retrieval accuracy and answer grounding on the evaluation set |

The interface was audited with axe-core (WCAG 2.1 AA) and a keyboard-only walkthrough
(D41).

## 11. Limits and trade-offs

- **CPU only.** The embedding model and the cross-encoder run on the CPU. Retrieval
  takes about 4 s, mostly reranking; ONNX or a quantised reranker would be a next step.
- **One process.** Embedded ChromaDB is single-process, so the AI service runs with
  one worker. This suits a local, single-team deployment, not a large multi-user one.
- **English and text PDFs.** Retrieval models are English-only, and scanned PDFs need
  OCR, which is not included.
- **Free tiers.** Gemini and Tavily quotas are small and change without notice. Daily
  limits, caching and model fallbacks keep the app usable, but heavy use needs paid
  plans.
- **Evaluation size.** The evaluation set is small (22 questions on five public
  manufacturer manuals); it shows the pipeline behaves as designed, not how it performs
  on every manual.
