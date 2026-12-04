---

description: "Task list for safe table views and resilient dashboard rendering"
---

# Tasks: Safe table views and resilient dashboard rendering

**Input**: Design documents from `/specs/075-view-table-donut-error/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, quickstart.md

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Establish the diagnostic and test baseline without changing production behavior.

- [ ] T001 Configure the diagnostic Vite build to emit source maps in `frontend/vite.config.ts` and document the exact reproduction command in `specs/075-view-table-donut-error/quickstart.md`
- [ ] T002 [P] Add the issue-075 deterministic ranking-plus-month-trend fixture shape and freshness metadata notes to `frontend/tests/unit/fixtures/issue-075.ts`
- [ ] T003 [P] Add the issue-075 root-cause reproduction test scaffold, including the expected source-mapped call/value record, in `frontend/tests/unit/issue-075-reproduction.test.ts`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Define safe date parsing and shared localized recovery behavior before story-specific integration.

- [ ] T004 [P] Add shared safe date/month-bucket parsing utilities and `—` fallback contracts in `frontend/src/lib/dateValues.ts`
- [ ] T005 [P] Add Spanish and English recovery strings, retry labels, technical-detail labels, and Inicio route label in `frontend/src/i18n/es.ts` and `frontend/src/i18n/en.ts`
- [ ] T006 [P] Add a reusable React error boundary with retry/reset and collapsed technical detail in `frontend/src/components/ErrorBoundary.tsx`
- [ ] T007 Add foundational unit coverage for the shared date parser and recovery boundary in `frontend/tests/unit/date-values.test.ts` and `frontend/tests/unit/error-boundary.test.tsx`

**Checkpoint**: Safe parsing and local recovery primitives are available; user-story implementation can proceed.

---

## Phase 3: User Story 1 - Open every card as a table (Priority: P1) 🎯 MVP

**Goal**: Correct the table-model ownership defect and preserve rows, totals, shares, and responsive table behavior for every affected card.

**Independent Test**: Run the issue-075 fixture through `viewDataTable`, open every table action in the dashboard/table-dialog test harness, and verify no exception plus matching rows/totals/percentages at 360 px.

### Tests for User Story 1

- [ ] T008 [P] [US1] Add regression tests proving ranking models do not inherit a month-grain trend series and KPI-owned series retain their explicit grain in `frontend/tests/unit/data-table-issue-075.test.ts`
- [ ] T009 [P] [US1] Add table-dialog regression coverage for donut, month-grain bar, category bar, gauge, index, KPI, and table cards in `frontend/tests/unit/card-dialog-issue-075.test.tsx`
- [ ] T010 [P] [US1] Add 360 px Playwright coverage for opening all issue-075 card tables and checking rows/totals/percentage columns in `frontend/tests/e2e/issue-075-table-dialog.spec.ts`

### Implementation for User Story 1

- [ ] T011 [US1] Correct the upstream table/model ownership and grain propagation in `frontend/src/lib/dataTable.ts` so ranking/table values never reach a trend bucket formatter and only explicit KPI trend series are nested
- [ ] T012 [US1] Harden bucket-column display and CSV/table formatting paths in `frontend/src/lib/dataTable.ts` and `frontend/src/lib/csv.ts` while preserving card values, totals, and shares
- [ ] T013 [US1] Wrap each dashboard card content/actions in a local retryable boundary in `frontend/src/components/report/LayoutRenderer.tsx` without changing unaffected card navigation or actions
- [ ] T014 [US1] Wrap standalone and maximized **Ver como tabla** dialog content in a local retryable boundary in `frontend/src/pages/ReportView.tsx` and `frontend/src/components/report/CardDialog.tsx`

**Checkpoint**: All issue-075 cards open their tables independently, preserve their data, and contain local render errors.

---

## Phase 4: User Story 2 - Keep invalid dates and source metadata safe (Priority: P1)

**Goal**: Make every date formatter and related export/relative-time path total over null, empty, month-bucket, malformed, and valid inputs.

**Independent Test**: Run the required five-value matrix against every date helper in Spanish and English, then run a Sheets-full freshness fixture with a missing current month.

### Tests for User Story 2

- [ ] T015 [P] [US2] Expand date formatter tests for `formatBucket`, `formatIsoDate`, `formatRange`, `formatDateTime`, `formatDate`, relative time, and CSV/export paths with null, empty, `2026-11`, `abc`, and valid dates in `frontend/tests/unit/numbers.test.ts`, `frontend/tests/unit/format.test.ts`, `frontend/tests/unit/relative-time.test.ts`, and `frontend/tests/unit/csv.test.ts`
- [ ] T016 [P] [US2] Add a freshness/month-boundary regression fixture and test for full Sheets data responses in `frontend/tests/unit/direct-freshness.test.tsx` and `frontend/tests/unit/issue-075-reproduction.test.ts`

### Implementation for User Story 2

- [ ] T017 [US2] Implement validated ISO/date-time/month-bucket parsing and non-throwing `formatIsoDate`, `formatBucket`, and `formatRange` in `frontend/src/lib/numbers.ts` using `frontend/src/lib/dateValues.ts`
- [ ] T018 [US2] Implement non-throwing `formatDateTime` and `formatDate` with timezone fallback only after validating the parsed instant in `frontend/src/lib/format.ts`
- [ ] T019 [US2] Implement invalid-input fallback for relative time and any date-valued CSV serialization/export path in `frontend/src/lib/relativeTime.ts` and `frontend/src/lib/csv.ts`
- [ ] T020 [US2] Record the confirmed source-map call, received value, Sheets `freshness.updated_at`, and root cause in `specs/075-view-table-donut-error/research.md`

**Checkpoint**: All date-like helpers are total and the confirmed production/fixture root cause is documented.

---

## Phase 5: User Story 3 - Isolate rendering failures and recover (Priority: P1)

**Goal**: Ensure card, dialog, and routed-page failures show localized recovery states instead of blanking the dashboard.

**Independent Test**: Force one card failure, one table-dialog failure, and one routed-page failure; verify each narrower boundary recovers locally and Inicio remains available.

### Tests for User Story 3

- [ ] T021 [P] [US3] Add card-boundary tests that force one component render error while sibling cards, filters, and navigation remain rendered in `frontend/tests/unit/render-errors.test.tsx`
- [ ] T022 [P] [US3] Add table-dialog boundary tests for retry, close, technical details, Spanish/English strings, and 360 px action fit in `frontend/tests/unit/card-dialog-error.test.tsx`
- [ ] T023 [P] [US3] Add routed-page boundary tests with a forced route error and Inicio navigation in `frontend/tests/unit/app-error-boundary.test.tsx`
- [ ] T024 [P] [US3] Add end-to-end recovery coverage for card/dialog/page failures at mobile width in `frontend/tests/e2e/issue-075-error-boundaries.spec.ts`

### Implementation for User Story 3

- [ ] T025 [US3] Integrate the shared boundary recovery UI into card/dialog contexts with `No se pudo mostrar este contenido.`, `Reintentar`, collapsible technical detail, and English twins in `frontend/src/components/ErrorBoundary.tsx`, `frontend/src/components/report/LayoutRenderer.tsx`, `frontend/src/pages/ReportView.tsx`, and `frontend/src/components/report/CardDialog.tsx`
- [ ] T026 [US3] Add the final routed-page boundary around the route tree with an Inicio action in `frontend/src/App.tsx` and `frontend/src/components/ErrorBoundary.tsx`
- [ ] T027 [US3] Verify card/dialog retry state reset does not disable unaffected filters/navigation and preserves mobile-first styling at 360 px in `frontend/src/components/ErrorBoundary.tsx` and `frontend/src/index.css` only if existing utility composition requires adjustment

**Checkpoint**: No render exception can blank the dashboard or routed page; local recovery remains actionable.

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Validate the complete feature and keep documentation/task status accurate.

- [ ] T028 [P] Run focused unit suites for numbers, formatters, data-table, render errors, and app boundaries from `frontend/`
- [ ] T029 [P] Run the issue-075 Playwright suites at desktop and 360 px widths from `frontend/`
- [ ] T030 Run `pnpm build` with source maps and `pnpm test` from `frontend/`; investigate and fix any failures before completion
- [ ] T031 Update `specs/075-view-table-donut-error/quickstart.md` with actual commands/results and mark all completed tasks `[X]`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies; diagnostic fixture/scaffold can be prepared immediately.
- **Foundational (Phase 2)**: Depends on setup; blocks story implementation because all stories share parser and boundary primitives.
- **User Stories (Phases 3–5)**: Depend on Phase 2. US1 and US2 can develop in parallel after primitives, but US3 integrates the boundary into the card/dialog/page compositions after the shared boundary exists.
- **Polish (Phase 6)**: Depends on all story tasks and root-cause documentation.

### User Story Dependencies

- **US1 (P1)**: Depends on T004–T007; independent after foundational primitives.
- **US2 (P1)**: Depends on T004–T007; independent after foundational primitives.
- **US3 (P1)**: Depends on T005–T007 and uses the table/dialog integration from US1.

### Parallel Opportunities

- T002–T003 can run in parallel.
- T004–T006 can run in parallel; T007 follows them.
- T008–T010 are parallel test authoring tasks.
- T015–T016 are parallel test authoring tasks.
- T021–T024 are parallel test authoring tasks.
- After Phase 2, US1 and US2 can be implemented in parallel if file ownership is coordinated; T013–T014 and T025–T027 must be serialized where they touch the same composition files.

## Parallel Example: User Story 1

```text
Task T008: data-table ownership regression tests
Task T009: table-dialog regression tests
Task T010: 360 px Playwright table tests
# Then sequentially implement T011 → T012 → T013 → T014.
```

## Implementation Strategy

### MVP First (US1 + required safety foundation)

1. Complete T001–T007.
2. Complete US1 table-model/dialog work and its tests.
3. Complete US2 formatter hardening because it is required to prevent recurrence.
4. Validate the issue-075 fixture and production reproduction before broad boundary polish.

### Incremental Delivery

1. Safe parser and boundary primitives.
2. Correct table ownership and date formatting.
3. Card and dialog containment.
4. Routed-page last-net boundary.
5. Full desktop/mobile regression validation and documentation.

## Notes

- Every task has a checkbox, sequential ID, required `[P]` marker only where parallel work is safe, story labels in story phases, and concrete file paths.
- The confirmed root cause must replace the current candidate wording in `research.md` before implementation is considered complete.
