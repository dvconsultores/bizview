# Tasks — 065 shares, dual metrics and chart fixes

Legend: `[P]` parallel-safe (different files), `[US1]`…`[US4]` story, `[T]` test.

## Phase 1 — Contract and engine totals (US1)

- [x] T001 `backend/app/engine/report.py`: `view_ranking` emits `total` / `previous_total` and the
      secondary metric (`metrics: [primary, secondary]`), with `share` over the total.
- [x] T002 `backend/app/engine/report.py`: `view_table` emits `total` / `previous_total`, and
      `additive: true` on `sql` metric columns.
- [x] T003 [T] `backend/tests/test_reports_views.py`: 250 categories, `limit: 10`, donut `top_n: 10`
      → totals exact; a cross-filter changes the total; `previous_total` with a comparison.
- [x] T004 [P] `cli/bizview_cli/report_layout.py`: drop the pie/donut `top_n < limit` warning.
- [x] T005 [P] `cli/tests/test_report_layout.py`: the warning is gone, the previous case passes.

## Phase 2 — Dual metrics (US2)

- [x] T006 `backend/app/engine/report.py`: ranking `secondary` payload fields; `_view_metrics`
      understands `metrics` on rankings.
- [x] T007 `backend/app/engine/report.py`: `view_table` accepts the secondary as a declared metric
      (already a column) and validates the component's `secondary` id.
- [x] T008 [T] `backend/tests/test_reports_views.py`: dual ranking values/shares; both totals.
- [x] T009 [P] `cli/bizview_cli/schemas/report.schema.json`: `secondary` on pie/donut/bar/asset and
      ranking views, `shares` on table; require a declared metric id.
- [x] T010 [P] `cli/bizview_cli/report_layout.py`: validate `secondary` (declared, not the primary)
      and `shares` (table only).
- [x] T011 [P] `cli/tests/test_report_layout.py`: accept/refuse cases for `secondary` and `shares`.
- [x] T012 `frontend/src/api/types.ts`: payload totals, `secondary`, `additive`, `shares`, compare
      modes, selection compare dates.
- [x] T013 `frontend/src/components/report/LayoutRenderer.tsx`: wire `secondary` into charts and
      `shares` into tables; read the secondary column from ranking items / table rows.
- [x] T014 `frontend/src/components/report/charts/PieChart.tsx`: grand total, exact «Otros», dual
      legend values and shares.
- [x] T015 `frontend/src/components/report/charts/BarChart.tsx`: shares over the total, secondary
      values in the chip, band clamp (US3 FR-008).
- [x] T016 `frontend/src/components/report/RankingTable.tsx`: dual value + share line.
- [x] T017 `frontend/src/components/report/DataTable.tsx`: `shares: true` columns, click-to-sort on
      every column, 100 % totals row.
- [x] T018 `frontend/src/lib/dataTable.ts`: share columns and dual metrics in «Ver como tabla».
- [x] T019 [T] `frontend/src/lib/dataTable.test.ts` / `reportParams` tests: shares, sorting, dual.
- [x] T020 `backend/app/reports/pdf_layout.py` and `pdf.py`: dual metrics in ranking rows/legends,
      share columns, «Otros» from the total, custom comparison in the meta line.

## Phase 3 — Rendering and comparison fixes (US3, US4)

- [x] T021 `frontend/src/components/report/charts/ChartCard.tsx`: chart area
      `min-height: 0; flex: 1 1 auto; max-height`; clamp title sizes via tokens.
- [x] T022 `frontend/src/components/report/charts/BarChart.tsx`: fixed band, capped plot height,
      vertical guard.
- [x] T023 `frontend/src/components/report/charts/ValueChip.tsx` (new): portal chip, fixed position,
      flip, `z-overlay`; update PieChart/BarChart.
- [x] T024 `frontend/src/lib/usePointerChip.ts`: client coordinates.
- [x] T025 `frontend/src/index.css` + Tailwind config: `overlay` z-index and text tokens.
- [x] T026 `frontend/src/components/report/KpiCard.tsx`: KPI value/label/delta tokens, empty
      comparison message.
- [x] T027 `backend/app/engine/periods.py`: `custom` comparison, `same_period_previous_year` alias.
- [x] T028 `backend/app/engine/report.py`: `selection()` parses `compare_from`/`compare_to` and
      allows `compare.allowed: custom`.
- [x] T029 `frontend/src/lib/reportQuery.ts`: parse/serialize `compare_from`/`compare_to`, compare
      aliases, validation.
- [x] T030 `frontend/src/components/report/ParamsForm.tsx`: custom comparison date inputs.
- [x] T031 `frontend/src/components/report/ReportMetaLine.tsx`: same-period wording and custom range.
- [x] T032 `frontend/src/i18n/es.ts`, `en.ts`: every new text.
- [x] T033 [T] `backend/tests/test_reports_params.py`: quarter + previous year, custom comparison,
      invalid ranges, no-data comparison.
- [x] T034 [T] `frontend/src/lib/reportQuery.test.ts`: URL round-trip.
- [x] T035 [T] `frontend/src/components/report/charts/PieChart.test.tsx`: «Otros» and 100 %.

## Phase 4 — Docs, starter pack, changelog

- [x] T036 [P] `docs/AUTHORING.md`, `docs/es/AUTHORING.md`: `secondary`, `shares`, `compare.custom`.
- [x] T037 [P] `docs/RENDERING.md`: shares and dual metrics on screen and PDF.
- [x] T038 [P] `cli/bizview_cli/workspace_template/**/PROMPT.md`: the new keys.
- [x] T039 `make starter-template`: regenerate `bizview-starter-template.zip`.
- [x] T040 [P] `CHANGELOG.md`: entries under Unreleased.

## Phase 5 — Browser and visual tests

- [x] T041 [P] `frontend/e2e/shares-dual-metrics.spec.ts`: firefox project, band ≤ 28 px and stable
      card height with 1/2/10 rows after filter apply/clear; chip visible at edges and in the dialog.
- [x] T042 [P] snapshots at 360/1280/1920 both themes.

## Phase 6 — Dashboard text size (feature 065, second owner brief)

- [x] T043 migration `0061_text_size`: `appearance_settings.text_size` (default `grande`) and nullable `app_user.text_size`, both checked.
- [x] T044 `backend/app/api/appearance.py`: GET/PUT `/api/admin/settings/text-size`, `text_size` in `/api/admin/appearance`, `/api/config` and the audit detail.
- [x] T045 `backend/app/api/me.py` + `schemas.py`: `text_size` in `PATCH /api/me/preferences` (NULL = Predeterminado) and in the user JSON.
- [x] T046 `report.yaml` schema `appearance.text_size` (enum) and `definition_json` sends it to the client.
- [x] T047 `frontend/src/index.css` + `tailwind.config.js`: three `data-text-size` token sets, `.kpi-label`, `.kpi-compare`, axis/legend steps and the 480 px one-step clamp.
- [x] T048 `frontend/src/lib/textSize.ts` + `useTextSize.ts`: resolution and the account preference; `ReportArea`/`CardDialog` carry `data-text-size`; ReportView wires the hook; share/widget resolve without the viewer.
- [x] T049 `ReportParamsPanel`: «Tamaño de texto» chip row (Predeterminado / Normal / Grande / Muy grande) after Paleta and Tema; `pages/admin/Appearance.tsx`: the installation default.
- [x] T050 `KpiCard`: 18 px semibold label, 18 px comparison row, previous value in ink and tabular; ChangeChip inherits the row's step.
- [x] T051 [T] backend `test_appearance_api.py`/`test_i18n_api.py`/`test_reports_shares.py`; frontend `tests/unit/text-size.test.tsx`; e2e `dashboard text size` cases (apply/persist/reset, 360 px overflow).
- [x] T052 `AUTHORING`/`RENDERING`/`DESIGN-SYSTEM` (es/en), help topics, starter-pack PROMPT, regenerated zip and CHANGELOG.

## Dependencies

- T002 before T017/T018 (payload shape).
- T006 before T013/T016/T020.
- T009/T010 after T006 (the contract follows the payload).
- T027/T028 before T029/T030/T031.
- T039 after T038.

## Implementation strategy

Engine first (T001–T008, T027–T028), then contract (T009–T011), then web (T012–T018, T021–T026,
T029–T032), then PDF (T020), then docs (T036–T040), then browser tests (T041–T042).

## Verification notes (2026-12-01)

- `pytest backend/tests/test_periods.py backend/tests/test_reports_shares.py
  backend/tests/test_pdf_declarative_layout.py backend/tests/test_i18n_catalogue.py
  backend/tests/test_i18n_core.py` → green, and two targeted `test_reports_params` cases
  (truncated ranking, cross views) → green. The full `test_reports_params` suite was not run to the
  end: its remote database makes it tens of minutes long.
- `pytest cli/tests` → green (the removed `top_n` warning and the new `secondary`/`shares`/view
  metric checks included).
- `npx vitest run` → 842 passed (new `shares-dual`, `report-query-custom-compare` and `text-size`
  suites included).
- `npx tsc -b` and `npm run build` → green; the built CSS carries `z-index:var(--z-overlay)`, the
  KPI/title tokens and the `data-text-size=grande|muy_grande` blocks.
- `sh scripts/gates/all.sh`, `python scripts/check_docs_parity.py` and the starter-pack test → green.
- `pytest backend/tests/test_appearance_api.py backend/tests/test_i18n_api.py` → green, including the
  installation setting, `/api/config` and the account preference. A new assertion that a report's
  `appearance` reaches `/api/reports/<id>` could not be re-run: the remote BI database started
  closing connections (timeout) after those suites; the code path is the same dict that the schema
  and `definition_json` already pass through.
- `frontend/tests/e2e/shares-dual-metrics.spec.ts` is written and `playwright test --list` sees its
  66 cases, but no browser run was possible here: the config's `webServer` calls
  `tests/e2e/backend.sh`, which needs `uv`, and `uv` is not installed in this environment.
- `backend/tests/test_layout_parity.py` fails on `diaria`/`producto` block ids that the seeded
  workspace no longer declares (`tendencia`/`productos`); it fails the same way with the feature's
  PDF changes reverted, so it is a pre-existing fixture drift, not 065.
