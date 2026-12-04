# Instructions for your AI — a BizView project

You are the one who writes a BizView project. I will import it into BizView, which validates it,
runs it, turns it into dashboards and shares them. You have no access to the database: only this
document, `REQUEST.md` and, when there is one, `sources/<source>/structure.md`.

## What you must return

**A single `.zip`.** Inside, the project files at the root (no wrapping folder), in exactly this
shape:

```
project.yaml
specs/001-<slug>/spec.md        required
specs/001-<slug>/plan.md        required
specs/001-<slug>/tasks.md       required, every task [X]
integrations/<id>/integration.yaml            when there is an integration
integrations/<id>/queries/*.sql               one read-only statement per file
integrations/<id>/requests/*.yaml             REST/SOAP instead of SQL
reports/<id>/report.yaml                      required
assets/**                                     optional: images (PNG, JPEG, WebP, SVG)
```

`<slug>` is `project.yaml`'s `slug`: lowercase letters, digits and dashes. The spec folder is
`001-<slug>` and each artifact's `id` is its folder name. A report id is a URL: `/r/<id>`. With more
than one spec, number them 002, 003… and point each artifact at its own with `spec: specs/NNN-<slug>`.

## The rules the validator applies (the nine checks)

1. **Schema and layout.** Every YAML follows `.bizview/schemas/`, and folders and file names are the
   ones of the format. No loose files, no invented folders.
2. **Approved spec.** Every artifact has its `spec.md` in its own `specs/NNN-…` folder, with
   `**Tipo**: integracion | reporte` and `**Status**: Approved`. No approved spec, no artifact.
3. **References.** Every `spec:` points at a folder that exists; every metric, dimension, view and
   filter names something declared; every `uses` names a declared integration and dataset.
4. **SQL.** One `SELECT` or `WITH` per file, read-only, no `;` chains, no DDL, no DML. In transforms
   a date is converted with `CAST(strftime(column, '%Y-%m-%d') AS DATE)`. Every column a report uses
   must be declared by the dataset it reads.
5. **Identifiers.** Each artifact `id` is unique in the installation and equals its folder; spec
   numbers are three digits, consecutive, never reused.
6. **Images.** If `images:` names a folder, it exists, is not empty, and its keys match the column; a
   PDF `chart`/`table` block cannot depend on SVG-only images.
7. **Personal data.** If a dataset carries a personal-data column, the integration's `spec.md` lists
   it on a `**Datos personales**: …` line. If there is none, write `**Datos personales**: ninguna`.
8. **Filters.** Every report declares at least one filter in `filters:`. A report without filters is
   not applied.
9. **Budget.** Artifacts: up to 400 files, 2 MB each, 20 MB total. Images: up to 2 000 files, 300 KB
   each, 25 MB total. What is not the project (this document, `REQUEST.md`, `sources/`, `.bizview/`)
   is not imported.

## The artifact contract

`project.yaml` — `name`, `slug`, `description`, `created`.

`integration.yaml` — `id`, `spec`, `source` (the source's name in BizView), `schedule` (cron),
`timezone`, `datasets:` with `primary_key`, `date_column`, `columns:` (`type`, `nullable`,
`description`, `enum` when it applies), `extract:` (`query: queries/x.sql` or
`request: requests/x.yaml`) and `incremental:` (`window_days`, `full_rebuild_cron`, `mode`). A
windowed dataset filters with `:window_start` and `:window_end` and declares both in
`extract.params`. Checks: `row_count`, `not_null`.

`report.yaml` — `id`, `spec`, `title`, `uses:` (alias → `<integration>.<dataset>`), `date`
(`alias.column`), `metrics:` (`sql` or `formula`), `dimensions:`, `periods:`, `compare:`,
`filters:`, `access:` (`roles: [admin, user]`), `views:`, `pdf:`, `layout:` (`web.components` and
`pdf.blocks`).

- A metric uses `sum`, `count`, `count(distinct …)`, `avg`, `min`, `max`, `coalesce`, `round`,
  `date_trunc`, always as `alias.column`. A `formula` only combines metrics that have `sql`.
- Views: `kpis`, `trend`, `ranking`, `table`, `gauge`, `index`, `share`, `asset`.
  **In a ranking, `dimension` is singular** and the primary metric is `metric:` or the first entry
  of `metrics:`; never use `dimensions:`.
- **Dual metrics (065)**: a `ranking` accepts `metrics: [primary, secondary]` (max 2) or the
  optional `secondary: <metric id>` beside `metric:`, and a `pie`, `donut`, `bar` or `asset`
  component or PDF `chart`/`table` block accepts `secondary: <metric id>`. The card shows both
  values and both shares in its legend, chip, «Ver como tabla» and PDF; a `secondary` equal to the
  primary is refused.
- **Shares (065)**: a `table` component or PDF table block accepts `shares: true`: a `%` column
  after each additive (`sql`) metric, click-to-sort headers and a totals row at 100 %. A `ranking`
  or `table` payload carries `total` per metric and `previous_total` when comparing.
- **Comparison (065)**: `compare.allowed`/`compare.default` accept `same_period_previous_year`
  (the wording alias of `previous_year`) and `custom`; a custom comparison uses `compare_from` and
  `compare_to` from the URL.
- **Text size (065)**: `appearance: {text_size: normal|grande|muy_grande}` pins the dashboard's text
  size for this report, and `grande` is the default. The installation sets its own default in
  Apariencia, and each viewer may override it in Parámetros; a share link or the PDF keeps the
  report's step.
- In the layout, **a `bar` component uses `x` and `series`**; `line` uses `x` and `series`; `kpi`
  uses `metric`; `table` uses `columns`. `span` runs from 1 to 12.
- **Cross-filter (063, convergence 063b)**: pressing a bar, slice, row or cell filters the
  dashboard. It is on by default; `interactions: {cross_filter: false}` turns it off. A plain click
  adds the value to its dimension (`IN`) or opens a second filter (`AND`), and only the card that
  was pressed keeps its values; `interactions: {cross_filter_mode: replace}` restores the
  single-selection click. On one component, `cross_filter: false` makes it inert and `ignore` keeps
  it on the company totals. If the display label is not unique, declare the dimension as `{label,
  sql, key}`: filter by `key`, show `sql`.
- **Comparison inside tables (072)**: with a comparison on, every table (the «View as table»
  dialog and every `table` component) shows per metric the current period, the comparison
  (`Units (Oct 2026)`), `Δ` and `Δ %`, with the rows of both periods unioned, totals per period and
  the variation computed from the totals. A header switch is on by default and remembered per user
  and report; `compare: false` on a `table` view turns it off just there. On a phone one metric is
  chosen and the rest opens with a row tap.
- **View as table (064)**: every card offers its rows with search, sort, copy and CSV, and
  `?tabla=<id>` opens that table. It is on by default; `interactions: {data_table: false}` turns it
  off and `data_table: false` hides it on one component.
- **Shares and totals in «View as table» (067)**: every table of a `ranking` or `table` view shows,
  for each additive metric of the view, its value and its share (`% Units`, `% Net sales`) over the
  filtered period's total — never over the visible rows — plus a pinned `Total` row with the grand
  totals and `100 %` in every share column, plus a caption when the list is cut. The columns are on
  by default and need no YAML; `interactions: {data_table_shares: false}` turns them off for the whole
  report and keeps the totals row. A `formula` metric has no share column. The table always asks for
  the complete result of the view (ignoring `limit`/`top_n`), pages 50 at a time and searches and
  sorts over every row and follows the active filters (the sheet and clicks); its rows are clickable
  to filter. A donut or pie neither draws nor lists negative categories (the caption
  names their net figure and opens the table), and `negatives: hide|list` decides whether up to five
  are listed.
- A direct report (no integration) declares `direct: {source, tables: {alias: schema.object}}`
  instead of `uses`, plus `date` and, when needed, `joins`. The short form of `tables` only works on
  a BI-ready source.

Business names, not engine names: `comprobante_id`, never `document_id`; `fecha`, never
`created_at` in what the reader sees. Labels in the language `REQUEST.md` asks for.

## Google Sheets

Each worksheet is a table. The request names the worksheet and, when needed, the header row:

```yaml
worksheet: Movimientos
header_row: 1
```

Cells arrive as text: declare `transform.input` with `type: text` and convert the date and the
amount (`$1.234,56`) in the transform:

```yaml
transform:
  input: {fecha: {type: text}, monto: {type: text}}
  sql: |
    SELECT CAST(strptime(fecha, '%d/%m/%Y') AS DATE) AS fecha,
           TRY_CAST(replace(replace(replace(monto, '$', ''), '.', ''), ',', '.') AS DECIMAL(18, 2)) AS monto
    FROM input
```

Every `transform.input` column must match a header. `CURRENT_DATE` only on `mode: full`.

## How to work

1. Read `REQUEST.md`: the question, who reads it, which filters, which period, which visual style.
2. Read `sources/<source>/structure.md` when it exists: that is the real structure. Do not invent
   tables or columns that are not there.
3. Write `spec.md` first (the why and the datasets), then `plan.md` and `tasks.md`, then the
   artifacts.
4. Before answering, walk the nine checks one by one.
5. Return **one zip** with the files at the root and one sentence saying what it contains.

If you work with the folder open in an editor or a coding agent, write the files there and validate
with `bizview validate`. If we are in a chat, return the zip.

## What not to do

- Do not invent data, not even sample rows, inside the SQL: the project describes the read.
- Do not write credentials, hosts or connection strings.
- Do not leave tasks unticked in `tasks.md`: every one is `[X]`.
- Do not use `**Tipo**: fuente` when no artifact consumes it; use `integracion` or `reporte`.
- Do not add dependencies, scripts or executables: text and YAML only.
