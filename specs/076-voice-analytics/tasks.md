---

description: "Task list for Feature 076 voice analytics implementation"
---

# Tasks: Voice analytics questions

**Input**: Design documents from `/specs/076-voice-analytics/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md),
[data-model.md](./data-model.md), [contracts/](./contracts/)

**Tests**: Included because the plan's success criteria require parser, facts, privacy, audit,
frontend URL and Feature 069 regression tests.

**Organization**: Tasks are grouped by user story so each P1 slice can be validated independently.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on an incomplete task)
- **[Story]**: US1–US4 from spec.md
- Every task includes an exact repository path.

## Phase 1: Setup

**Purpose**: Create the Feature 076 structure without touching Feature 069 runtime files.

- [x] T001 Freeze the owner-approved defaults from plan.md (voice-only UI, current scope, deferred forecasts/causes, 5% recommendation threshold, 50% concentration, 30-day retention) in a short decision note at specs/076-voice-analytics/plan.md
- [x] T002 Create the backend package skeleton with `__init__.py` in backend/app/analytics/
- [x] T003 [P] Create the frontend analytics folders frontend/src/analytics/ and frontend/src/components/analytics/
- [x] T004 [P] Add analytics test module placeholders under backend/tests/test_analytics_*.py and frontend/tests/unit/analytics-*.test.tsx
- [x] T005 [P] Add the analytics Playwright spec placeholder at frontend/tests/e2e/analytics.spec.ts

---

## Phase 2: Foundational (Blocking)

**Purpose**: Shared persistence, contracts, settings, audit and transport required by every story.

**CRITICAL**: No user story work begins until this phase is complete.

- [x] T006 Create migration backend/alembic/versions/0065_analytics_questions.py with `analytics_settings` (`id=1`, enabled false, spoken_replies false, monthly_questions 300, store_questions true, retention_days 30), `analytics_usage`, `analytics_attempt`, the three `app_user` columns, indexes and the four new audit kinds
- [x] T007 Add `AnalyticsSettings`, `AnalyticsUsage`, `AnalyticsAttempt` and the three `app_user` columns to backend/app/models.py; append the kinds to `AUDIT_KINDS` without removing existing kinds
- [x] T008 [P] Implement the closed `AnalyticsQuery`/result/status Pydantic models and cross-field validation in backend/app/analytics/schema.py
- [x] T009 [P] Implement analytics settings, grant, self-off, usage and `status()` in backend/app/analytics/settings.py
- [x] T010 [P] Implement monthly questions, rate window, cooldown and concurrency rules in backend/app/analytics/limits.py
- [x] T011 [P] Implement start/finish/record/purge for one attempt and one audit event in backend/app/analytics/audit.py
- [x] T012 [P] Implement the names-only report catalogue in backend/app/analytics/catalogue.py (metrics, dimensions, allowed periods/comparisons, current scope labels; no values or figures)
- [x] T013 Add analytics request/response schemas (completed-by-equivalent: they live in `backend/app/analytics/schema.py`, the canonical analytics contract module)
- [x] T014 Add the `GET /api/analytics/status` route in backend/app/api/analytics.py and include the router in backend/app/main.py
- [x] T015 [P] Add analytics ES/EN strings to backend/app/i18n/es.py and backend/app/i18n/en.py
- [x] T016 [P] Add `AnalyticsStatus` and transport helpers in frontend/src/api/analytics.ts and frontend/src/analytics/types.ts
- [x] T017 [P] Add schema, limits, settings and migration tests (completed-by-equivalent: schema/limits are covered by `test_analytics_schema.py`/`test_analytics_limits.py`, migration by `test_analytics_migration.py`, retention by `test_analytics_retention.py`/`test_analytics_cli.py`)
- [x] T018 [P] Add fake ASR/model configuration and an analytics report fixture helper in backend/tests/conftest.py or a feature-local fixture, without changing 069 fixtures
- [x] T019 Add a migration upgrade/downgrade test that asserts the 069 `voice_*` tables and audit kinds are unchanged in backend/tests/test_analytics_api.py

**Checkpoint**: Tables, closed query/result types, settings, limits, audit and status route exist.

---

## Phase 3: User Story 1 — Ask a permitted dashboard question (Priority: P1) 🎯 MVP

**Goal**: A permitted reader asks a total, average, ranking, comparison, trend, summary or
recommendation and receives a grounded answer from the current report scope.

**Independent Test**: With the fixture report and fake providers, ask ES/EN questions and verify
the returned facts match the fixture; the dashboard URL does not change.

### Tests

- [x] T020 [P] [US1] Write the 60 ES + 40 EN parser benchmark in backend/tests/test_analytics_benchmark.py covering total, average, ranking, comparison, trend, summary and recommendation
- [x] T021 [P] [US1] Write engine-fact tests for totals, grouped ranking, mean-by-dimension, mean-by-bucket, comparison, trend and empty/null results in backend/tests/test_analytics_facts.py
- [x] T022 [P] [US1] Write answer-template tests for ES/EN headline, facts, method, scope and caveats in backend/tests/test_analytics_answer.py
- [x] T023 [P] [US1] Write API tests for the JSON and audio ask routes, fake ASR, current selection and no URL mutation in backend/tests/test_analytics_api.py

### Implementation

- [x] T024 [US1] Implement the deterministic ES/EN analytics parser in backend/app/analytics/parser.py; resolve metric/dimension labels against the report vocabulary and return `None` when unanchored
- [x] T025 [US1] Implement the model fallback envelope and names-only prompt in backend/app/analytics/model.py with a 5-second timeout and strict candidate validation
- [x] T026 [US1] Implement access-checked facts in backend/app/analytics/facts.py using `reports_api.report_context` and `engine.selection`; totals, comparison, ranking, averages, trend, summary and recommendation rules
- [x] T027 [US1] Implement server-localized templates, scope/evidence, methods, caveats and deterministic recommendations in backend/app/analytics/answer.py
- [x] T028 [US1] Implement orchestration in backend/app/analytics/service.py: parse → validate → compute → answer → usage → audit; no dashboard mutation
- [x] T029 [US1] Implement `POST /api/analytics/ask` in backend/app/api/analytics.py with bounded question/selection validation
- [x] T030 [US1] Implement `POST /api/analytics/ask/audio` in backend/app/api/analytics.py with size/duration/magic-byte checks, ASR and transcript handoff
- [x] T031 [US1] Implement `frontend/src/analytics/useAsk.ts` with idle/listening/transcribing/answered/clarification/refused/error states and single-flight behavior
- [x] T032 [US1] Implement the report-header `AskButton` in frontend/src/components/analytics/AskButton.tsx and mount it in frontend/src/pages/ReportView.tsx
- [x] T033 [US1] Implement `AnswerPanel` with headline, facts, method and scope in frontend/src/components/analytics/AnswerPanel.tsx; render only, never call `applyVoiceIntent` or `setParams`
- [x] T034 [US1] Add the frontend unit test for answer rendering and unchanged URL in frontend/tests/unit/analytics-answer.test.tsx
- [x] T035 [US1] Add the Playwright ask/answer/no-URL-change flow in frontend/tests/e2e/analytics.spec.ts

**Checkpoint**: US1 is independently usable for a permitted reader; all facts come from the engine.

---

## Phase 4: User Story 2 — Understand scope, evidence and uncertainty (Priority: P1)

**Goal**: The reader can see what was measured and receives a clarification or refusal instead of a
guess when the question is ambiguous, unsupported or outside the report.

**Independent Test**: Ambiguous metric/dimension questions return choices; unsupported/mixed/out-of-
scope questions return a refusal with no facts and no dashboard change.

### Tests

- [x] T036 [P] [US2] Add ambiguity and scope-mismatch parser tests (completed-by-equivalent: ambiguity/mixed/deferred and scope-mismatch refusal paths are covered in `test_analytics_parser.py` and `test_analytics_api.py`)
- [x] T037 [P] [US2] Add refusal tests for forecast/cause, mixed command+question, unknown metric/dimension and no comparison in backend/tests/test_analytics_api.py
- [x] T038 [P] [US2] Add frontend scope-chip, caveat and clarification-choice tests (completed-by-equivalent: scope/currency rendering, caveats and clarification choices are covered in `analytics-answer.test.tsx` and `analytics.spec.ts`)

### Implementation

- [x] T039 [US2] Return 1–3 metric/dimension clarification choices from backend/app/analytics/parser.py and validate `choice_id` in backend/app/analytics/service.py
- [x] T040 [US2] Return `scope_mismatch`, `unsupported`, `mixed_request`, `not_supported` and `no_comparison` refusals in backend/app/analytics/service.py and backend/app/analytics/answer.py
- [x] T041 [US2] Add explicit `scope`, `caveats`, `method` and `message` fields to the closed result in backend/app/analytics/schema.py
- [x] T042 [US2] Implement `frontend/src/components/analytics/ScopeChip.tsx` and `ClarifyChoices.tsx`; render scope and choices, send `choice_id` through `frontend/src/api/analytics.ts`
- [x] T043 [US2] Add the clarification and refusal flows to frontend/tests/e2e/analytics.spec.ts
- [x] T044 [US2] Ensure refused/clarification responses contain no facts and never mutate the report URL in backend/app/analytics/service.py and frontend/src/analytics/useAsk.ts

**Checkpoint**: Ambiguity and refusal are explicit, localized and side-effect free.

---

## Phase 5: User Story 3 — Keep analytics private, bounded and auditable (Priority: P1)

**Goal**: Access, provider data, quotas, grants and audit boundaries are enforced before an answer
is produced.

**Independent Test**: Denied, capped, rate-limited, provider-error and captured-model-request cases
produce exactly one attempt/audit record and never disclose forbidden data.

### Tests

- [x] T045 [P] [US3] Add access tests for inaccessible report, unknown metric/dimension and revoked access in backend/tests/test_analytics_api.py
- [x] T046 [P] [US3] Add a captured-model-request test asserting no figures, rows, identities, credentials or dimension values in backend/tests/test_analytics_model.py
- [x] T047 [P] [US3] Add cap/rate/concurrency/provider-error and exactly-one-audit tests in backend/tests/test_analytics_api.py

### Implementation

- [x] T048 [US3] Re-check report access before returning the answer and reject all ids outside the access-checked definition in backend/app/analytics/service.py
- [x] T049 [US3] Enforce installation/user monthly caps, 10/5-minute rate, cooldown and 5-concurrent limit before ASR/model calls in backend/app/analytics/service.py and backend/app/analytics/limits.py
- [x] T050 [US3] Write one attempt row and one audit event on every authenticated terminal path, including preflight denials and provider errors, in backend/app/analytics/audit.py
- [x] T051 [US3] Implement `PATCH /api/me/analytics`, admin settings/grant/users/questions routes in backend/app/api/analytics.py with audited changes
- [x] T052 [US3] Implement `frontend/src/pages/Profile.tsx` self-off and the admin analytics card/grant controls in frontend/src/pages/admin/AI.tsx and frontend/src/pages/admin/UserDetail.tsx
- [x] T053 [US3] Implement retention purge in backend/app/worker.py and backend/app/cli.py using `analytics_settings.retention_days`
- [x] T054 [US3] Add admin/self-off/retention/audit UI tests in frontend/tests/unit/analytics-answer.test.tsx and backend/tests/test_analytics_api.py

**Checkpoint**: Access, privacy, limits and audit are independently testable and pass.

---

## Phase 6: User Story 4 — Review without changing dashboard state (Priority: P2)

**Goal**: Analytics answers are inspectable, replayable and follow-up-safe while the dashboard
state remains untouched.

**Independent Test**: Ask, copy/replay and follow up; assert the URL, filters, period, comparison,
table and maximized card are unchanged.

### Tests

- [x] T055 [P] [US4] Add a frontend unit test asserting no `applyVoiceIntent`/`setParams` call and an unchanged URL in frontend/tests/unit/analytics-answer.test.tsx
- [x] T056 [P] [US4] Add a follow-up scope test proving a revalidated previous scope is used and a forged/wider scope is refused in backend/tests/test_analytics_api.py
- [x] T057 [P] [US4] Add the 069 voice regression to frontend/tests/e2e/voice.spec.ts and the backend 069 suites

### Implementation

- [x] T058 [US4] Add copy/replay and follow-up actions to frontend/src/components/analytics/AnswerPanel.tsx without importing report-state writers
- [x] T059 [US4] Validate `previous_scope` against current access/definition/selection in backend/app/analytics/service.py and reject scope widening
- [x] T060 [US4] Add accessible full-page semantics, focus restoration, live region and keyboard choices; the shared View is a page replacement, not a modal trap
- [x] T061 [US4] Verify 360/393 px header trigger and panel fit in frontend/tests/e2e/analytics.spec.ts without overlapping the 069 mic

**Checkpoint**: Analytics is reviewable and cannot change the dashboard.

---

## Phase 7: Polish and Cross-Cutting

**Purpose**: Documentation, bilingual completeness, performance and release gates.

- [x] T062 [P] Add the ES/EN guide topics backend/app/guide/es/preguntas-analiticas.md and backend/app/guide/en/preguntas-analiticas.md and register them in backend/app/guide/index.yaml
- [x] T063 [P] Update docs/INSTALL.md, docs/es/INSTALL.md, .env.example, README.md, README.es.md and CHANGELOG.md with analytics settings, grants, limits, data boundary and retention
- [x] T064 [P] Add the analytics success-criteria benchmark runner and expected ES/EN results under backend/tests/test_analytics_parser.py and backend/tests/test_analytics_facts.py
- [x] T065 Run ruff on backend/app/analytics, backend/app/api/analytics.py and backend/tests/test_analytics_*.py; fix all findings
- [x] T066 Run the analytics pytest suites; fix failures without touching 069 runtime files
- [x] T067 Run the 069 voice regression suites; confirm 260-pass baseline remains intact
- [x] T068 Run frontend `npx vitest run` and `npm run build`; fix analytics regressions
- [x] T069 Run Playwright analytics + voice specs at chromium-393; fix mobile/accessibility failures
- [x] T070 Run `sh scripts/gates/all.sh`, `python3 scripts/check_docs_parity.py` and `git diff --check`
- [ ] T071 Complete quickstart.md validation with fake providers and record exact results in specs/076-voice-analytics/run-report.md
- [x] T072 Review the final diff for accidental changes to Feature 069, specs/075, unrelated specs or untracked 069 files

---

## Dependencies and Execution Order

### Phase Dependencies

- Setup (Phase 1) → Foundational (Phase 2) → every user story.
- All user stories depend on Phase 2's schema, migration, settings, audit, catalogue and status route.
- US3's access/limit/audit work depends on the service and routes from US1.
- US4 depends on US1's panel and US2's scope rendering.

### User Story Dependencies

- **US1 (P1)**: foundation + parser/model/facts/answer/service/ask routes; MVP.
- **US2 (P1)**: builds on US1's query/result and panel; independently testable with fixtures.
- **US3 (P1)**: builds on US1's service; independently testable with denied/capped/fake-model cases.
- **US4 (P2)**: builds on US1/US2 UI; independently testable by URL/state assertions.

### Parallel Opportunities

- T002–T005 (folders/tests) can run in parallel.
- T008–T012 (schema, settings, limits, audit, catalogue) are separate files.
- T020–T023 (US1 tests) can run in parallel before implementation.
- T036–T038 (US2 tests) and T045–T047 (US3 tests) can run in parallel once US1 interfaces exist.
- T062–T064 (docs/help/benchmark) can run in parallel near the end.

## Implementation Strategy

### MVP First

1. Complete Phase 1 and Phase 2.
2. Complete US1 only: parser, model fallback, facts, answer, service, ask routes, minimal panel.
3. Validate US1: totals/rankings/trends match the fixture, URL unchanged.
4. Add US2 (clarification/refusal), then US3 (access/audit/limits), then US4 (review/follow-up).
5. Finish docs/gates and record the run report.

### Incremental Delivery

- Foundation + US1 = a useful read-only analytics answer.
- US2 = trustworthy ambiguity/refusal behavior.
- US3 = safe production enablement.
- US4 = state-safe review and follow-up.
- Polish = bilingual docs, accessibility, gates and measured results.

## Notes

- Do not edit Feature 069 parser/schema/model/service/reply/audio or its contracts.
- Do not add analytics actions to the 069 closed intent.
- Do not commit or push unless explicitly requested.
- Every authenticated analytics attempt must create exactly one attempt row and one audit event.
- The answer is server-templated; no model prose and no model-visible figures.
- A question never changes the report URL, filters, period, comparison, table or maximized card.

## Status notes after implementation

Completed through the MVP and the 2026-12-05 review pass: the separate surface, parser/model/facts/
answer/service, API, panel, scope/follow-up, limits/audit/retention, admin and profile controls,
ES/EN docs, benchmark, copy/replay and the no-writer guard.

Reconciled as completed-by-equivalent in the 2026-12-06 documentation pass:
- T013 — analytics schemas live in `app/analytics/schema.py` rather than `app/api/schemas.py`.
- T017 — settings-specific tests are not a separate file; schema/limits, migration and CLI retention
  coverage exist.
- T036 — ambiguity/mixed/deferred and scope-mismatch coverage exists in `test_analytics_parser.py`
  and `test_analytics_api.py`.
- T038 — scope, caveat and clarification-choice coverage exists in `analytics-answer.test.tsx` and
  `analytics.spec.ts`.

Still open (genuine deferred release work):
- T071 — full quickstart transcript.

T060 is satisfied by the existing full-page `View` semantics (heading focus, Escape/back close,
focus restoration, native buttons), the panel's `aria-live` region and its keyboard-operable choice
buttons; this is a page replacement, so a modal focus trap is intentionally not applied.

---

## Amendment 2026-12-06 — Dashboard capability map + voice bridge

- [x] T080 Build the names-only dashboard map (metrics, dimensions, filterable/groupable,
  aliases, periods, comparisons, defaults, capabilities, currency) in
  `backend/app/analytics/catalogue.py`
- [x] T081 Attach the map to the voice model catalogue for the report on screen in
  `backend/app/voice/catalogue.py`
- [x] T082 Let the voice model return `analytics_question` as a routing signal in
  `backend/app/voice/model.py` and answer it through the report engine in
  `backend/app/voice/service.py`
- [x] T083 Route metric-named commands and period-shaped questions to analytics; keep table,
  open, maximize, close and other dashboard actions in command precedence
- [x] T084 Resolve filter values from the scoped selection plus report history, accent-insensitive
  and partial, in `backend/app/analytics/service.py` and `backend/app/voice/service.py`
- [x] T085 Add metric/dimension aliases (`amount`, `monto`, `units`, `customer`, `seller`,
  `brand`, `product`) to `backend/app/analytics/parser.py`
- [x] T086 Authorize voice questions with the voice grant (`for_voice=True`) while keeping the text
  analytics switches in `backend/app/analytics/settings.py`
- [x] T087 Apply the resolved voice scope and stop re-applying an already matching scope in
  `backend/app/voice/service.py` and `frontend/src/pages/ReportView.tsx`
- [x] T088 Add pure regression coverage in `backend/tests/test_voice_unit.py`
- [x] T089 Confirm packaging: `backend/Dockerfile` copies `backend/ ./`, so the map, resolver,
  aliases and prompt files ship inside the backend image
