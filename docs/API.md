# YantraMitra API Reference

The browser talks only to the **Express API** (`http://localhost:5000/api`). The
**AI service** (`http://127.0.0.1:8000`) is internal: Express calls it with a shared key,
and its interactive OpenAPI documentation is at `http://127.0.0.1:8000/docs`.

A ready-made Postman collection is in
[`docs/postman/YantraMitra.postman_collection.json`](postman/YantraMitra.postman_collection.json).
Its login request stores the token for the other requests.

## Conventions

**Authentication.** Every route except health, register and login needs
`Authorization: Bearer <token>`. The token comes from register or login and is valid
for 7 days, or until the user changes their password.

**Responses.**

```json
{ "success": true, "message": "optional", "data": { } }
{ "success": false, "message": "What went wrong", "details": [{ "field": "email", "message": "…" }] }
```

| Status | Meaning |
| ------ | ------- |
| 400 | Validation failed (`details` lists the fields) or malformed JSON |
| 401 | Missing, invalid or expired token |
| 404 | Not found, **or owned by another user** (existence is not revealed) |
| 409 | Duplicate (e.g. email, an already uploaded file) or a conflicting state (e.g. a question while another is being answered) |
| 413 | Body or upload too large |
| 429 | Rate limit or daily limit reached; the message says what to wait for |
| 502 / 503 / 504 | The AI service or Gemini failed, is unavailable, or timed out; the message says which |

**Lists** accept `page` and `limit` (max 100) and return the records under the resource's
name (e.g. `data.machines`) together with `pagination` (`page`, `limit`, `total`, `totalPages`).

**Ids** are MongoDB ObjectIds; an invalid id is a 400.

## Express API

### Health and status

| Method | Path | Description |
| ------ | ---- | ----------- |
| GET | `/health` | Express and MongoDB status, plus whether the AI service is reachable. No auth |
| GET | `/system/ai-status` | AI service status including the Gemini key and model check. `?refresh=true` skips the 5-minute cache of the Gemini check |

### Auth (`/auth`)

| Method | Path | Body | Notes |
| ------ | ---- | ---- | ----- |
| POST | `/auth/register` | `name`, `email`, `password` (8–72 characters with a letter and a digit); optional `jobTitle`, `organization` | Returns `token` and `user`. 20 attempts / 15 min per IP |
| POST | `/auth/login` | `email`, `password` | Returns `token` and `user`. Same limit |
| GET | `/auth/me` | | The signed-in user |
| PUT | `/auth/me` | `name`, `preferences.defaultWebSearch`, `preferences.preferredCategories[]` | All optional |
| PUT | `/auth/password` | `currentPassword`, `newPassword` | Returns a new token; older tokens stop working |

### Machines (`/machines`)

| Method | Path | Description |
| ------ | ---- | ----------- |
| GET | `/machines` | Filters: `category`, `search`; `sort` = `newest` / `oldest` / `name` / `manufacturer` |
| POST | `/machines` | `name`, `category`, `manufacturer`, `model`; optional `customCategory` (required for `other`), `serialNumber`, `ageYears`, `operatingConditions`, `location`, `notes` |
| GET | `/machines/:id` | One machine |
| PUT | `/machines/:id` | Any of the fields above |
| DELETE | `/machines/:id` | Deletes the machine; past sessions keep their machine snapshot |

Categories: `cnc_machine`, `industrial_robot`, `electric_motor`, `air_compressor`,
`hydraulic_system`, `pump`, `conveyor_system`, `generator`, `welding_machine`,
`automation_equipment`, `packaging_machinery`, `other`.

### Dashboard (`/dashboard`)

| Method | Path | Description |
| ------ | ---- | ----------- |
| GET | `/dashboard/stats` | Totals (sessions, machines, documents, error codes), sessions per day and by category, recent activity, and a feedback summary |

### Documents (`/documents`)

| Method | Path | Description |
| ------ | ---- | ----------- |
| POST | `/documents/upload` | `multipart/form-data`: `file` (PDF, max `MAX_UPLOAD_MB`), `docType`, optional `machine`, `title`, `manufacturer`, `model`, `category`, `revision`, `previousRevision`. Returns 201 with status `queued`; processing continues in the background. 409 for a file already uploaded |
| GET | `/documents` | Filters: `status`, `docType`, `machine`, `search` |
| GET | `/documents/stats` | Totals by status and type, total chunks |
| GET | `/documents/:id` | One document with its processing status and stage |
| POST | `/documents/:id/reindex` | Processes the stored file again |
| DELETE | `/documents/:id` | Deletes the file, the record and its search-index chunks |
| DELETE | `/documents` | Body `{ "confirm": "DELETE" }`: deletes all of the user's documents. Refused while one is still processing |

Document types: `manual`, `technical_documentation`, `maintenance_report`,
`troubleshooting_guide`, `specification`, `other`.
Statuses: `queued`, `processing`, `indexed`, `failed`.

### Troubleshooting (`/troubleshooting`)

| Method | Path | Description |
| ------ | ---- | ----------- |
| POST | `/troubleshooting` | Starts an analysis; returns **202** with the session. See the body below. 30 per hour per user, plus `DAILY_REPORT_LIMIT` per day |
| GET | `/troubleshooting` | History. Filters: `status`, `machine`, `category`, `errorCode`, `search`, `from`, `to`; `sort` = `newest` / `oldest` / `activity` |
| GET | `/troubleshooting/usage` | Analyses used and left today |
| GET | `/troubleshooting/:id` | The session, its live `stage` while processing, and the report when completed |
| POST | `/troubleshooting/:id/retry` | Runs a failed analysis again (counts toward the limits) |
| DELETE | `/troubleshooting` | Body `{ "confirm": "DELETE" }`: deletes all sessions, reports, chat messages and feedback. Refused while an analysis is running |

Create body (give either `machineId` or `machine`, not both):

```json
{
  "machineId": "6650…",
  "machine": { "category": "air_compressor", "manufacturer": "Atlas Copco", "model": "GA 30" },
  "errorCode": "E-012",
  "problemDescription": "Compressor trips on high temperature after 20 minutes",
  "symptoms": ["Fan runs", "Oil level normal"],
  "operatingConditions": "Two shifts, ambient 38 °C",
  "useWebSearch": true,
  "documentIds": ["6650…"]
}
```

`problemDescription` is 5–5,000 characters; up to 30 symptoms. Progress stages:
`queued`, `retrieving`, `searching_web`, `ranking`, `generating`, `validating`,
`saving`, `done`.

The report has 11 sections: problem summary, machine information, reported symptoms,
error-code analysis, possible causes, supporting evidence, diagnostic steps, corrective
actions, safety precautions, sources, and confidence with its rationale. Each cause,
step and action has an evidence type (`confirmed`, `inferred`,
`requires_verification`) and cites sources by id (`S1`, `S2`, …).

### Chat (`/chat`)

| Method | Path | Description |
| ------ | ---- | ----------- |
| POST | `/chat` | `{ "sessionId", "message" (2–4,000 chars), "useWebSearch": false }`. Answers a follow-up question about a **completed** session and returns the question and the answer with its citations. 409 if another question in the session is still being answered. 60 per hour per user, plus `DAILY_CHAT_LIMIT` per day |
| GET | `/chat/usage` | Answers used and left today |
| GET | `/chat/:sessionId` | The conversation for a session |

### Reports (`/reports`)

| Method | Path | Description |
| ------ | ---- | ----------- |
| GET | `/reports` | Filters: `confidence`, `insufficient`, `category`, `search`, `from`, `to`; `sort` = `newest` / `oldest` |
| GET | `/reports/:id` | The full report with generation details (model, latency, validation counts) |
| GET | `/reports/:id/pdf` | The report as a PDF download (`Content-Disposition` gives the file name) |

### Feedback (`/feedback`)

| Method | Path | Description |
| ------ | ---- | ----------- |
| POST | `/feedback` | `{ "targetType": "report" \| "message" \| "session", "targetId", "type", "comment" }`. One per user and target; sending again replaces it |
| DELETE | `/feedback/:id` | Withdraws it |

Types: `helpful`, `not_helpful`, `incorrect_diagnosis`, `missing_documentation`,
`incorrect_source`.

### Internal callbacks (`/internal`)

Used only by the AI service; they require `X-Internal-API-Key`.

| Method | Path | Description |
| ------ | ---- | ----------- |
| POST | `/internal/documents/:id/status` | Document processing status, stage, page and chunk counts, error |
| POST | `/internal/troubleshooting/:id/progress` | Report progress stage and message |

## AI service (internal)

All routes except `/health` require `X-Internal-API-Key`. The service binds to
`127.0.0.1` only. Request and response models are in `ai-service/app/schemas/`.

| Method | Path | Description |
| ------ | ---- | ----------- |
| GET | `/health` | Component status: ChromaDB, BM25 index, models, ingestion queue, Gemini and Tavily configuration |
| GET | `/internal/status` | Authenticated status including a Gemini key and model check |
| POST | `/internal/ingest` | Queues a stored PDF for extraction, chunking, embedding and indexing (202) |
| GET | `/internal/documents/{id}/status` | Ingestion job status |
| DELETE | `/internal/documents/{id}?userId=` | Removes the document's chunks and refreshes that user's BM25 index |
| POST | `/internal/retrieve/kb` | Knowledge-base retrieval; `strategy` = `dense` / `bm25` / `hybrid` / `hybrid_rerank` (default), optional `debug` (D15) |
| POST | `/internal/retrieve/hybrid` | Knowledge base and live web evidence, fused and reranked together |
| POST | `/internal/search/web` | Live web discovery only, with accepted and rejected sources and reasons |
| POST | `/internal/rerank` | Cross-encoder scores for given passages |
| POST | `/internal/embed` | BGE embeddings for given texts |
| POST | `/internal/report` | Full report pipeline (retrieval, web, Gemini, validation, scoring) with progress callbacks |
| POST | `/internal/generate` | One follow-up chat answer |
| GET | `/internal/debug/chunks?userId=&documentId=` | Stored chunks, for debugging (ChromaDB has no dashboard) |
