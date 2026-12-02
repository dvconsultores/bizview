# Tasks: Shares and totals in «Ver como tabla», and KPI numbers that fit

**Input**: Design documents from `/specs/067-table-shares-and-kpi-fit/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, quickstart.md

**Tests**: included — the specification's *Tests* section is part of the feature (KPI card at three
widths and three text sizes, dialog columns/shares/totals, sorting, search, copy/CSV, formula metric,
switch, axe).

**Organization**: grouped by user story. US1 (KPI fit) and US2 (shares + totals) are both P1 and
independently shippable; US3 (sort/search/copy) and US4 (author switch + contract) sit on top.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an incomplete task)
- **[Story]**: US1…US4, only in the story phases
- every task names its file path.

## Path Conventions

Web application: `frontend/src/`, `frontend/tests/`, `backend/app/`, `backend/tests/`,
`cli/bizview_cli/`, `docs/`, repository root. Feature artifacts under
`specs/067-table-shares-and-kpi-fit/`.

---

## Phase 1: Setup (shared groundwork)

**Purpose**: the tokens, the payload types and the strings every story reads.

- [X] T001 [P] Set the numeral tokens in `frontend/src/index.css`: `--text-kpi-value:
      clamp(28px, 2.6vw, 44px)` in `:root` and in every `[data-text-size]` context (one rule in all
      steps), `--text-kpi-compare: 16px` at `grande` (13 px `normal`, 22 px `muy_grande`, and the
      `< 480 px` one-step-down copies), and `--kpi-fit-floor: 22px`; keep `tailwind.config.js`
      `fontSize.kpi-value` reading the token.
- [X] T002 [P] Extend the web types in `frontend/src/api/types.ts`: `metrics.<id>.additive?: boolean`,
      `interactions.data_table_shares?: boolean`, `row_count?: number` on ranking and table views,
      `total?: Record<string, number | null>` on the trend view.
- [X] T003 [P] Add the strings to `frontend/src/i18n/es.ts` and `frontend/src/i18n/en.ts`:
      `reportParams.dataTable.shareOfMetric(label)` = `% <label>` / `% <label>`,
      `subtotalSearch` = `Subtotal de la búsqueda` / `Search subtotal`,
      `truncatedRows(shown, total?)` = `Mostrando <shown> de <total> · los totales incluyen todas las
      filas` (and the variant without `total`: `Mostrando <shown> filas · los totales incluyen todas
      las filas`) / the English pair, and `fullValue` accessible label if needed.

---

## Phase 2: Foundational (blocking prerequisites)

**Purpose**: the fit primitive and the payload facts. No, or nearly no, UI change here.

- [X] T004 [P] Create `frontend/src/lib/fitText.ts`: `fitPlan({ texts, widths, available, base,
      floor })` exactly as data-model §4 (`{ index, size, truncated }`), plus
      `candidates(...)` helper; no DOM.
- [X] T005 [P] Extend `frontend/src/lib/numbers.ts`: `formatValueCompact(value, format, currency,
      precision: 2 | 1 = 2)` and `compactPrecisionSteps(value, format, currency)` returning the
      deduplicated `[precision 2, precision 1]` texts.
- [X] T006 Create `frontend/src/lib/useFitText.ts`: `useFitText({ texts, className, floor })` with a
      `ResizeObserver` on the content box, measurement through the `scrollWidth` of an
      `inline-block; white-space: nowrap` span after resetting the inline size, one imperative
      `font-size` write per observation, and `useFitSvgText` for the gauge (measures
      `getComputedTextLength()`, falls back to `length × size × 0.55`, box = 200 viewBox units,
      base 28, floor 16). Depends on T004, T005.
- [X] T007 Add the payload facts in `backend/app/engine/report.py`: `definition_json` emits
      `"additive": "sql" in m` per metric and `interactions.data_table_shares` resolved as
      `is not False`; `view_ranking`/`view_table` add `row_count` when `truncated and not full` via a
      `SELECT count(*) FROM (SELECT 1 … GROUP BY dimension)` in the same session; `view_trend` adds
      `"total": {mid: value}` from one aggregate over the selection.
- [X] T008 [P] Backend tests in `backend/tests/test_report_payloads.py`: `additive` true for a `sql`
      metric and false for a formula; `handles` the resolved `data_table_shares` default; `row_count`
      present only when truncated and absent on `full=1`; trend `total` equals the sum of the buckets
      for an additive metric.

**Checkpoint**: the primitive and the payload facts exist; US1 and US2 can now proceed.

---

## Phase 3: User Story 1 — the KPI number always fits (Priority: P1) 🎯 MVP

**Goal**: the numeral keeps one size rule, never wraps, shrinks to 22 px, drops one precision step,
truncates last, and keeps the full value in the tooltip; the comparison row is 16 px at «grande» and
never collides with the badge; `gauge`, `index` and `share` follow.

**Independent Test**: render a `span: 3` KPI at 1280 / 1440 / 1920 px in the three text sizes with
`242,75 mil USD` and `1.234.567,89 USD`; assert one line, inside the box, equal numeral size in the
three sizes, 16 px comparison row at «grande», and the full value in `title` when the shown text is
shortened.

### Tests for User Story 1

- [X] T009 [P] [US1] `frontend/tests/unit/kpi-fit.test.ts`: `fitPlan` unit cases (fits, shrinks to
      floor, precision step, truncates) and `compactPrecisionSteps` (`242,75 mil` → `242,8 mil`,
      deduplication below the compact threshold).
- [X] T010 [P] [US1] `frontend/tests/unit/kpi-fit.test.tsx`: mount `KpiCard` with stubbed
      `clientWidth`/`scrollWidth` for the three widths and the three text sizes; assert one line,
      `data-kpi-value` font size equal across sizes, `title` with the full value, comparison row
      tokens; a `GaugeTile`/`IndexTile`/`ShareTile` case for the same primitive.

### Implementation for User Story 1

- [X] T011 [US1] `frontend/src/components/report/KpiCard.tsx`: replace the numeral span with the fit
      primitive (`text-kpi-value`, `nowrap`, `title` full value), keep the maximized dialog's own
      size, and set the comparison row to the `--text-kpi-compare` token with `flex-wrap` so
      «antes …» wraps under the badge without overlap.
- [X] T012 [P] [US1] `frontend/src/components/report/tiles/IndexTile.tsx` and
      `ShareTile.tsx`: wrap the headline numbers in the fit primitive (`text-3xl` / `text-xl` base,
      floor 22) with the full value in `title`.
- [X] T013 [US1] `frontend/src/components/report/tiles/GaugeTile.tsx`: use `useFitSvgText` for the
      SVG numeral (base 28, floor 16 viewBox units, `title` on the `<svg>` and accessible label).
- [X] T014 [US1] Run `cd frontend && npm test -- kpi-fit text-size` and `npm run build`; fix the
      token or the hook until the three sizes and the three widths pass.

**Checkpoint**: US1 alone removes the reported `242,75 mil US` + `D`.

---

## Phase 4: User Story 2 — every table shows its shares and its totals (Priority: P1)

**Goal**: for `ranking` and `table` views the dialog shows the dimension(s), each additive metric
followed by its share (against the payload's grand total), then `Anterior`/`Variación` where the
payload has them; a sticky totals row with the grand totals and `100 %`; the truncation caption.

**Independent Test**: a donut bound to a two-metric ranking → columns
`Marca | Unidades | % Unidades | Ventas netas | % Ventas netas`, shares = `value / total`, totals row
with both totals and `100 %`; a cross-filter moves both; a truncated list keeps the grand totals and
shows the caption.

### Tests for User Story 2

- [X] T015 [P] [US2] `frontend/tests/unit/data-table.test.tsx`: column order for a one- and a
      two-metric ranking and for a table view; shares equal `value / view.total`; `totals` carries the
      grand totals and `100` in the share columns and is not part of `rows`; `selectionRows` from
      `row_count`; formula metric has no share column and its totals cell is the payload total.
- [X] T016 [P] [US2] `frontend/tests/unit/data-table.test.tsx` (rendering): the totals row is the last
      table row inside the scroll container, the caption text uses `row_count`, and a cross-filtered
      payload changes both the cells and the totals.

### Implementation for User Story 2

- [X] T017 [US2] `frontend/src/lib/dataTable.ts`: `metricColumns(metrics, { shares })` shared by the
      ranking and table models, assigning `shareOf`/`additive`; build `totals` from `view.total` per
      the data-model table; `selectionRows` from `row_count`; `previous`/`change` columns only when
      the rows carry them; `options` gains `shares` resolved from
      `def.interactions?.data_table_shares !== false` and a `component.shares === false` override;
      trend model gains `totals` when the metric is additive and `view.total` exists; keep the KPI
      model untouched.
- [X] T018 [US2] `frontend/src/components/report/CardDataTable.tsx`: render the pinned totals row in a
      `tfoot` (`sticky bottom-0`, first cell frozen on phones) with the labels/styles of the model,
      never inside the sorted `rows`; render the truncation caption above the table only while
      `truncated` and before **Ver todas las filas**.
- [X] T019 [US2] Verify the model with `cd frontend && npm test -- data-table` and the build; adjust
      `viewDataTable` call sites (`LayoutRenderer`, `ReportViews`, `ReportView`, `SharedDashboard`,
      `WidgetView`) only where the new `options.shares` must be passed.

**Checkpoint**: US2 alone makes the table at least as informative as the donut beside it.

---

## Phase 5: User Story 3 — sort, search, copy and download keep the table honest (Priority: P2)

**Goal**: every column (including shares) sorts and the totals stay; a search adds
`Subtotal de la búsqueda` above the totals; copy and CSV carry the share columns and the totals row,
with CSV fractions under `pct_<metric>`.

**Independent Test**: sort by `% Ventas netas`; search and assert the subtotal + totals; copy and
download and assert headers/values/fractions; a share link without export keeps shares and totals and
hides copy/CSV.

### Tests for User Story 3

- [X] T020 [P] [US3] `frontend/tests/unit/data-table.test.tsx`: sort by a share column keeps the
      totals row; the subtotal row appears only while a search narrows the list and sums the matched
      rows; `hideExport` keeps the totals row and hides the copy/CSV buttons.
- [X] T021 [P] [US3] `frontend/tests/unit/csv.test.ts` (or a new `data-table-csv.test.ts`): the CSV
      contract — headers `pct_unidades`/`pct_ventas_netas`, fraction values (`0.073`), the totals row
      last.

### Implementation for User Story 3

- [X] T022 [US3] `frontend/src/components/report/CardDataTable.tsx`: compute the search subtotal
      (sum of the matched rows per additive metric, share over the grand total) and render it only
      when `query.trim()` is not empty; keep it out of the copy/CSV export.
- [X] T023 [US3] `frontend/src/components/report/CardDataTable.tsx`: the copy/TSV text and the CSV
      builder map each column to its export id (`pct_<metric>` for share columns, `previous:<metric>`
      and `change:<metric>` for comparison columns), convert shares to fractions, and append the
      totals row; leave `frontend/src/lib/csv.ts` unchanged.
- [X] T024 [US3] Run `cd frontend && npm test -- data-table csv` and fix until sorting, the subtotal
      and the exports pass.

**Checkpoint**: the dialog's operations no longer lose the denominator.

---

## Phase 6: User Story 4 — the author decides whether the dialog shares (Priority: P2)

**Goal**: `interactions.data_table_shares: false` turns the share columns off (totals stay) and is
declared, validated and documented; the schema, CLI, docs ES/EN, help topics and starter pack carry
it.

**Independent Test**: validate a project with the key and one with a wrong value; render with the
switch off; assert the docs and the starter PROMPT.

### Tests for User Story 4

- [X] T025 [P] [US4] `cli/tests/` (the existing schema test module): a valid
      `interactions.data_table_shares: false` passes and `"no"` is refused; keep the failure message
      assertion pattern of the module.
- [X] T026 [P] [US4] `frontend/tests/unit/data-table.test.tsx`: `def.interactions.data_table_shares:
      false` removes the share columns from the dialog, keeps the totals row, and a `table`
      component's own `shares: true` still draws its card columns.

### Implementation for User Story 4

- [X] T027 [US4] `cli/bizview_cli/schemas/report.schema.json`: add
      `interactions.data_table_shares` (boolean, explanation in the same object as `data_table`).
- [X] T028 [US4] `docs/AUTHORING.md` + `docs/es/AUTHORING.md` and `docs/RENDERING.md` +
      `docs/es/RENDERING.md`: document the switch, the default `true`, the share columns, the totals
      row, the truncation caption and the CSV `pct_<metric>` contract.
- [X] T029 [US4] `backend/app/guide/es/ver-datos-grafico.md` and
      `backend/app/guide/en/ver-datos-grafico.md`: extend the help topic «Ver los datos de un
      gráfico» with the shares, the totals row and «Mostrando N de M».
- [X] T030 [US4] `cli/bizview_cli/workspace_template/…/PROMPT.md`: mention
      `interactions.data_table_shares`; run `make starter-template` and commit the regenerated
      `bizview-starter-template.zip`.
- [X] T031 [US4] Run the CLI schema tests (`cd cli && …`), the backend definition test and
      `make check`; fix until the switch is refused and described everywhere.

**Checkpoint**: the feature can be declared outside Bizview and is documented in both languages.

---

## Phase 7: Polish & cross-cutting concerns

- [X] T032 [P] Append the shares/totals case to `frontend/tests/e2e/data-table.spec.ts` (columns,
      totals row, caption, axe clean) following the file's existing helpers; it needs the external
      test database, so record its result in the run report.
- [X] T033 [P] `CHANGELOG.md`: one **Added** entry under `[Unreleased]` for 067 (KPI fit + shares and
      totals, the `data_table_shares` switch and the regenerated starter pack).
- [ ] T035 Run `backend/tests/test_reports_shares.py` against the external test database (needs
      `BI_DATABASE_URL`/the origin fixture; not reachable from this environment) and record the result
      in the run report.
- [X] T034 Run the full validation of `specs/067-table-shares-and-kpi-fit/quickstart.md` (frontend
      tests, build, backend pytest, `make check`), confirm the constitution file is unchanged, and
      write `specs/067-table-shares-and-kpi-fit/run-report.md` with the results.

---

## Dependencies & Execution Order

### Phase dependencies

- **Setup (1)** → no dependency.
- **Foundational (2)** → depends on 1; blocks every story.
- **US1 (3)** → after T004–T006; independent of the backend.
- **US2 (4)** → after T004–T008 (needs `additive`, `row_count`, trend `total`); independent of US1.
- **US3 (5)** → after US2 (the model and rendering it extends).
- **US4 (6)** → after US2 (the switch removes what US2 renders).
- **Polish (7)** → after the stories that are in scope.

### Story dependencies

- US1 is fully independent (frontend only).
- US2 needs the payload facts (T007) but not US1.
- US3 extends US2's model and markup (same files → not parallel with US2).
- US4 extends US2's column construction (same file → after US2) and touches schema/docs only.

### Parallel opportunities

- T001, T002, T003 together (tokens, types, i18n — different files).
- T004 and T005 together; T006 after both.
- T008 in parallel with T006's review once the payload shape is fixed.
- T009 and T010 together; T012 in parallel with T011 (different files); T013 after T006.
- T015 and T016 together; T020 and T021 together; T025 and T026 together; T028, T029 and T032
  together (docs/help/e2e are different files).
- T030 depends on T028 (the PROMPT text mirrors the AUTHORING section) and on T027.

### Within each story

Tests first (they fail), then the model, then the renderer, then the integration, then the suite run.

---

## Parallel Example: User Story 1

```bash
# The pure maths and the rendered card are different files:
Task: "kpi-fit test for fitPlan and compactPrecisionSteps in frontend/tests/unit/kpi-fit.test.ts"
Task: "KpiCard render test at 1280/1440/1920 in the three sizes in frontend/tests/unit/kpi-fit.test.tsx"

# The tiles share the primitive but not the file:
Task: "IndexTile and ShareTile headline fit in frontend/src/components/report/tiles/…"
Task: "GaugeTile SVG fit in frontend/src/components/report/tiles/GaugeTile.tsx"
```

---

## Implementation Strategy

### MVP first

1. Phases 1–2 (tokens, fit primitive, payload facts).
2. Phase 3 (US1) → validate at the three widths and sizes → this alone removes the reported `D`
   on its own line.
3. Phase 4 (US2) → validate the donut's dialog against the donut's own legend.
4. Phases 5–6 (US3, US4) → the operations and the author contract.
5. Phase 7 → suites, docs parity, CHANGELOG, run report.

### Incremental delivery

Each checkpoint is a deployable increment: US1 changes no payload, US2 changes the payload only
additively (older clients ignore the new fields), US3 changes only the dialog, US4 only the contract
and the docs.

## Notes

- `[P]` tasks touch different files and have no incomplete dependency.
- The dialog's model (`dataTable.ts`) and markup (`CardDataTable.tsx`) are the two files most stories
  touch: US2 → US3 → US4 in that order avoids conflicts.
- The backend change is intentionally small (three facts, no migration); if a payload test shows the
  count query is not needed for `full=1`, keep it out.
- No new dependency, no new endpoint, no constitution change.

---

## Phase 8: Second round (amendment 2026-12-02) — smaller numeral, folded returns, complete table

**Goal**: the production follow-up: the numeral at `clamp(24px, 2vw, 36px)` with a 20 px floor; the
donut/pie legend folded to one line for negative categories; and a table dialog that asks the engine
for the complete, paged selection instead of the chart's cut.

- [X] T036 [P] Retune the numeral tokens to `clamp(24px, 2vw, 36px)` and the floor to 20 px
      (`frontend/src/index.css`, `frontend/src/lib/fitText.ts`, the gauge's 14-unit floor) and update
      `frontend/tests/unit/kpi-fit.test.tsx` (the three widths, the three sizes, the precision step
      before truncation).
- [X] T037 [P] Fold every negative category into one legend line below «Otros» in
      `frontend/src/components/report/charts/PieChart.tsx` (count, sum, share, `line-clamp-2`,
      `onViewNegatives`), and update the legend tests.
- [X] T038 [P] Add `negative_label`/`negative_label_en` to `frontend/src/api/types.ts`, the report
      schema (`cli/bizview_cli/schemas/report.schema.json`), the docs and the CLI schema test.
- [X] T039 Wire the negatives line to the table: `onViewAsTable(id, {dir})` through
      `ReportViews`/`LayoutRenderer` and the three pages' dialog state, so the dialog opens ascending.
- [X] T040 Engine: `dialog_table` / `dialog_table_from_payload` in `backend/app/engine/report.py`
      (complete selection, Python sort/search, page/size, totals, previous, subtotal, 50 000-row cap)
      and the `table=1` branch in `backend/app/api/reports.py` shared by the report, share and widget
      doors.
- [X] T041 Frontend: `frontend/src/components/report/RemoteDataTable.tsx` (server paging, debounced
      search, server sort, all-row copy/CSV in batches of 500, capped notice) plus
      `payloadTableModel`/`subtotalDataRow` in `frontend/src/lib/dataTable.ts` and `tableTarget` in
      `frontend/src/lib/reportTable.ts`.
- [X] T042 Wire the new dialog into `ReportView` (normal and maximized), `SharedDashboard` and
      `WidgetView`; remove «Ver todas las filas» and its in-memory fetch.
- [X] T043 [P] Tests: `frontend/tests/unit/remote-table.test.tsx` (307 rows/limit 25: counter, 7 pages,
      search on a late row, ascending returns first, copy exports 307 + totals) and the backend cases in
      `backend/tests/test_reports_shares.py` (limit ignored, paging, search + subtotal, sort by metric
      and share, 422 for a non-ranking view, `view_index`).
- [X] T044 [P] Docs/help/starter/CHANGELOG: AUTHORING and RENDERING (ES/EN), the help topic, the starter
      `PROMPT.md` + regenerated zip, and the Unreleased entry updated for the second round.

---

## Phase 9: Third round (amendment 2026-12-02) — the negatives leave the dashboard

**Goal**: the customer's decision after «Vendedores por monto»: negative/zero categories are neither
drawn nor listed; the caption names the net figure and opens the table; `negatives: hide | list`
(default `hide`, `list` capped at five plus «y N más»).

- [X] T045 Remove the folded negatives line from `frontend/src/components/report/charts/PieChart.tsx`;
      default `hide` lists none of them, `list` shows up to five plus `t.layout.moreCategories(n)`.
- [X] T046 Replace the `negative_label` pair with `negatives: hide | list` (default `hide`) in
      `frontend/src/api/types.ts`, the report schema and the CLI schema test; wire
      `component.negatives` from `LayoutRenderer.tsx`.
- [X] T047 The card caption gains the one line
      `Incluye devoluciones netas por <importe>; ver la tabla` (a button when the table is available,
      opening it ascending); `ChartCard.caption` accepts a node.
- [X] T048 [P] Tests: `frontend/tests/unit/shares-dual.test.tsx` — 300 rows / 40 negatives → exactly
      `top_n + 1` legend lines, no negative listed, caption mentions returns; all-negative ring shows
      no legend rows; `negatives: list` → five plus «y N más».
- [X] T049 [P] Docs/help/starter/CHANGELOG for the new behaviour and the `negatives` key (AUTHORING and
      RENDERING ES/EN, help topic, starter `PROMPT.md` + regenerated zip, Unreleased entry).
- [X] T050 Run `tsc -b`, the frontend suite, the CLI suite and `make check`; update the run report.

---

## Phase 10: Fourth round (amendment 2026-12-02) — the dialog follows the active selection

**Goal**: the table dialog reflects the Filtros sheet, the period and every cross-filter (multi-value
and multi-dimension), shows the filter chips, lets a row click add/remove a filter without closing,
and keeps the source card's own dimension complete like its chart.

- [X] T051 Pass the owning card to the paged request (`component=<id>` from every door) and apply
      feature 063b's source rule in `backend/app/api/reports.py::_table_data` (the owner's dimension is
      not filtered; every other card is).
- [X] T052 Keep `?tabla=`/`?ampliar=` in the address when a cross-filter is applied from inside the
      dialog (`preserveDialogKeys` in `frontend/src/lib/reportQuery.ts`, used by `ReportView`), so the
      table refreshes in place instead of closing.
- [X] T053 Refresh the dialog when the selection query changes (`ReportView`'s `tableRemote` depends on
      `query`; `RemoteDataTable` refetches when its remote source changes), with selected rows marked
      and pressable (`crossFilter` scoped to the card id).
- [X] T054 [P] Tests: backend cases for multi-value filters and the source rule
      (`backend/tests/test_reports_shares.py`); `preserveDialogKeys` in
      `frontend/tests/unit/report-query.test.ts`; row click + in-place refresh in
      `frontend/tests/unit/remote-table.test.tsx`.
- [X] T055 [P] Docs/help/starter/CHANGELOG for the dialog's filter behaviour.
- [X] T056 Run `tsc -b`, the frontend suite, the CLI suite and `make check`; update the run report.
