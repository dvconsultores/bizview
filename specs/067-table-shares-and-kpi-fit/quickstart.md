# Quickstart — 067-table-shares-and-kpi-fit

Validation guide. It links the design instead of repeating it: payload fields and model rules are in
[data-model.md](./data-model.md), decisions in [research.md](./research.md).

## Prerequisites

- Repository root `/home/andres/vsCodeProjects/bizview`.
- Frontend dependencies installed (`frontend/node_modules`), backend virtualenv with the suite
  dependencies (`backend/.venv`), and the external test database configured as the existing suites
  expect (the e2e run needs it; the unit suites do not).
- No migration is part of this feature: `alembic upgrade head` must not move.

## 1. Suites that must pass

```bash
# Frontend unit suite (no backend, no database)
cd frontend && npm test

# Type-check + build (the tokens and the new modules must compile)
cd frontend && npm run build

# Backend payload tests
cd backend && .venv/bin/python -m pytest tests/test_report_payloads.py -q

# Repository gates (vocabulary, dead code, dependencies, routes, migrations, settings, version,
# markdown) plus the ES/EN document parity
make check
```

Expected: the new cases in `frontend/tests/unit/data-table.test.tsx`, `kpi-fit.test.tsx` and
`text-size.test.tsx` pass; the parity gate accepts the new `AUTHORING`/`RENDERING` pairs; the migration
gate reports no new revision.

## 2. KPI numeral (User Story 1)

1. Run the dashboard on a report with a `span: 3` KPI (`ventas-marca` equivalent) or open the storybook
   fixture used by `kpi-fit.test.tsx`.
2. At 1280, 1440 and 1920 px and with each text size (Parámetros → **Tamaño de texto** →
   Predeterminado / Normal / Grande / Muy grande), check `242,75 mil USD` and `1.234.567,89 USD`:
   - one line, unit never separated;
   - the numeral is never above 36 px and keeps its size across the three steps; the label and the
     «antes …» line change;
   - at «grande» the badge and «antes …» are 16 px; narrowing the card until it no longer fits moves
     «antes …» to a second line, never under the badge.
3. Narrow the card (browser devtools) until the numeral shrinks; below the 20 px floor the text
   becomes `242,8 mil USD` and finally an ellipsis, with the full value in the tooltip.

Expected: no wrapped value, no horizontal scroll at 360 px, tooltip carries the exact value.

## 3. Shares and totals (User Story 2)

On a report whose ranking view declares two metrics (`metrics: [unidades, ventas_netas]` or
`metric:` + `secondary:`) and whose donut draws it:

1. «Ver como tabla» → columns `Marca | Unidades | % Unidades | Ventas netas | % Ventas netas`.
2. Each share equals `value / total` (the donut legend's own percentage, same denominators).
3. The pinned last row prints `Total`, both grand totals and `100 %` in both share columns, and does
   not move when a header is sorted.
4. The dialog carries **every** row of the view — whatever `limit` the chart has — shows the counter
   as the selection's size («307 filas»), pages 50 at a time, and sorts/searches on the server (a row
   on page 6 is found by the search). Above 50,000 rows it says it is showing the first 50,000.
5. Apply a cross-filter: the shares, the row count and the totals follow the filtered payload
   (compare with the donut and the KPI). With `marca = REVEEX` selected, a products table lists only
   REVEEX products; with two products selected, press a third row inside the dialog and assert it is
   added to the selection and the dialog stays open (chips in its header update).
6. Type in the search box: the totals row stays and `Subtotal de la búsqueda` appears above it with
   the sum of the matched rows and their share of the grand total.
7. `Copiar` and `Descargar CSV`: the share columns and the totals row are present; the CSV's share
   headers are `pct_unidades` / `pct_ventas_netas` and the cells are fractions (`0.073`).
8. A formula metric (e.g. ticket promedio) has no share column; its totals cell shows the recomputed
   value (or `—`).

### Donut and pie legends (second round)

1. A donut over a 300-row view with 40 negative categories draws exactly `top_n + 1` legend lines
   (top N + «Otros»): no negative category and no summary row in the legend.
2. The caption reads `Incluye devoluciones netas por −…; ver la tabla`; pressing it opens the table
   sorted ascending, the negatives first.
3. `negatives: list` on the component lists up to five negative categories plus `y N más`; a long
   category name wraps to two lines and then ellipses, and the caption stays below.

## 4. Author switch (User Story 4)

```yaml
interactions:
  data_table_shares: false
```

1. Reopen the same dialog: no share column, totals row still present.
2. Validate the project with `bizview validate` (CLI): pass. Change the value to `"no"`: the CLI and
   the import refuse it.
3. A `table` component with `shares: true` keeps its `%` column on the card.

## 5. Help, docs and starter pack

- Help → «Ver los datos de un gráfico» explains the share columns, the totals row and the truncation
  caption (ES and EN).
- `docs/AUTHORING.md` §"See the data as a table" and `docs/RENDERING.md` name
  `interactions.data_table_shares` and its default; `docs/es/` mirrors them.
- `cli/bizview_cli/workspace_template/…/PROMPT.md` mentions the switch; `make starter-template`
  rewrites `bizview-starter-template.zip` and `git status` shows it updated in this change.

## 6. Visual and accessibility check (where a browser and backend are available)

```bash
cd frontend && npm run e2e -- tests/e2e/data-table.spec.ts
```

Expected: the dialog shows the share columns and the totals row at the project's viewports; axe
(`@axe-core/playwright`) reports no new violation; the first column stays frozen and the totals row
pinned at 360 px, in both themes.

## 7. CHANGELOG and constitution

- `CHANGELOG.md` has one **Added** entry under **Unreleased** describing the shares/totals and the KPI
  fit, with the feature numbers (067).
- `.specify/memory/constitution.md` is unchanged (`git diff` on it is empty).
