# Implementation Plan: durable, explained structure generation for Google Sheets

**Branch**: implemented on `main` (no feature branch) | **Date**: 2026-12-04 |
**Spec**: [spec.md](./spec.md)

## Summary

Three changes, in the order the report shows them:

1. **The status is no longer a gateway status.** Every handled failure under `/api/sources` answers
   `424` (source/AI) or `408` (`ai_timeout`/`source_timeout`), never `502`/`504`.
2. **The run is a durable job.** `POST …/structure/generate` answers `202 {job, status}`; the
   integration worker (`take_structure_jobs`) owns the run; the tab polls
   `GET …/structure/generate/{job}` every 2 s and can cancel it. The old route answered after
   71–79 s, which is what the proxy broke.
3. **The scan and the AI request fit a 30-tab spreadsheet.** The Sheets connector scans each tab
   with `Peticiones simultáneas` and a per-tab `Tiempo máximo`, names empty/repeated headers
   deterministically and reports tab notes, marks empty tabs, and hints currency text as
   `parece_monto`. The generator batches the sheets by tab (≤ 8 per call, up to 40 chunks) and
   merges the answers, so one oversized answer is not the run's sentence.
4. **The pack schema accepts the new kinds.** `structure.schema.json` gains `mysql`, `mssql`,
   `sqlite`, `bigquery` and `sheets`; without it a valid Sheets answer was rejected as
   `ai_provider_error` even after the batching fix.
5. **The card explains the failure.** A typed error component maps every code to a Spanish sentence
   and an action, renders `extra.ai.dropped`/`problems`, and always offers **Reintentar**.

## Technical Context

**Backend**: Python 3.13 / FastAPI / SQLAlchemy / Alembic. New table `source_structure_job`
(migration `0064_structure_jobs`), a new `app/sources/structure_jobs.py` service, and the existing
worker loop in `app/worker.py`.

**Frontend**: TypeScript 5.9 / React 19 / Vite / Tailwind. `GenerationJob`/`GenerationState`/`GenerationError`
types, raw `generate()` fallbacks, a 2 s poll, a cancel call, and `GenerationFailure`.

**Why not a background thread in the API**: the deployment already runs a worker service with the
same image and a `ThreadPoolExecutor`; a request-owned thread dies with the request and with a
restart. A row is the only record that survives both.

**Why batching by tab, not a bigger ceiling**: the failure was one answer of 30 tables (all in the
schema `sheets`), not the run budget. The run budget stays 150 000 tokens; a single tab over it is
the only `ai_structure_ceiling`.

## Design

### Statuses

| Producer | Before | After |
|---|---|---|
| `_source_error` (structure, pack, samples, describe) | 502 | 424 `source_error` |
| `describe_bi_database` | 503 | 424 `source_error` |
| `structure_ai.generate` AI failure | 502 `ai_<code>` | 424 `ai_<code>` (408 `ai_timeout` for a provider timeout) |
| empty / invalid pack | 502 `ai_provider_error` | 424 `ai_provider_error` + `ai.dropped` / `ai.problems` |
| zero/over ceiling | 429 | 429 (not a gateway status) |

### Job lifecycle

`queued` → `running` → `done` | `failed`. `failed` carries the inner error object (the same
`error_body` `app.errors` uses). `cancel_requested` is checked between scan tabs and between AI
chunks. A worker restart sweeps `running` rows to `failed`. One active job per source is enforced
by a partial unique index; a second click returns the active row.

### Sheets scan

`sheets.describe` builds one service per worker thread with an `httplib2` timeout, reads only
`A{header_row}:ZZ{header_row+sample_rows}` per tab, and runs at most `max_connections` tabs at once.
A tab that raises becomes a table with `empty=true` and a safe `error` note. Header cells are
normalized by `_header_names`; samples are typed by `_infer_detail`, which returns
`("text", "parece_monto")` when every non-empty sample is currency text.

### AI batching

`structure_ai.chunks(scan, ceiling=…)`:
- sheets: batches of ≤ `SHEET_TABLES_PER_CHUNK=8`, skipping `empty` tables; the existing merge in
  `enrich` deduplicates table ids and concatenates relations/metrics/dropped;
- other kinds: the old schema/endpoint split, split by table when over `MAX_CHUNK_CHARS`;
- a single table over `ceiling` raises `ai_structure_ceiling`; `MAX_CHUNKS=40` covers 30 tabs.

### Frontend contract

```text
POST  /api/sources/{name}/structure/generate            -> 202 {job, status}
GET   /api/sources/{name}/structure/generate/{job}      -> {id,status,result?,error?}
POST  /api/sources/{name}/structure/generate/{job}/cancel -> {id,status,error?}
```

`generate()` catches network and non-JSON bodies; a `502/503/504` without `error.code` uses
`t.errors.gateway`. `GenerationFailure` renders one sentence, the dropped/problems lists and a
**Reintentar** button.

## Constitution Check

| Gate | Verdict | Evidence |
|---|---|---|
| II — never a row value leaves the source | PASS | The scanner types from samples and keeps no value; the AI payload is names, types, `parece_monto`; tests assert a seeded row value is absent. |
| VIII — AI optional, key never returned | PASS | AI off still answers `ai_not_configured`; the job stores only the redacted provider detail; no key in the job or the card. |
| I — mobile first, 360 px | PASS | `table-fixed`, no `min-w`, wrapping summaries, collapsible lists; the Vitest layout check covers the card. |
| Audit | PASS | `source_structure_generated` keeps its kind and counts-only detail, written by the worker. |
| Step-up | PASS | `recent_reauth` stays on the POST; polling and cancelling are superuser-only, no password re-ask. |

## Tests

- Backend: `test_source_structure_ai.py` (job, cancel, 424/408, dropped/problems, batching,
  single-tab ceiling), `test_source_kinds.py` (header names/notes, empty/broken tabs, currency
  hints, concurrency), `test_source_structure.py`/`test_tokens.py` (424), `test_migrations.py`.
- Frontend: `source-structure.test.tsx` (job poll/diff, provider message, Cloudflare 502 body,
  tab notes, 360 px geometry).

## Out of scope

- Auto-detecting the header row per tab (the source configuration keeps one row; the notes tell the
  super user what to fix).
- Raising `AI_STRUCTURE_TOKENS`.
- Changing the integration runner's declared sheet types beyond the structure hints.
