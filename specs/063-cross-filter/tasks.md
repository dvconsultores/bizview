# Tasks: Cross-filter from any chart, slice or ranking row

**Feature**: `063-cross-filter` · **Spec**: [spec.md](./spec.md) · **Plan**: [plan.md](./plan.md)

## Phase 1 — Engine

- [x] T001 `backend/app/engine/report.py`: accept a filter on any declared dimension; unknown id → 422 `unknown_filter`
- [x] T002 Add `_filter_expr` and use it in `_where`; dimensions may declare `key`
- [x] T003 Expose ranking `filter` and table `__key_<dimension>` values for `key:` dimensions
- [x] T004 `cross_views()`: `source_views[dimension][view id]` and `ignore_views[view id]`
- [x] T005 `backend/app/api/reports.py`: include the cross views in the cached data payload

## Phase 2 — Frontend state and marks

- [x] T006 `frontend/src/lib/reportQuery.ts`: parse/serialize filters on any declared dimension
- [x] T007 `ReportView.tsx`: one `CrossFilterState` (toggle/additive/remove) and pass it to views and the maximized card
- [x] T008 `ReportViews.tsx` + `LayoutRenderer.tsx`: resolve `source_views`/`ignore_views`, honour `cross_filter: false|ignore`
- [x] T009 `BarChart.tsx`: clickable vertical/horizontal bars, highlight, dim, keyboard, hint
- [x] T010 `PieChart.tsx`: clickable slices and legend entries, `otros` inert
- [x] T011 `RankingTable.tsx`: clickable rows with `aria-pressed` and a 32 px target
- [x] T012 `DataTable.tsx`: clickable dimension cells
- [x] T013 `AssetGrid.tsx`: clickable cards when the title column is a declared dimension
- [x] T014 `FilterChips.tsx`: chips for every applied filter; multi-select count; remove all
- [x] T015 `es.ts` / `en.ts`: hint, count and remove-all labels

## Phase 3 — Authoring and docs

- [x] T016 `cli/bizview_cli/schemas/report.schema.json`: `interactions.cross_filter`, component `cross_filter`, dimension `key`
- [x] T017 `cli/bizview_cli/validate.py`: validate the `key` expression
- [x] T018 `docs/AUTHORING.md`, `docs/es/AUTHORING.md`, `docs/RENDERING.md`, `docs/es/RENDERING.md`
- [x] T019 Starter pack PROMPT (ES/EN) and regenerated `bizview-starter-template.zip`
- [x] T020 Guide topic `filtrar-haciendo-clic` (ES/EN) + `index.yaml`
- [x] T021 CHANGELOG under Unreleased

## Phase 4 — Tests and gates

- [x] T022 Engine: any declared dimension, unknown id 422, `key` filter, source/ignore payload
- [x] T023 Frontend unit: query round-trip, chips, mark keyboard/aria
- [x] T024 E2E: click a `producto` bar, chip, URL, KPIs, source chart; Ctrl-click; second dimension; switches
- [x] T025 Gates: targeted `pytest`, `npx vitest run`, `tsc -b`, `npm run build`, `make starter-template`

## Phase 5 — Convergence 063b

Evidence: owner review of `/r/ventas-marca`, 2026-12-01. Three defects in what 063 shipped, not new
scope: a plain click replaced the cross-filter instead of narrowing, every card on the dimension
kept its unfiltered data instead of only the clicked one, and the dashboard printed the layout
validator's warnings to every viewer. The 063b convergence adds the accumulate gesture and the
per-dimension source card, and takes the warnings off the dashboard. No new spec number: the
decisions live here and in the CHANGELOG.

- [x] T026 `crossFilter.ts`: a plain click **adds** (same dimension `IN`, another dimension `AND`,
  a selected value removes only itself); `toggledCrossFilter` gains `mode`, with `replace` keeping
  T007's single-selection gesture per US1/AC2–AC4 (contradicts)
- [x] T027 Engine: `source_components()` reads `source.<dimension>=<component id>` from the data
  request only, `source_view_id()` resolves a layout component or `view-<n>`, and `cross_views()`
  computes `source_views` **only** for that card, dropping every dimension the card owns; the source
  is part of the payload cache key per FR-003/FR-007 (contradicts)
- [x] T028 Frontend: `ReportView` keeps `sources` per dimension (never in the URL), sends
  `source.<dimension>=<card id>` in the data request and prunes a source when its filter goes;
  `cardCrossFilter` binds every mark to its card per US1/AC5 (missing)
- [x] T029 `interactions.cross_filter_mode: add | replace` (default `add`) in
  `report.schema.json`, the definition payload and the CLI validator, and the payload now carries
  `interactions` with its defaults resolved — 063 shipped the switch without forwarding it, so a
  report's `cross_filter: false` and `data_table: false` never reached the client; docs (AUTHORING,
  RENDERING, ES), guide topic, starter PROMPT and CHANGELOG per FR-008/FR-012 (missing)
- [x] T030 Chip row: `Limpiar` clears every filter, a multi-value chip opens its values and removes
  one, each chip removes its own dimension — `ReportView`, `SharedDashboard` and `WidgetView` wire
  the same three callbacks per FR-004 (missing)
- [x] T031 Layout warnings off the dashboard: `LayoutRenderer` no longer draws `Notes` and
  `definition_json(..., include_layout_problems=False)` omits them by default; `GET /api/reports/{id}`
  passes `include_layout_problems=user.is_superuser`, so a viewer or a share link never receives
  them and the editor's «Problemas» panel keeps listing them per 026/FR-014 (contradicts)
- [x] T032 Tests: unit accumulate/replace/source/query and chip list; backend `source_components`,
  source-scoped `source_views`, cache key and definition payload; e2e fixture shaped like
  `ventas-marca` (eight donuts over four dimensions) that narrows REVEEX → product → two products →
  one, reloads, clears, and proves the warnings block is absent per SC-002 (missing)
- [x] T033 Gates after the convergence: `pytest` (CLI + backend), `npx vitest run`, `tsc -b`,
  `npm run build`, `make starter-template` per SC-005 (missing)
