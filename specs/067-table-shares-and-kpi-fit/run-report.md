# Run report — 067-table-shares-and-kpi-fit

Date: 2026-12-02. Feature branch: `067-table-shares-and-kpi-fit` (specs under
`specs/067-table-shares-and-kpi-fit/`). Constitution unchanged.

## What shipped

### A. The KPI numeral always fits

- `frontend/src/index.css`: `--text-kpi-value: clamp(28px, 2.6vw, 44px)` in `:root` and in each
  `[data-text-size]` step (one rule in every step), `--text-kpi-compare: 16px` at `grande` (13 px
  `normal`, 22 px `muy_grande`, phone copies one step down). The label keeps its 13/18/22 px steps.
- `frontend/src/lib/numbers.ts`: `formatValueCompact(..., precision)` and
  `compactPrecisionSteps()` — the `242,75 mil USD` → `242,8 mil USD` fallback.
- `frontend/src/lib/fitText.ts` (new): the pure `fitPlan` (`texts`, measured `widths`, `available`,
  `base`, floor 22) plus `estimateTextWidth`; `KPI_FIT_FLOOR = 22`.
- `frontend/src/lib/useFitText.tsx` (new): `FitNumeral` — one `inline-block; white-space: nowrap`
  numeral, candidates measured in a hidden row inside the box, a `ResizeObserver` on the box, one
  imperative `font-size` write per observation, ellipsis under the floor, full value in `title`.
- `KpiCard.tsx`: the numeral is a `FitNumeral` (the maximized dialog keeps
  `clamp(44px, 6vw, 96px)`); the comparison row stays on `.kpi-compare` with `flex-wrap` so «antes …»
  moves below the badge, and the badge keeps `shrink-0`.
- `IndexTile`, `ShareTile`: the same primitive on their headline numbers.
- `GaugeTile`: the SVG numeral shrinks from 28 to a 16-unit floor (≈ 22 px at the tile's cap), cuts
  short only under it, and keeps the full value in the `<svg><title>` and `aria-label`.

### B. Shares and totals in «Ver como tabla»

- `backend/app/engine/report.py`: `metrics.<id>.additive` and the resolved
  `interactions.data_table_shares` in `definition_json`; `row_count` on a truncated `ranking`/`table`
  (one `count(*)` over the view's grouping, same session, skipped for `full=1`); `total` on a trend
  of an additive metric.
- `frontend/src/lib/dataTable.ts`: `metricColumns` behaviour for ranking and table — dimension(s),
  then each metric with its `% <label>` share against `view.total`, then `Anterior`/`Variación` where
  the payload carries them; `model.totals` (grand totals + `100 %`) and `model.totalsByMetric`;
  `model.selectionRows`; `searchSubtotal()`; `csvColumn()`/`csvRow()` (fractions under `pct_<metric>`);
  the KPI model untouched; trend model gains its totals row.
- `frontend/src/components/report/CardDataTable.tsx`: pinned `tfoot` totals row (`sticky bottom-0`;
  only the totals row is pinned, the search subtotal scrolls above it), truncation caption from
  `row_count`, search subtotal, sorting on share columns, copy/TSV with the totals row, CSV with the
  `pct_` contract.
- Switch: `interactions.data_table_shares` in `cli/bizview_cli/schemas/report.schema.json`; a
  component's `shares: false` turns the dialog's columns off for that card; the 065 `shares: true`
  card is unchanged.
- i18n: `shareOfMetric`, `total`, `subtotalSearch`, `truncatedRows` in `es.ts` and `en.ts`.

### Contract and documents

- `docs/AUTHORING.md` + `docs/es/AUTHORING.md`: new «Shares and totals in every table dialog» /
  «Participaciones y totales en toda tabla» section with the YAML switch and the CSV contract.
- `docs/RENDERING.md` + `docs/es/RENDERING.md`: the dialog model, the caption, the CSV, the fit
  modules, the token table (`grande`: label 18 px, comparison row 16 px; value 28/2.6/44) and the
  corrected `--text-kpi-value` references.
- Help topic `backend/app/guide/{es,en}/ver-datos-grafico.md`: the share columns, the pinned totals
  row, the truncation caption, the search subtotal, the formula-metric case and the author switch;
  `participación`/`share` added to `backend/app/guide/labels-allow.txt` for the drift test.
- `pack/bizview-starter-pack/{es,en}/PROMPT.md`: the 067 bullet, and
  `bizview-starter-template.zip` regenerated with `make starter-template` (36 files, 70 747 bytes).
- `CHANGELOG.md`: one **Added** entry under `[Unreleased]`.

## Validation

| Check | Result |
|---|---|
| `cd frontend && npx vitest run` | **903 passed / 903**, 88 files |
| `cd frontend && npm run build` (`tsc -b` + vite) | pass |
| `cd frontend && npx tsc -b` | pass (strict, `noUnusedLocals`) |
| `make check` (gates 01–08 + ES/EN parity) | pass, 95 document pairs |
| `cli/.venv/bin/python -m pytest cli/tests/test_validate.py -k data_table_shares` | pass |
| `backend/.venv/bin/python -m py_compile app/engine/report.py tests/test_reports_shares.py` | pass |
| `backend/tests/test_reports_shares.py` (new 067 cases) | **not run** — the suite needs the external BI database (`84.247.161.106:5432` refused the connection from this environment). The cases follow the file's existing fixtures (`shares_workspace`, `workspace`, `truncated_workspace`). |
| `frontend/tests/e2e/data-table.spec.ts` (new 067 cases) | **not run** — Playwright needs the e2e backend and the external database. Two cases were added: shares + totals row at 1280 px, and the totals row after a sort and at 360 px with axe. |
| Screenshots at 360 / 1280 / 1920 in both themes | The repository has no screenshot baseline (`toHaveScreenshot` is unused); the widths and text sizes are covered by `kpi-fit.test.tsx` (1280/1440/1920 × normal/grande/muy_grande) and the e2e case covers 1280 and 360 px with axe. Recorded in research R10. |

## Deviations and notes

## Second round (2026-12-02, production follow-up)

- **A smaller numeral.** `--text-kpi-value` is now `clamp(24px, 2vw, 36px)` in every step and the fit
  floor is 20 px (`KPI_FIT_FLOOR`, gauge 14 SVG units), still with `nowrap`, live measurement, one
  precision step before truncation and the full value in the tooltip. Tests updated at 1280/1440/1920
  and in the three text sizes.
- **The donut/pie legend no longer overflows.** Every negative category is folded into one line below
  «Otros» — `<negative_label> · <n categorías> · <suma> (<participación>)` — never listed one per row;
  the line is a button when «Ver como tabla» exists and opens it ascending (the returns first);
  `negative_label`/`negative_label_en` is a component key in the schema, the CLI test and the docs; a
  label wraps to two lines and then ellipses, so the legend is at most `top_n + 2` lines and the
  caption stays below it.
- **The dialog is no longer limited by the chart.** `ranking`/`table` dialogs now fetch
  `table=1&view=…|view_index=…&page&size&sort&dir&q` from the same data door they came through
  (report, share link, widget) and render `RemoteDataTable`: the counter is the selection's size,
  pages are 50 rows, sort and search run on the engine, and copy/CSV walk every page in batches of
  500 and include the totals row. «Ver todas las filas» and the in-memory full fetch are gone; KPI and
  trend dialogs keep `CardDataTable`. The engine sorts/searches the aggregated rows in Python
  (formula metrics and share aliases included), caps a selection at 50,000 rows (`truncated`) and, for
  direct reports, pages what the BI-ready row cap allowed. No migration, no new route.
- New tests: `frontend/tests/unit/remote-table.test.tsx` (307 rows with `limit: 25`: counter, 7 pages,
  search finding a late row, ascending returns first, copy exporting 307 rows + totals) and the
  backend cases in `backend/tests/test_reports_shares.py` (limit ignored, paging, search + subtotal,
  sort by metric and by share, 422 for a non-ranking view, `view_index`).
- Validation after the second round: **909 / 909 frontend tests**, `tsc -b`, `make check` (all gates,
  95 doc pairs), CLI `test_validate` + `test_schema_descriptions`; backend `py_compile` passes, and the
  backend pytest cases still cannot run here (external BI database unreachable).

## Third round (2026-12-02, negatives decision)

- **The dashboard no longer lists negative categories.** [PieChart.tsx](frontend/src/components/report/charts/PieChart.tsx)
  draws the slices and «Otros» only; negative/zero categories are not in the ring and not in the
  legend (the round-2 folded line is gone). The legend is at most `top_n + 1` lines with
  `line-clamp-2` names.
- **The caption is the one place that names them**: when negatives exist,
  `Incluye devoluciones netas por −1.234,56 USD; ver la tabla` is appended to the card caption and is
  a button that opens the complete table sorted ascending (`data-negative-caption`). `ChartCard`'s
  caption became a node.
- **`negatives: hide | list`** (component key, default `hide`) replaces the round-2 `negative_label`
  pair: `list` shows up to five categories plus `y N más`. It is in the report schema (closed enum),
  the CLI schema test, AUTHORING/RENDERING (ES/EN), the help topic, the starter `PROMPT.md`, the
  regenerated template zip and the Unreleased CHANGELOG entry.
- Tests: 300 rows / 40 negatives → exactly 11 legend lines for `top_n: 10`, no negative category, the
  caption present; all-negative ring draws no legend rows; `negatives: list` → five plus «y N más».
  Frontend suite **911/911**, `tsc -b`, `make check` and the CLI suite pass; backend `py_compile`
  passes and the DB-bound pytest cases remain unrunnable here.

## Fourth round (2026-12-02, the dialog follows the selection)

- **The paged dialog inherits the dashboard's own query**, so the period, the Filtros sheet and every
  cross-filter (several values of one dimension, filters on several dimensions) already reach the
  engine as `filter.*`; the dialog header keeps showing their chips (`data.filters`).
- **Feature 063b's source rule now covers the table**: the request carries `component=<card id>` and
  `backend/app/api/reports.py::_table_data` computes the table without the filter of the dimension
  that names this card (`source.<dim>=<card>`), so the card whose dimension was clicked lists all its
  values with the selected ones marked, while the other cards' tables are narrowed.
- **A row click refreshes in place**: `preserveDialogKeys` keeps `?tabla=`/`?ampliar=` when the
  selection is rewritten (the old rewrite closed the dialog), the row credits the card as the source,
  and `tableRemote`/`RemoteDataTable` refetch as soon as the query changes — the dialog stays open and
  the selected rows are marked.
- Tests: backend cases for `filter.product=P1&filter.product=P2`, the owner table keeping both
  products, and another card's table showing only P1; `preserveDialogKeys` unit cases; row click and
  in-place refresh in `remote-table.test.tsx`. Frontend suite **915/915**, `tsc -b`, `make check` and
  the CLI suite pass; backend `py_compile` passes and the DB-bound pytest cases remain unrunnable here.
- Docs: AUTHORING/RENDERING (ES/EN), the help topic, the starter `PROMPT.md` + regenerated zip and the
  Unreleased CHANGELOG entry describe the behaviour.

## Deviations and notes (first round)

- **No `--kpi-fit-floor` CSS token.** The 22 px floor is `KPI_FIT_FLOOR` in `fitText.ts` (used by the
  component and the tests); a CSS variable with no reader would have been dead configuration. The
  token table in `data-model.md` was updated.
- **The gauge measures with the same pure plan**, not a second hook: `getComputedTextLength()` when
  the browser answers, `estimateTextWidth()` otherwise; the floor is expressed in viewBox units.
- **The dialog's shares need no call-site wiring**: `sharesEnabled()` reads `def.interactions` and the
  component, so `LayoutRenderer`, `ReportViews`, `ReportView`, `SharedDashboard` and `WidgetView` were
  not touched.
- **XLSX is still not offered anywhere in the product** (feature 064's decision); the percent
  formatting is met by the CSV contract (fractions) and documented, as the spec's autonomous decision
  records.
- The 064 test expectations that feature 067 changes (column order, the `previous` column id, the
  copy TSV, the table component's default share column) were updated in
  `frontend/tests/unit/data-table.test.tsx`; nothing else in the existing suite was touched.
- `interactions.data_table_shares: false` turns the dialog's columns off for every card; a table
  component's explicit `shares: true` keeps its own card, and `shares: false` also turns that card's
  dialog off. Documented in the spec's decisions and in `AUTHORING`.
