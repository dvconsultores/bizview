---
description: "Task list for Feature 077 result-based AI analysis"
---

# Tasks: Result-Based AI Analysis

**Input**: Design documents from `/specs/077-result-ai-analysis/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md)

**Tests**: Included because the plan's success criteria require context, grounding, stale,
privacy, frontend state and no-refetch tests.

**Organization**: Tasks are grouped by user story so each P1 slice is independently verifiable.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on an incomplete task)
- **[Story]**: US1–US5 from spec.md
- Every task includes an exact repository path.

## Phase 1: Setup

- [x] T001 Confirm the owner-approved defaults (text only, already-fetched result, current scope, closed structured answer, reuse 076 entitlement/audit, no migration) in specs/077-result-ai-analysis/plan.md
- [x] T002 [P] Add the prompt file backend/app/analytics/prompts/result_analysis.md declaring the supplied result the only source of truth, the evidence rules and the JSON contract
- [x] T003 [P] Add the frontend analytics folder frontend/src/analytics/ for the hook and types

## Phase 2: Foundational (Blocking)

**Purpose**: Closed contract, context builder, service orchestration and transport shared by every story.

- [x] T004 Add `ResultAnalysisItem`, `ResultAnalysis`, `AnalyzeResultIn` and `parse_analysis` with closed keys, list caps and grounding validation in backend/app/analytics/schema.py
- [x] T005 Add `POST /api/analytics/analyze` and the `AnalyzeResultIn` import in backend/app/api/analytics.py
- [x] T006 Add the ES/EN server messages `analytics.error.stale_result`, `analytics.error.invalid_result` and `analytics.error.invalid_analysis` in backend/app/i18n/es.py and backend/app/i18n/en.py
- [x] T007 Create backend/app/analytics/result_context.py with `scope_document`, `build_context`, `system_prompt`, `user_prompt`, `parse_model_output` and `empty_analysis`
- [x] T008 Implement the byte/feature budget (24 KB, 8 views, per-view item caps, `truncated` caveat) in backend/app/analytics/result_context.py
- [x] T009 Implement `analyze()` in backend/app/analytics/service.py: entitlement/rate/concurrency reuse, context resolution, selection revalidation, `data_version` stale check, payload validation, empty path, provider call, usage and audit
- [x] T010 Add `analyzeResultJson` plus the `ResultAnalysis`/`AnalyticsSelection` transport in frontend/src/api/analytics.ts and frontend/src/analytics/types.ts
- [x] T011 Add the `useAnalyze` state machine (idle/loading/answered/error, version-bound follow-up) in frontend/src/analytics/useAnalyze.ts

**Checkpoint**: Contract, context builder, endpoint, transport and hook exist.

---

## Phase 3: User Story 1 — Analyze the Current Dashboard Result (P1) 🎯 MVP

**Goal**: The reader gets a grounded plain-language summary of the visible result.

**Independent Test**: Open a populated dashboard, choose “Analizar”, and see a summary with the
active period, filters and visible values; no data request is issued.

- [x] T012 [US1] Build the KPIs and scope context (report, selection, filters, metric/dimension labels, formats, currency) in backend/app/analytics/result_context.py
- [x] T013 [US1] Add the “Analizar” report action and the `View` that hosts the panel in frontend/src/pages/ReportView.tsx
- [x] T014 [P] [US1] Test context construction, privacy exclusion and visible-view filtering in backend/tests/test_analytics_analysis.py
- [x] T015 [P] [US1] Test the summarize action, rendering and no refetch/URL mutation in frontend/tests/unit/result-analysis.test.tsx

**Checkpoint**: US1 works independently.

---

## Phase 4: User Story 2 — Explain Changes and Drivers (P1)

**Goal**: Observations/changes reference visible comparisons, contributors and trends only.

- [x] T016 [US2] Add ranking, sampled trend and table summaries plus previous/change fields to the context in backend/app/analytics/result_context.py
- [x] T017 [US2] Add the observation/change sections and evidence rendering in frontend/src/components/analytics/ResultAnalysisPanel.tsx
- [x] T018 [P] [US2] Test that the prompt/context carry labels and values but no credentials, hidden views or dialog payload in backend/tests/test_analytics_analysis.py
- [x] T019 [P] [US2] Test evidence rendering in frontend/tests/unit/result-analysis.test.tsx

**Checkpoint**: US1 + US2 work independently.

---

## Phase 5: User Story 3 — Risks, Opportunities and Recommendations (P2)

**Goal**: Evidence-backed interpretation is clearly separated from facts.

- [x] T020 [US3] Add risks/opportunities/recommendations/limitations to the closed schema and the prompt in backend/app/analytics/schema.py and backend/app/analytics/prompts/result_analysis.md
- [x] T021 [US3] Render the interpretation sections and limitations in frontend/src/components/analytics/ResultAnalysisPanel.tsx
- [x] T022 [P] [US3] Test that observations/recommendations without evidence are refused in backend/tests/test_analytics_analysis.py
- [x] T023 [P] [US3] Test limitations rendering in frontend/tests/unit/result-analysis.test.tsx

**Checkpoint**: US1–US3 work independently.

---

## Phase 6: User Story 4 — Follow-Up Questions (P2)

**Goal**: Follow-ups stay bound to the same fetched result and scope.

- [x] T024 [US4] Pass `question` and `previous_analysis` through the prompt in backend/app/analytics/result_context.py and backend/app/analytics/service.py
- [x] T025 [US4] Add the follow-up form and reuse the same result/version in frontend/src/components/analytics/ResultAnalysisPanel.tsx and frontend/src/analytics/useAnalyze.ts
- [x] T026 [P] [US4] Test follow-up version binding and stale refusal in backend/tests/test_analytics_analysis.py
- [x] T027 [P] [US4] Test follow-up submission and the stale-result state in frontend/tests/unit/result-analysis.test.tsx

**Checkpoint**: US1–US4 work independently.

---

## Phase 7: User Story 5 — Share or Reuse an Executive Summary (P3)

**Goal**: A readable, copyable summary with scope and evidence.

- [x] T028 [US5] Add the human-readable copy text (scope, summary, sections, evidence, limitations) in frontend/src/components/analytics/ResultAnalysisPanel.tsx
- [x] T029 [US5] Add the empty/insufficient-data server answer in backend/app/analytics/result_context.py and the panel state in frontend/src/components/analytics/ResultAnalysisPanel.tsx
- [x] T030 [P] [US5] Test copyable output and empty-result disclosure in frontend/tests/unit/result-analysis.test.tsx and backend/tests/test_analytics_analysis.py

**Checkpoint**: all five stories are independently functional.

---

## Phase 8: Edge Cases and Cross-Cutting

- [x] T031 Handle stale (`stale_result`), invalid payload (`invalid_result`), malformed model output (`invalid_analysis`), provider failure (`model_unavailable`) and empty results in backend/app/analytics/service.py
- [x] T032 Disclose partial/truncated results via caveats and the `KPI/ranking/trend/table` truncation flags in backend/app/analytics/result_context.py
- [x] T033 Add the loading, error and retry states in frontend/src/components/analytics/ResultAnalysisPanel.tsx
- [x] T034 [P] Add stale, provider-unavailable, empty, partial, byte-budget and unsupported-question tests in backend/tests/test_analytics_analysis.py
- [x] T035 [P] Add loading, stale, no-refetch and no-URL-mutation tests in frontend/tests/unit/result-analysis.test.tsx
- [x] T036 Confirm the feature imports no capture/ASR/TTS/command module and no dashboard fetch path, and add no migration
- [ ] T037 Run the backend suite (blocked: `DATABASE_URL_BI` unreachable — both runs failed at `tests/conftest.py:155` (`database` fixture → `outside_snapshot`) before any test ran: 2026-12-06 `psycopg.OperationalError: … could not receive data from server: Connection timed out`; 2026-12-07 `psycopg.OperationalError: … server closed the connection unexpectedly` — latest run: 35 collected, 35 errors at setup, zero test bodies ran after the pure tests moved offline); rerun `cd backend && ../.venv/bin/python -m pytest tests/test_analytics_analysis.py tests/test_analytics_api.py` when it is reachable
- [x] T038 Run backend ruff/vulture, frontend `tsc --noEmit`, `--noUnusedLocals`, `npm run build`, `check:compat`, the repository gates and the targeted result-analysis Vitest (2026-12-07: all static checks and gates pass; targeted `tests/unit/result-analysis.test.tsx` 8/8 pass)
- [ ] T048 Verify the full Vitest suite is green (2026-12-07 run: 999 pass with 2 unrelated pre-existing failures in `tests/unit/guide-drift.test.ts` and `tests/unit/app-shell-phone.test.tsx`; the full suite is not fully green, but neither failure is a feature-077 regression)

---

## Phase 9: Evaluation and Governance

**Status: unmeasured (infrastructure ready).** As of 2026-12-07 no live measurement exists: `.env` sets `AI_PROVIDER=anthropic` with no API key present, and `DATABASE_URL_BI` is unreachable — `cd backend && ../.venv/bin/python -m pytest tests/test_analytics_analysis.py tests/test_analytics_api.py` fails at `tests/conftest.py:155` with `psycopg.OperationalError: connection failed: … port 5432 failed: server closed the connection unexpectedly` (35 errors, zero test bodies ran after pure tests moved offline). The fixture set, offline scorers and SC-004 benchmark now exist; only live runs are pending.

- [ ] T039 Obtain owner approval for a constitution clarification naming read-only result analysis of an approved report result under Principle VIII (C1; no constitution edit without explicit approval — pending the exact reply `approve constitution amendment`)
- [ ] T040 [P] Run the SC-001 scope/value accuracy evaluation (≥90%) using the fixtures and scorer in backend/tests/test_result_analysis_eval.py (infrastructure complete; live provider run still unmeasured)
- [ ] T041 [P] Run the SC-002 evidence-traceability evaluation (≥95%) using the fixtures and scorer in backend/tests/test_result_analysis_eval.py (infrastructure complete; live provider run still unmeasured)
- [ ] T042 [P] Run the SC-003 unsupported-question evaluation (≥90%) using the fixtures and scorer in backend/tests/test_result_analysis_eval.py (infrastructure complete; live provider run still unmeasured)
- [ ] T043 [P] Add the SC-004 latency run (N ≥ 40, nearest-rank p95 ≤ 10 s) and record provider/model/installation (harness exists at backend/scripts/bench_analysis_latency.py; live run unmeasured: no provider key, database unreachable)
- [ ] T044 [P] Run the SC-005 evaluator protocol (≥5 evaluators × ≥10 analyses, ≥80%) post-launch and record the result
- [x] T045 [P] Test the mixed-currency guarantees in backend/tests/test_analytics_result_context.py (each view keeps its own currency text, fetched values are never combined; the prompt forbids arithmetic and requires preserving currency; the rendered limitation is model behaviour measured by SC-001–SC-003, not by this deterministic test)
- [x] T046 [P] Test that a zero/unavailable previous value yields no `change_pct` and keeps the visible current/previous values in backend/tests/test_analytics_result_context.py (the rendered limitation is model behaviour measured by SC-001–SC-003)
- [ ] T047 [P] Test the provider-timeout path: `503 model_unavailable`, one provider call, one `refused` audit row and the panel's manual retry (test written in backend/tests/test_analytics_analysis.py; frontend retry covered by `result-analysis.test.tsx`; execution blocked by `DATABASE_URL_BI`)
- [x] T049 [P] Move the pure context/schema/prompt tests to backend/tests/test_analytics_result_context.py marked `nodatabase`, and make the autouse `clean` fixture skip PostgreSQL for that marker (14 offline tests pass with `DATABASE_URL_BI` unreachable; DB-backed tests unchanged)
- [x] T050 [P] Add the SC-001/SC-002/SC-003 fixtures under backend/tests/fixtures/analysis_eval/ and the offline scorers in backend/tests/test_result_analysis_eval.py (fixture format and scorer validated with synthetic responses; live model measurement still pending T040–T042)
- [x] T051 [P] Add the SC-004 benchmark harness backend/scripts/bench_analysis_latency.py (nearest-rank p95, N ≥ 40, `--dry-run` validated; a live run needs a provider key and a running installation)

---

## Dependencies & Execution Order

- **Setup → Foundational → US1 → US2 → US3 → US4 → US5**, each story validating its checkpoint.
- T007–T009 depend on T004/T006; T010–T011 depend on T004.
- US1 (T012) is the first consumer of T007; US2 (T016) extends it; US3/US4 add schema/prompt fields.
- Tests are written alongside their story and are run at the checkpoint.
- Phase 9 runs after the stories: T039 is governance; T040–T044 need a provider and database;
  T045/T046 are deterministic and done; T047 is written but blocked by the database.
- T049–T051 are complete infrastructure tasks: the offline tests, fixture/scorer set and latency
  harness exist, but no SC-001–SC-004 target has been measured.

## Notes

- The normative constraints are the spec's FR-002, FR-004, FR-016, FR-017 and FR-018; see plan.md.
- T037 is the only story-phase task outstanding and is blocked by the external test database being
  down, not by the implementation.
- T048 tracks the full Vitest suite separately: it is not fully green because of two pre-existing
  failures unrelated to feature 077.
- Pure backend tests now run offline (`-m nodatabase`): `pytest tests/test_analytics_result_context.py
  tests/test_result_analysis_eval.py` passes with `DATABASE_URL_BI` unreachable.
- SC-005 is an accepted post-launch measurement and does not block the technical merge; SC-001–SC-004
  stay pre-merge gates and are unmeasured (see plan.md's Evaluation Plan).
