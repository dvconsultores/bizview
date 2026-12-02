# Implementation Plan: Honest shares, dual metrics and chart rendering fixes

**Branch**: `065-shares-dual-metrics-and-chart-fixes` | **Date**: 2026-12-01 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/065-shares-dual-metrics-and-chart-fixes/spec.md`

## Summary

Three corrections that belong together because they all end in the same payload and the same
drawing code:

1. **Shares against the grand total.** `view_ranking` already computes `total` to derive each row's
   `share`; `view_table` does not. Both now emit `total` (and `previous_total`) per metric in the
   cached payload. The donut stops building «Otros» from truncated rows: it is `total − sum(top_n)`,
   and every percentage on every surface divides by that total.
2. **Dual metrics.** A ranking view accepts `metrics: [primary, secondary]`; `pie`, `donut`, `bar`,
   `asset` accept a `secondary` component key. The payload computes both metrics for the same rows;
   legends, the value chip, «Ver como tabla» and the PDF print both values and both shares. A `table`
   component can add share columns (`shares: true`) and sort by any column.
3. **Rendering and comparison fixes.** Horizontal/vertical bars get a clamped thickness band and a
   capped plot height; the value chip moves into a portal; the type scale becomes design tokens; the
   comparison select gains «same period previous year» wording and a custom date range. The type
   scale is then a three-step viewer choice (`normal | grande | muy_grande`) resolved installation →
   report → viewer, applied through one `data-text-size` attribute; the default is edited in
   Administración → Apariencia, a report may pin it with `appearance.text_size`, and the viewer's
   choice lives in the account (never the URL, never the PDF or a share link).

The constitution is not amended: no new stack component, no new endpoint, no new origin read, and
every text ships in Spanish and English.

## Technical Context

**Language/Version**: Python 3.12 + FastAPI/SQLAlchemy (backend); TypeScript 5.x + React 19 (frontend).

**Primary Dependencies**: `sql`, `periods` and the cached payload (backend); Tailwind, `createPortal`,
Vitest/Testing Library, Playwright (frontend); jsonschema in `cli/`.

**Storage**: no migration. Totals ride in the existing `ReportCache` payload, keyed by the same
selection hash (filters included), so a cross-filtered total is computed by the same query batch.

**Testing**: `uv run pytest backend/tests`, `pytest cli/tests`, `npx tsc -b`, `npx vitest run`,
`npx playwright test` (firefox project); snapshots at 360/1280/1920 in both themes.

**Target Platform**: the existing SPA/API; desktop ≥ 1024 px and 360 px phones, light and dark,
Firefox ESR and current as the browser for the bar-band regression.

**Constraints**: no request per card (the secondary metric is computed in the same payload); no new
table or endpoint; PDF via ReportLab only; every user-visible text in `es.ts` and `en.ts`.

**Scale/Scope**: 4 view types, 6 chart/card components, 1 validator module, 1 PDF renderer, 2 docs
(times two languages), 1 starter pack zip.

## Constitution Check

- **I. Mobile-first**: the new type scale starts at the phone size and only grows from 1024 px;
  charts stay readable at 375 px.
- **II. Backend as ETL**: totals are one extra aggregate cached with the view, not a new request;
  direct sources pay one aggregate inside the existing session.
- **III. External source of truth**: read-only engine-generated SQL, no new connection.
- **IV. Folder separation**: engine logic in `backend/app/engine/`, PDF in `backend/app/reports/`,
  UI in `frontend/src/`, contract in `cli/`.
- **V. Fixed stack**: no component added; `createPortal` is React, ReportLab already renders charts.
- **VI. Data tuning**: totals are computed on the optimized models / direct aggregate, never by
  summing rendered rows.
- **VII. One product**: no customer name enters the repository; the report id is only an example.
- **VIII. AI**: untouched.
- **IX. Spec-driven**: this spec, plus schema/docs so external authors can use the keys.

**Result**: PASS. No amendment to `.specify/memory/constitution.md`.

## Project Structure

```text
specs/065-shares-dual-metrics-and-chart-fixes/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── tasks.md
└── checklists/requirements.md

backend/app/engine/periods.py        # custom comparison + previous-year alias
backend/app/engine/report.py         # totals, dual metrics, selection params
backend/app/reports/pdf.py           # legacy PDF rankings/shares
backend/app/reports/pdf_layout.py    # pie "otros" from total, table shares, dual metrics
backend/tests/test_reports_views.py  # totals, dual, custom comparison
backend/tests/test_pdf_declarative_layout.py

cli/bizview_cli/schemas/report.schema.json  # secondary, shares, compare: custom
cli/bizview_cli/report_layout.py            # validate keys, drop the top_n warning
cli/tests/test_report_layout.py

frontend/src/api/types.ts                   # payload + component types
frontend/src/components/report/charts/PieChart.tsx   # total, "otros", dual legend
frontend/src/components/report/charts/BarChart.tsx   # band clamp, chip portal, shares
frontend/src/components/report/charts/ChartCard.tsx  # chart area height guard
frontend/src/components/report/charts/ValueChip.tsx  # portal chip
frontend/src/components/report/LayoutRenderer.tsx    # secondary wiring
frontend/src/components/report/DataTable.tsx         # shares + sortable headers
frontend/src/components/report/RankingTable.tsx      # dual metrics
frontend/src/components/report/KpiCard.tsx           # no-data message, type tokens
frontend/src/components/report/ParamsForm.tsx        # custom comparison range
frontend/src/components/report/ReportMetaLine.tsx    # comparison wording
frontend/src/lib/reportQuery.ts                      # compare_from/compare_to
frontend/src/lib/dataTable.ts                        # shares columns
frontend/src/i18n/es.ts / en.ts
frontend/src/index.css or tailwind tokens
frontend/src/lib/textSize.ts / useTextSize.ts   # three steps, resolution, account preference
frontend/src/components/report/ReportArea.tsx   # data-text-size on the report area
frontend/src/pages/admin/Appearance.tsx        # installation default
backend/alembic/versions/0061_text_size.py     # appearance_settings.text_size, app_user.text_size

docs/AUTHORING.md, docs/es/AUTHORING.md, docs/RENDERING.md
cli/bizview_cli/workspace_template/.../PROMPT.md
bizview-starter-template.zip (regenerated)
CHANGELOG.md
```

## Phase plan

- **Phase 0 — research**: decisions R1–R10 in `research.md`.
- **Phase 1 — contract**: payload shape in `data-model.md`; schema and validator.
- **Phase 2 — engine**: totals, dual metrics, custom comparison, PDF.
- **Phase 3 — web**: pie/bar/table/ranking/chip/tokens/params.
- **Phase 4 — docs and starter pack**: authoring, rendering, help, zip.
- **Phase 5 — tests**: backend, CLI, frontend unit, Playwright firefox, snapshots.

## Complexity Tracking

| Decision | Why it is not simpler | Alternative rejected |
|---|---|---|
| Share columns computed in the renderer from `total` | one payload serves every component, and each component decides if it shows shares | adding a second payload per `shares` switch |
| Secondary metric as a text companion | the requirement shows both values in text (legend/chip/table/PDF), not a second axis | drawing two geometries, which the spec does not ask for |
| Custom comparison range in `periods` | the engine must resolve the range once so screen and PDF agree | resolving it in the API route |
| Portal chip instead of `overflow: visible` | cards must keep clipping their own content | removing card overflow, which would break tables |
