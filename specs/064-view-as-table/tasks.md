# Tasks: See the data behind any card as a table

**Feature**: `064-view-as-table` · **Spec**: [spec.md](./spec.md) · **Plan**: [plan.md](./plan.md)

## Phase 1 — Backend

- [x] T001 `engine.report.view_ranking` / `view_table`: `truncated` flag and a 1,000-row cap when `full`
- [x] T002 `run_views` and `cross_views` accept `full`; `api.reports._data` reads `full=1` and keys the cache with it
- [x] T003 `backend/tests/test_reports_params.py`: truncated ranking, `full=1` rows, cache separation
- [x] T004 `api/types.ts`: `interactions.data_table`, component `data_table`, ranking/table `truncated`

## Phase 2 — Table model and dialog

- [x] T005 `frontend/src/lib/dataTable.ts`: `viewDataTable()` for kpis, trend, ranking, table; component column subset/order; comparison and share columns
- [x] T006 `components/report/CardDataTable.tsx`: sticky header, zebra, frozen first column, search, sort, counter, copy TSV + toast, CSV, pagination, row cross-filter, full-rows button
- [x] T007 `CardDialog.tsx`: **Gráfico | Tabla** segmented toggle for a maximized card
- [x] T008 `CardMenu.tsx`: **Ver como tabla** item (`onViewAsTable`) for every menu that has it
- [x] T009 `LayoutRenderer.tsx`: table icon next to Ampliar, `⋯` menu for chart cards, double-click and `T`, hide when `data_table:false`
- [x] T010 `ReportViews.tsx`: table icon on default cards and menu item, same double-click/T
- [x] T011 `ReportView.tsx`: `?tabla=`, standalone table dialog, full-rows request, maximized table mode and ← →, close behaviour
- [x] T012 `SharedDashboard.tsx`: read-only table dialog, copy/CSV hidden when the report disables export

## Phase 3 — Authoring and docs

- [x] T013 `report.schema.json`: report `interactions.data_table`, component `data_table`
- [x] T014 `cli/bizview_cli/validate.py`: validate the switch
- [x] T015 `docs/AUTHORING.md` + `docs/es/` and `docs/RENDERING.md` + `docs/es/`
- [x] T016 Starter pack PROMPT (ES/EN) and regenerated `bizview-starter-template.zip`
- [x] T017 Guide topic `ver-datos-grafico` (ES/EN) + `index.yaml`
- [x] T018 `es.ts` / `en.ts`: menu, title, search, counter, copy, copied, full rows, toggle labels
- [x] T019 CHANGELOG under Unreleased

## Phase 4 — Tests and gates

- [x] T020 Model unit tests: bar/ranking/table/trend/kpi shapes, comparison columns, title never an id
- [x] T021 Component unit tests: menu item, toggle, search, sort, copy, CSV, data_table false, row click
- [x] T022 E2E: open from menu/icon/double-click/T for bar, donut, KPI, trend; `?tabla=` round-trip; full rows; phone 360 + axe
- [x] T023 Gates: targeted `pytest`, `npx tsc -b`, `npx vitest run`, `npm run build`, docs parity, starter zip

## Convergence: compact card actions

Owner evidence (2026-12-04, production `/r/ventas-marca`, desktop 1280 px): on every card the three
actions (Ver como tabla, ⋯, Ampliar) sat about 50 px apart, spread across the top-right corner, and
on KPI cards they crowded the title («Ticket promedio»). The actions were two separate things — an
absolutely positioned rail over the card corner plus a `⋯` inside the table headers — and the header
reserved the rail with padding only below 640 px, so on desktop the title ran under it.

- [x] C001 `components/report/CardActions.tsx` + `cardActionClass.ts`: one toolbar for every card —
  28 px squares, 2 px gap, 16 px icons, muted ink with hover/focus background, order
  **Ver como tabla · Ampliar · ⋯** (menu last), 88 px wide; the 44 px touch target comes from the
  button's `::after` (8 px above/below, 1 px sideways so neighbours touch without overlapping).
- [x] C002 `LayoutRenderer.tsx` / `ReportViews.tsx`: the card is given its actions through
  `CardActionsProvider` instead of the absolute rail; the header renders them in flow, so the title
  takes the remaining width (`min-w-0`, two lines) and can never run under them.
- [x] C003 Cards narrower than 260 px keep only `⋯`; the other two are already inside its menu
  (measured with `ResizeObserver` on `[data-card]`, `COMPACT_CARD_WIDTH`).
- [x] C004 `ChartCard`, `KpiCard`, `DataTable` and `RankingTable` headers: title + toolbar as
  siblings; the `pr-[96px]`/`sm:pr-0` reservations and the duplicate table-header `⋯` are gone.
- [x] C005 Tests: unit `tests/unit/card-actions.test.tsx` (order, 28 px, 2 px gap, 44 px extension,
  menu contents, collapse, no absolute rail, maximized card); e2e `tests/e2e/card-actions.spec.ts`
  (≤ 8 px between icons and ≤ 96 px toolbar at 1280/1920, ≥ 44 px touch target at 393, 068 no-overlap
  at 393/768/1280 both themes, KPI + donut snapshots at 393/1280 both themes). The 068 helper
  (`support/card-overlap.ts`) now treats `actions` as a part, so a toolbar over a title fails.
- [x] C006 CHANGELOG under Unreleased.
