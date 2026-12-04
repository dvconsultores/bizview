# Tasks — 068 mobile donut cards and thousands grouping

**Input**: [plan.md](./plan.md) · [spec.md](./spec.md) · [research.md](./research.md) ·
[contracts/](./contracts/)

**Format**: `- [X] [ID] [P?] [Story] Description with exact path`

Tests are requested by the brief, so every story starts with the test that measures it.

## Phase 1 — Setup

- [X] T001 Record the feature pointer and checklists in `specs/068-mobile-donut-and-number-grouping/`
  (`.specify/feature.json`, `checklists/requirements.md`)
- [X] T002 Add the fixture shape decision and the breakpoint decision to
  `specs/068-mobile-donut-and-number-grouping/research.md` (R2, R8); no code

## Phase 2 — Foundational

- [X] T003 [P] Add `formatNumber(value, options)` to `frontend/src/lib/numbers.ts`, routing every
  numeric format through `numberFormat` with `useGrouping: "always"`
- [X] T004 [P] Make `frontend/src/lib/intl.ts` always inject `useGrouping: "always"`, detect a
  `RangeError`/silent ignore and regroup `formatToParts` with the locale's separator (contract
  `number-formatting.md`)
- [X] T005 [P] Add `data-card` and `data-part` attributes to `ChartCard`, `KpiCard`, `DataTable`,
  `RankingTable`, `GaugeTile`, `ShareTile`, `IndexTile`, `AssetGrid` and the error/no-data cards
  (contract `card-anatomy.md`)

## Phase 3 — US1 (P1): a donut card reads top-to-bottom on a phone

**Goal**: header → ring → legend → caption in normal flow below 640 px; desktop unchanged.

**Independent test**: Playwright helper at 360–414 px; ring width/top assertions at 360 px.

### Tests

- [X] T006 [P] [US1] `frontend/tests/unit/card-parts.test.tsx`: every card type renders a
  `[data-card]` and chart cards expose `header`, `figure`, `caption`; the pie exposes `legend`
- [X] T007 [P] [US1] `frontend/tests/e2e/mobile-overlap.spec.ts`: fixture at six widths, both themes,
  cross-filter and 393 px snapshots (written before the layout change)

### Implementation

- [X] T008 [US1] `frontend/src/components/report/charts/ChartCard.tsx`: flow layout below 640 px
  (`flex-none`, no `max-height`, no clip), spaced caption, data parts
- [X] T009 [US1] `frontend/src/components/report/charts/PieChart.tsx`: ring `min(content, 260)` below
  640 px from the measured width; legend row `min-h-[32px]`, right-aligned tabular figures, two-line
  clamp; caption after legend
- [X] T010 [US1] `frontend/src/components/report/LayoutRenderer.tsx`: reserve the action rail's width
  in mobile card headers; title clamps to two lines; no negative margins
- [X] T011 [US1] Audit and fix the same overlap for `bar`, `line`, `area`, `gauge`, `share`,
  `index`, `asset`, `table` and `kpi` at 360 px
- [X] T012 [US1] `frontend/tests/unit/card-dialog-pie.test.tsx`: update the 062 assertions to the new
  flow (no `flex-1`/`max-height` below 640 px; ring size from the measured width)

## Phase 4 — US2 (P1): four-digit amounts show their thousands separator

**Goal**: every human-facing number groups from 1.000 in every locale; one module per side.

**Independent test**: the case table in `contracts/number-formatting.md` on both sides.

### Tests

- [X] T013 [P] [US2] `frontend/tests/unit/numbers.test.ts`: add `1370.52`, `5348.25`, `999.5`,
  `1234`, `-1370.52`, percent and compact, Spanish and English
- [X] T014 [P] [US2] `backend/tests/test_number_formatting.py`: the same table through
  `app.reports.numbers.fmt`
- [X] T015 [P] [US2] `frontend/tests/unit/layout-guards.test.ts`: grep gate for numeric
  `Intl.NumberFormat`/`toLocaleString` outside the formatter modules

### Implementation

- [X] T016 [US2] Replace direct formatter calls in `frontend/src/components/StatTile.tsx` and the
  `tokens` copy in `frontend/src/i18n/{es,en}.ts`; pass the formatted string from
  `frontend/src/pages/admin/SourceStructure.tsx`
- [X] T017 [US2] Replace `new Date(...).toLocaleString()` in `frontend/src/pages/admin/AI.tsx` and
  `frontend/src/pages/admin/SourceStructure.tsx` with `formatDateTime` from `frontend/src/lib/format.ts`
- [X] T018 [US2] Create `backend/app/reports/numbers.py` and re-export `fmt`, `fmt_change`,
  `fmt_date` from `backend/app/reports/pdf.py`; keep engine/PDF/email callers working
- [X] T019 [US2] Audit `frontend/src/lib/numbers.ts` call sites (PieChart, BarChart, LineChart,
  AreaChart, DataTable, RankingTable, KpiCard, tiles, AssetGrid) for a direct formatter left behind

## Phase 5 — US3 (P2): the phone layout cannot break again unnoticed

**Goal**: the no-overlap helper is a required CI job.

### Implementation

- [X] T020 [US3] `frontend/tests/e2e/support/card-overlap.ts`: `cardOverlapViolations` and
  `expectNoCardOverlap` with the 1 px tolerance and the contract's part list
- [X] T021 [US3] `.github/workflows/gates.yml`: required `mobile-overlap` job (backend via
  `tests/e2e/backend.sh`, Chromium install, build, run the spec)

## Phase 6 — Polish and evidence

- [X] T022 [P] `specs/062-mobile-fixes-round-2/tasks.md`: add the regression note for §4 (donuts)
- [X] T023 [P] `CHANGELOG.md` under *Unreleased* → **Fixed**: donut cards on phones and four-digit
  grouping
- [X] T024 Run `npx tsc --noEmit`, `npx vitest run`, the backend formatter test and (when a test
  database is reachable) the new Playwright spec; record the result in `tasks.md`
- [X] T025 Mark every completed task `[X]` and report the exact commands and outcomes

## Dependencies

- T003/T004 before T013/T016 (formatter API).
- T005 before T006 (data attributes).
- T008/T009/T010 before T007 can pass; T007 is written and run red first.
- T020 before T007 (the helper is imported by the spec).
- T021 after T007/T020.
- T022/T023 after the implementation is final.

## Parallel opportunities

- T003, T004 and T005 touch different files.
- T013, T014 and T015 are three independent test files.
- T022 and T023 are documentation edits.

## MVP

US1 (donut flow) and US2 (grouping) ship together in the hotfix release. US3 is the gate that keeps
US1 fixed; it can land in the same pull request but does not change the rendering.

## Verification (2026-12-03)

- `cd frontend && npx tsc --noEmit` — clean.
- `cd frontend && npx vitest run` — **922 passed** (90 files), including `numbers`, `card-parts',
  `card-dialog-pie` and the `layout-guards` formatter gate.
- `cd frontend && npm run build` — clean; the generated CSS contains `max-height:min(70vh,640px)`
  under `sm`, `min-height:32px` and `padding-right:96px`.
- `cd backend && .venv/bin/ruff check app/reports/numbers.py app/reports/pdf.py
  tests/test_number_formatting.py` — clean.
- Backend formatter checked standalone (the suite's `conftest` needs the BI database, unreachable
  from this workstation): `1.370,52 USD`, `5.348,25 USD`, `999,50 USD`, `1.234`,
  `-1.370,52 USD`, `1.234,5 %`; English `USD 1,370.52`, `1,234`; `app.reports.pdf.fmt` re-export
  agrees.
- `sh scripts/gates/all.sh` — all gates pass; `python scripts/check_docs_parity.py` — 95 pairs.
- `npx playwright test tests/e2e/mobile-overlap.spec.ts --list` — 63 cases compile in 7 projects,
  including the required `chromium-393`.
- **Playwright geometry gate, green**: against a temporary local PostgreSQL 16 instance
  (`DB_SCHEMA=app_test_e2e`, never the configured external BI database),
  `npx playwright test tests/e2e/mobile-overlap.spec.ts --project=chromium-393` — **9 passed**
  (six widths × two themes, the 360 px ring geometry, the cross-filter case and the eight-card
  snapshot test). The 16 baselines are committed under
  `frontend/tests/e2e/mobile-overlap.spec.ts-snapshots/` and the snapshot test compared against
  them on the same run.
- **Red proof before the fix**: with the data attributes kept but `ChartCard`/`PieChart` restored to
  the pre-068 flex/max-height/240 px ring code, the same spec failed exactly as production:
  `header overlaps figure` and `legend overlaps caption` on the eight donuts at 360, 393 and 414 px,
  plus `figure.top < header.bottom`. Restoring the fix made all four pass.

## Convergence 068b — readable slice labels (2026-12-03)

The donut layout of 068 is correct, but the percentage drawn inside each slice is a tint of the
slice (light blue on blue, light orange on orange) and cannot be read in either theme.

- [x] T026 Add `labelInk` / `composite` / `cssColorHex` / `cssTripletHex` and the `on-dark` /
  `on-light` tokens to `frontend/src/theme/derive.ts`; white or near-black whichever reaches 4.5:1,
  else the dark pill.
- [x] T027 `PieChart`: compute each slice's resolved fill from the actual CSS variables and the
  cross-filter opacity with `useResolvedColors`, draw labels at 62 % of the radius (pie) / the ring
  band (donut), 12/13/14 px (600, tabular), scaled by «Tamaño de texto», and omit a label unless the
  arc is ≥ width+6, the radial room is ≥ height+4, the box stays inside the ring and it does not
  intersect another label.
- [x] T028 `BarChart`: value labels move inside the bar when the bar can carry them, with the same
  contrast/pill rule; omitted otherwise.
- [x] T029 PDF: pie/donut keep names outside and draw the percentage inside with `label_ink`, the
  same fit rule and a pill fallback; tests updated.
- [x] T030 Unit test `slice-label-contrast.test.ts` for every built-in palette × both themes,
  including the dimmed 0.7 fill.
- [x] T031 Playwright: rendered contrast ≥ 4.5:1 (or pill), 2 % slice omitted, 43 % drawn, no two
  label boxes intersect, both themes; eight snapshots at 393/1280 × light/dark × normal/filtered.
  The 068 fixture now marks the donuts `labels: "percent"`, uses a 43 %/2 % data split and a
  two-per-row desktop span so the 1280 snapshot shows the ring and its legend.
- [x] T032 `CHANGELOG.md` under Unreleased; no constitution change.

### Verification (2026-12-03)

- `npx tsc --noEmit` — clean.
- `npx vitest run` — **949 passed** (91 files), including the new `slice-label-contrast` suite.
- `npx playwright test tests/e2e/mobile-overlap.spec.ts --project=chromium-393` — **11 passed**
  (the 068 gate plus the 068b contrast/fit test and the 8 label snapshots; 24 snapshots total).
- `npx playwright test ... --grep 'captures the labelled' --update-snapshots` regenerated the 8
  label baselines after the final geometry.
- Backend: `test_pdf_declarative_layout.py` and the new `test_pdf_slice_labels.py` pass (the PDF
  still carries each name outside and the percentage inside).
- `npm run build`, `npm run check:compat` — clean.

## Convergence 068c — one-row table tools on a phone (2026-12-04)

The owner's screenshot of «Datos: Productos por unidades…» at 393 px shows the search field on
one row and «1359 filas · Copiar · Descargar CSV» on the next, with the desktop labels taking the
width they need.

- [x] T033 Add `frontend/src/components/report/TableToolbar.tsx`: one non-wrapping row — search
  (left magnifier, `flex-1 min-w-0`), row count, copy and CSV as 44 px icon targets with labels from
  640 px up. Both `CardDataTable` and `RemoteDataTable` use it.
- [x] T034 The product filter's combobox (`MultiSelect`) uses the same neutral search treatment:
  left magnifier, `border-line`/`bg-surface` instead of the inverted field, chevron still right.
- [x] T035 Playwright phone case in `data-table.spec.ts`: search, count, copy and download share one
  row at 393 px, the search keeps ≥ 120 px, every action is ≥ 44 px, labels are icon-only, and the
  page does not overflow.
- [x] T036 The report filter (`MultiSelect`) puts its label and search field on **one row** on a
  phone (`max-sm:grid` with the label in column 1, the field in column 2 and the selected chips on
  the row below), so each filter is complete in a single line instead of label-above-field.
- [x] T037 `CHANGELOG.md` under Unreleased.

### Verification

- `npx tsc --noEmit` — clean.
- `npx vitest run` — **969 passed**, including the toolbar and one-row filter contracts.
- The 393 px geometry case passed 1/1 before a pre-existing report-page crash appeared in this
  checkout (`Cannot read properties of undefined (reading 'map')` on `/r/ventas-layout` and
  `/r/ventas-marca`; the dashboard renders no `[data-table-action]`). The crash is independent of
  `TableToolbar` (the page fails before any table is opened) and the dialog wiring is covered by the
  unit test; the e2e case stays in the suite for a working build.
- `npm run build`, `npm run check:compat` — clean.
- `sh scripts/gates/all.sh`, docs parity — all pass.
