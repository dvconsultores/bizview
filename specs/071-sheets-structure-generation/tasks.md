# Tasks — 071 structure generation on messy Google Sheets

**Input**: [spec.md](./spec.md) · [plan.md](./plan.md)

## Phase 0 — evidence

- [X] T001 Read the live `ai_status` row and reproduce against the origin and through Cloudflare;
      record the 79.4 s / 71.1 s timings and the `provider_error` JSON line in `spec.md` Step 0

## Phase 1 — statuses and messages

- [X] T002 `backend/app/api/sources.py`: `_source_error` → `424 source_error`; `describe_bi_database`
      → `424`
- [X] T003 `backend/app/sources/structure_ai.py`: AI failures → `424 ai_<code>`, provider timeout →
      `408 ai_timeout`, empty/invalid pack → `424 ai_provider_error` with `ai.dropped`/`ai.problems`
- [X] T004 `backend/app/i18n/{es,en}.py`: `ai_structure_ceiling`, `ai_timeout`, `cancelled_run`,
      `job_not_found`, `job_restarted`
- [X] T005 Update `test_source_structure.py`, `test_tokens.py`, `test_source_structure_ai.py` to 424

## Phase 2 — durable job (FR-4)

- [X] T006 `backend/app/models.py`: `SourceStructureJob` + status check + partial unique active index
- [X] T007 `backend/alembic/versions/0064_structure_jobs.py`; update `test_migrations.APP_TABLES` and
      the test truncate list
- [X] T008 `backend/app/sources/structure_jobs.py`: create/active/get/cancel/to_json, claim, sweep,
      process, audit and error envelope
- [X] T009 `backend/app/api/sources.py`: POST → 202, GET status, POST cancel; keep step-up and the
      422 SOAP / 409 AI-off / 429 ceiling guards
- [X] T010 `backend/app/worker.py`: `take_structure_jobs`, pool submission, startup sweep
- [X] T011 `structure_ai.generate(..., cancel=)` and cancellation checks in scan/enrich
- [X] T012 Tests: 202 + one active job, queued cancel, provider timeout, dropped/problems

## Phase 3 — Google Sheets scan (FR-5)

- [X] T013 `backend/app/sources/connectors/sheets.py`: per-thread service with `httplib2` timeout,
      `max_connections` workers, per-tab error table, empty tab table
- [X] T014 Deterministic header names (`columna_1`, `nombre_2`) and the tab note
      «Encabezados vacíos o repetidos en la fila N»
- [X] T015 Currency text → `text` + `parece_monto` (no cell value kept)
- [X] T016 `structure_scan.scan(..., cancel=)` and sheets-specific cancel callback
- [X] T017 Tests: names/notes, empty/broken tabs, currency hint, concurrency limit

## Phase 4 — AI batching (FR-5)

- [X] T018 `structure_ai.chunks`: sheet batches ≤ 8, empty tabs omitted, `MAX_CHUNKS=40`
- [X] T019 `_guard_table`: `ai_structure_ceiling` only for a single tab over the ceiling
- [X] T020 Tests: 30 tabs batched, empty omitted, single-tab ceiling

## Phase 5 — frontend (FR-2/FR-3/FR-6)

- [X] T021 `frontend/src/api/types.ts`: hints/notes/empty on scans, `GenerationJob`/`State`/`Error`
- [X] T022 `frontend/src/api/sources.ts`: 202 POST, poll, cancel; non-JSON 502/503/504 → `errors.gateway`
- [X] T023 `frontend/src/i18n/{es,en}.ts`: error sentences/actions, notes, empty tab, amount hint
- [X] T024 `SourceStructure.tsx`: poll every 2 s, cancel the job, typed `GenerationFailure`, always
      **Reintentar**, dropped/problems lists
- [X] T025 `SourceStructure.tsx`: show sheet scan tabs/notes/empty before generating, `table-fixed`
      and wrapping for 360 px
- [X] T026 Tests: poll + diff, provider message, Cloudflare 502 body, notes, 360 px

## Phase 6 — docs and gates

- [X] T027 Guide pages `otros-tipos-de-fuente.md` (es/en): «Hojas con varias filas de encabezado»
- [X] T028 Backend suite (affected files), frontend Vitest (979), TypeScript build
- [X] T029 `CHANGELOG.md` entry
