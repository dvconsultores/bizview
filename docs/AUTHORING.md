🇬🇧 English · 🇪🇸 [Español](es/AUTHORING.md)

# Authoring a Bizview project

Bizview runs what you write; it does not write it. This document is the whole contract: the folder,
the request, the schemas, the rules, the validation step, and one complete example at the end.

You can follow it by hand, or hand the pack to any AI — the pack's `PROMPT.md` says the same rules
in the form an agent needs.

## 0. The starter pack

You do not have to write the folder from nothing. **Proyectos → Nuevo proyecto → Descargar paquete
inicial** builds `bizview-starter-<slug>.zip` on the server, and that zip is the folder described in
§2 with the name you typed, the language you picked and, when you choose one, the source's structure.

```text
PROMPT.md            the rules for your AI, self-contained: works pasted into a chat
REQUEST.md           the brief you fill in
project.yaml         name, slug, created
specs/001-<slug>/    the integration's spec, plan and tasks (kind: integration)
specs/002-<slug>-reporte/   the report's own spec (kind: report)
integrations/<id>/   integration.yaml + queries/example.sql (omitted for a direct report)
reports/<id>/        report.yaml
sources/<name>/      structure.md + structure.json, when a source was chosen
.bizview/            schemas/*.json and preset.yaml — what the validator checks
CONTENIDO.md / CONTENTS.md            what every file is for, in Spanish and English
QUE-HACE-BIZVIEW.md / WHAT-BIZVIEW-DOES.md   what import and apply do, in both languages
CLAUDE.md, AGENTS.md                 PROMPT.md's text for tools that read a folder
```

The rendered project validates with zero errors: what is left to write is marked `REEMPLAZA` /
`REPLACE`. `make starter-template` publishes the same pack with placeholders as
[bizview-starter-template.zip](../bizview-starter-template.zip), and
`bizview init project "<name>" [--source <s>]` writes it from a terminal. One source, three outputs.

### Paste it into a chat

`PROMPT.md` is written to survive a copy-paste: paste it, paste the filled `REQUEST.md`, paste
`sources/<name>/structure.md` when you have one, and ask for the project. The answer must be **one zip
with the project files at the root**. With a coding tool, open the folder instead: `CLAUDE.md` and
`AGENTS.md` carry the same rules.

## 1. The five steps

| # | Step | Screen or command |
|---|---|---|
| 1 | Add the source | **Fuentes de datos → Nueva**, then **Probar** |
| 2 | Generate its structure | **Estructura → Generar estructura**, or `bizview describe "<source>" --pack --out .` |
| 3 | Download the starter pack | **Proyectos → Nuevo proyecto → Descargar paquete inicial**, or `bizview init project "<name>"` |
| 4 | Fill `REQUEST.md` and hand it to your AI | any chat or coding tool |
| 5 | Import the zip and apply | **Proyectos → Importar proyecto**, then **Aplicar** |

`bizview validate` is optional and never skipped by the product: the import runs the same validator
before it writes the draft.

`bizview describe` prints structure only — table names, column names, types, row counts. It never
returns rows, and no credential ever appears in its output.

Feature 052: the same content is on the source page — **Fuentes de datos → «source» → Estructura**
— with **Descargar estructura (.md)** and **(.json)**, or from the terminal. Press **Generar
estructura con IA** first and the pack carries the logical tables, fields, relations and notes an
author's AI needs (see [REPORTS.md](./REPORTS.md)).

```bash
bizview describe "Origen ERP" --pack --out .   # writes sources/<name>/structure.md + structure.json
```

The two files are the pack's: `structure.md` follows the template in
`pack/bizview-starter-pack/bizview-starter/sources/<nombre>/structure.md`, and `structure.json`
carries the same content with a `pack` header. Your notes in **Observaciones** and the personal-data
flags travel in both.

## 2. The folder

```text
mycompany/                          the workspace, one per organisation
├── bizview.yaml                    manifest: the name
├── bizview.lock                    written by `bizview validate --write-lock`
├── REQUEST.md                      what you want, for whom, with which filters
└── projects/<slug>/                one BI project per folder
    ├── project.yaml                name, slug, description
    ├── specs/NNN-<name>/           spec.md (+ plan.md, tasks.md, checklists/)
    ├── integrations/<id>/          integration.yaml + queries/*.sql | requests/*.yaml
    ├── reports/<id>/               report.yaml
    ├── distributions/<id>.yaml     scheduled sends (recipients by role only)
    └── assets/                     images a report shows (PNG/JPEG/WebP/SVG)
```

A **project** is what Bizview imports, applies and versions. Its `slug` is lowercase letters,
digits and hyphens.

## 3. The request

`REQUEST.md` is for you and your AI; the product never reads it. One page:

```md
# Panorama cripto

## Question
What does the crypto market look like in the last snapshot, and how did it move in the window?

## Reader
The trader on a phone, first thing in the morning.

## Decisions
- Ranking by market cap, top 10.
- Fear & greed and altseason index as two KPI tiles.
- Money in USD.

## Out of scope
- Historical prices beyond the window.
- Personal data: none of these sources has any.
```

## 4. The specification

Every project folder carries **lite specs**. `spec.md` is the only mandatory file:

```md
# Mercado cripto

**Tipo**: integracion
**Status**: Approved

Carga cada 30 minutos la última captura del mercado: capitalización, volumen, dominancia,
miedo/codicia y el índice de altseason.

**Fuente**: CoinMarketCap
**Tablas**: assets, global_metrics, fear_greed, altcoin_season
```

- The kind line is `**Tipo**: fuente | integracion | reporte | distribucion` (`**Type**: source |
  integration | report | distribution` is accepted too).
- `**Status**: Approved` is what allows artifacts to exist: no approved spec, no artifact.
- `plan.md`, `tasks.md`, `research.md`, `data-model.md`, `quickstart.md` and `checklists/*.md` are
  optional for an imported project. Use them when the work is big enough to plan.
- Numbers are three digits per project, consecutive, never reused.

## 5. The artifacts

### Integration — `integrations/<id>/integration.yaml`

```yaml
id: mercado-cripto               # unique across the whole workspace
spec: specs/001-mercado-cripto   # the spec that owns it, inside this project
source: CoinMarketCap            # the source's name in Bizview
schedule: "*/30 * * * *"         # cron, in the installation's timezone unless `timezone:` says
datasets:
  assets:
    primary_key: [snapshot_at, symbol]
    date_column: snapshot_at
    columns:
      snapshot_at: {type: timestamptz, nullable: false}
      symbol: {type: text, nullable: false}
      price: {type: numeric}
    extract: {query: queries/assets.sql}
    incremental: {mode: full}
```

- One read-only statement per file in `queries/` (a single `SELECT` or `WITH`, no `;` chains).
- `incremental.mode: full` replaces the window; `incremental.mode: window` keeps what is there and
  adds.
- A REST/SOAP source uses `requests/*.yaml` instead of SQL.
- Never a credential and never a row of real data in the repository.

### Report — `reports/<id>/report.yaml`

```yaml
id: panorama-cripto
spec: specs/002-panorama-cripto
title: Panorama cripto
uses:
  assets: mercado-cripto.assets
date: assets.snapshot_at
metrics:
  market_cap: {label: Capitalización, format: currency, better: higher, sql: sum(assets.market_cap)}
dimensions:
  symbol: {label: Moneda, sql: assets.symbol}
views:
  - {id: kpis, type: kpis, metrics: [market_cap]}
  - {id: tabla, type: table, dimensions: [symbol], metrics: [market_cap], limit: 10}
```

- `uses` maps a local alias to `<integration-id>.<dataset>`; `sql` reads it as `alias.column`.
- A metric may be `sql` or a `formula` over other metrics.
- `views` are what the reader sees: `kpis`, `trend`, `ranking`, `table`, `gauge`, `index`, `share`,
  `asset`.
- `labels` prints the numbers permanently: `true` on a `bar`, `line` or `area` puts the value at the
  end of each mark (hidden when it does not fit); `values`, `percent` or `both` on a `pie`/`donut`
  chooses what each slice prints. Without it, values appear on hover or tap in a chip with the name,
  the value and the share.
- A report over an existing table without ETL declares `direct:` instead of `uses:` (see
  [REPORTS.md](./REPORTS.md) for the direct-source contract). When the source is
  **BI-ready** (the super user declared what it exposes) a table needs no column list: write
  `alias: schema.object` and the columns come from the source's own structure, exactly what the
  structure pack shows you.

  ```yaml
  direct:
    source: Almacén ventas
    tables:
      v: reporting.v_ventas_dia     # columns read from the source
      p: reporting.dim_producto
  joins:
    - {left: v.producto_id, right: p.id}
  date: v.fecha
  materialize: none               # none | daily (daily: the figure is stored once a day)
  ```

  The declaration is the whole truth: an object outside it is refused when you validate, and again
  when the report renders. Choose an integration instead when the origin is transactional, when you
  need history, cross-source joins or heavy transformation — a BI-ready source is for data another
  process already shaped.

### Distribution — `distributions/<id>.yaml`

```yaml
id: envio-semanal
spec: specs/003-envio-semanal
report: panorama-cripto
subscriptions:
  - frequency: weekly
    weekday: 1
    hour: 7
    period: mtd
    recipients: {roles: [admin], lists: ["Gerencia comercial"]}
    attach_pdf: true
    link_days: 7
```

Recipients are **roles** and **list names**, never addresses: a project is committed to Git, and a
list of customers is personal data the installation owns (constitution II). `lists:` names the
mailing lists created in **Listas de correo** — the same name may exist as a personal list of
somebody and as a shared one, and the shared one wins. On apply, a name with no list in the
installation is refused and the message names it, so the project keeps saying what it needs. The
validator refuses an `@` anywhere in `recipients:`: *addresses are not allowed in a distribution;
name a list instead*.

### Images — `assets/`

A report shows pictures two ways:

```yaml
images:
  coins: {folder: assets/coins, key: symbol, fallback: initial}
  logos: {column: assets.logo_url, key: symbol, fallback: initial}
```

- `folder:` reads the file named after the row's key inside the project (`BTC.png`, `btc.jpg`,
  `BTC.webp`, `BTC.svg`), ≤ 300 KB each and ≤ 25 MB per project, and travels in the export.
- `column:` names a column whose value is a URL: the worker downloads it once, keeps it in the
  installation's image cache (90 days by default) and rewrites the value, so the reader's phone
  never calls the third party.
- Without a file, or with `fallback: none`, the tile draws the initial and a palette colour.

## Click to filter (feature 063, convergence 063b)

Any mark that stands for **one value of a dimension** filters the dashboard when pressed: a bar, a
slice, a ranking row, a dimension cell in a table or an `asset` card. It is the same filter as the
Filtros sheet (`filter.<dimension>=<value>`), so the URL, PDF/CSV and email keep it.

A plain click **accumulates** (the default since 063b): another value of the same dimension joins the
selection (`IN`), a value of another dimension opens a second filter (`AND`), and clicking a selected
value removes only that value. Ctrl/Cmd-click and long-press are the same gesture. `cross_filter_mode:
replace` restores 063's single-selection click, where a value of another dimension replaced the
previous one.

Only the card that was clicked keeps its unfiltered-by-own-dimension data (it highlights the chosen
marks, dims the rest); **every other card is filtered**, including another card on the same
dimension. The chip row shows the state and `Limpiar` removes every filter. "Others", totals and the
trend are not clickable.

```yaml
interactions:
  cross_filter: true          # default; false turns clicking off for the whole report
  cross_filter_mode: add      # default; replace = a plain click replaces the selection

layout:
  web:
    components:
      - {id: brands, type: bar, view: brands, category: brand}
      - {id: total, type: kpi, view: summary, metric: net_sales, cross_filter: ignore}
      - {id: note, type: text, text: "...", cross_filter: false}

dimensions:
  product:
    label: Product
    sql: products.name
    key: products.product_code   # filter by code, show the name
```

- `cross_filter: false` makes that component inert.
- `cross_filter: ignore` keeps it out of cross-filtering: it still shows the company total when the
  reader clicks another card.
- A dimension is filterable even when it is not listed in `filters:`; that list only decides what the
  sheet offers.
- The source card is per dimension: it follows the last click on that dimension. A reload or a
  shared link carries no source, so every card is filtered and the chips show the state.
- An id that is not a dimension of the report is refused with 422.

## See the data as a table (feature 064)

Every data card offers **View as table**: the rows it already draws, with search, sorting, a row
counter, **Copy** and **Download CSV**. The dialog is shareable as `?tabla=<component id>` and also
opens from the table icon beside **Enlarge**, a double-click on the card or `T` on a focused card.
A truncated ranking or table offers **View all rows** (up to 1,000, 50 per page).

```yaml
interactions:
  data_table: true            # default; false hides the entry points for the whole report

layout:
  web:
    components:
      - {id: brands, type: bar, view: brands, category: brand}
      - {id: internal, type: table, view: detail, data_table: false}
```

- `data_table: false` hides the menu item, the icon, the double-click and `T` for that component.
- Share links keep the table; copy and CSV are hidden when the report disables export.

## A second metric on the same card (feature 065)

A `ranking` view draws one metric by default. `metric:` stays valid and still names the primary
metric — the one that orders the rows, and the only geometry the card draws. The view also accepts
`metrics: [<primary>, <secondary>]` (at most two). `secondary: <metric id>` is the same second
metric for a view written with `metric:`. A `secondary` equal to the primary is refused.

```yaml
views:
  - {id: ranking, type: ranking, dimension: symbol, metrics: [market_cap, volume_24h], limit: 10}
layout:
  web:
    components:
      - {id: cartera, type: donut, view: ranking, category: symbol, value: market_cap, secondary: volume_24h}
```

A `pie`, `donut`, `bar` or `asset` component — and a `chart` or `table` block of the PDF — accepts
the same `secondary: <metric id>`. The card keeps drawing the primary metric; the secondary is a
text companion in the legend, the value chip, «Ver como tabla» and the PDF legend, written as
`<primary value> (<share> %) · <secondary value> (<share> %)`. The payload carries both metrics and
both shares per row (`secondary_value`, `secondary_share`), plus `total` per metric — and
`previous_total` when a comparison runs. The `total` is the filtered selection, so a `limit` or a
cross-filter changes the rows, never the denominator.

## Share columns in a table (feature 065)

A `table` component or PDF table block accepts `shares: true`: a `%` column follows each additive
(`sql`) metric, its header sorts by click, and the totals row prints 100 %. A `formula` metric has
no share column. Every header sorts ascending, descending and then the declared order; `sort:` only
sets the initial one.

```yaml
views:
  - {id: detalle, type: table, dimensions: [symbol], metrics: [market_cap, volume_24h]}
layout:
  web:
    components:
      - {id: detalle, type: table, view: detalle, shares: true, totals: true}
```

## Shares and totals in every table dialog (feature 067)

**View as table** shows, for a `ranking` or a `table` view drawn by any component (donut, pie, bar,
ranking, table, asset), the dimension column(s), then for **each additive metric of the view** its
value column followed by its share column (`% Unidades`, `% Ventas netas`), and then `Anterior` and
`Variación` for the component's primary metric when a comparison runs. Every share divides by the
view's `total` — the filtered selection, the same denominator the chart uses — never by the listed
rows. A **totals row** is always present, pinned at the bottom: `Total`, the grand total of each
additive metric and `100 %` in each share column. A `formula` metric gets no share column and its
totals cell shows the total recomputed over the totals (or `—` when it cannot be derived).

The dialog never inherits the chart's `limit` (feature 067): it asks the engine for the **complete**
result of the view over the current period and filters, shows the row counter as the selection's size
(«307 filas») and pages it 50 rows at a time. It follows the **active selection** — the period, the
Filtros sheet and every cross-filter, including several values of one dimension and filters on
several dimensions — so with `marca = REVEEX` a products table lists only REVEEX products and its
totals are the filtered selection's. The dialog header shows the active filter chips, and pressing a
row adds (or removes) that value from the cross-filter, refreshing the table in place. Like its
chart, the table of the card whose dimension was clicked keeps every value of that dimension, with
the selected ones marked. Every column sorts (shares included) and the search runs
on the server, so a row on page 6 is found like one on page 1; copy and CSV export every row and the
totals row, never just the visible page. A chart can keep a small `limit` — the table needs no YAML to
be complete. KPI and trend tables keep feature 064's behaviour; a trend adds a totals row for an
additive metric.

Pie and donut legends show only what the ring shows (feature 067): categories with a negative or
zero value are not drawn and are **not listed** — no per-category rows and no summary row. They remain
in «Ver como tabla» (open it sorted ascending to see them) and in the totals. Because the percentages
and «Otros» keep dividing by the grand total, slices plus «Otros» may add to slightly more than
100 %; only in that case the card caption says `Incluye devoluciones netas por −1.234,56 USD; ver la
tabla`, and the sentence is clickable to open the table. The legend is therefore at most `top_n + 1`
lines, and a long name wraps to two lines and then ellipses.

`negatives: hide | list` (a `pie`/`donut` component key, default `hide`) keeps the detail if the author
wants it: `list` shows up to five negative categories plus `y N más`.

The dialog's share columns are on by default and need no YAML. To turn them off for the whole report:

```yaml
interactions:
  data_table_shares: false    # default true; the totals row stays
```

- `data_table_shares: false` removes every share column from the dialogs; the totals row remains.
- A `table` component keeps its own `shares: true` (feature 065) for the card; `shares: false` on a
  table component also turns the dialog's share columns off for that card.
- Copy and CSV carry the share columns and the totals row. In the CSV a share is a fraction under
  `pct_<metric>` (`pct_unidades` = `0.073`), so a spreadsheet can average it.
- KPI dialogs are unchanged; a trend dialog has no share column but prints a totals row for an
  additive metric.
```yaml
layout:
  web:
    components:
      - {id: cartera, type: donut, view: ranking, category: symbol, value: market_cap,
         top_n: 10, negatives: hide}
```

## Compare a table with the previous period (feature 072)

When the report's comparison is anything other than `none`, every table shows the comparison
period: the **View as table** dialog of any card and every `table` component. Charts keep their
current geometry. For each metric the table prints, in this order, the current value, the
comparison value (header labelled with its month or range, e.g. `Unidades (oct 2026)`), the
difference `Δ` and the variation `Δ %`; the share columns of feature 067 stay and are computed on
the current period only. A variation is green when it goes the good way and red when it does not
(`better: lower` is honoured), always with an arrow; a metric with no previous value says
**Nuevo**, and both zero says `—`.

The rows are the **full outer union** of both periods: a product sold only before the current
period appears with current `0` and `−100 %`. Every active filter, parameter and cross-filter
applies to both periods; the comparison shifts only the dates. Totals are printed for current,
previous and `Δ`, and the variation of the totals is computed from the totals, never by summing
row percentages; a non-additive metric (`formula`, a distinct count) is recomputed over the whole
selection for each period. Every new column sorts, the limit applies after the union and the
caption says `Mostrando N de M filas` when it cuts.

A switch in the table header, **Comparar con período anterior** / **Comparar con año anterior**,
is on by default, hidden when the report does not compare, and remembered per user and report.
A view can opt out:

```yaml
views:
  - {id: detalle, type: table, dimensions: [producto], metrics: [unidades, monto], compare: false}
```

Under 640 px the first column is sticky, a segmented control picks one metric, the table shows
current, previous and `Δ %` for it, and `Δ` plus the share columns open with a row tap. CSV carries
the comparison columns with the period in the header; the PDF table keeps current, previous and
`Δ %` (and `Δ` when the width allows).

## Compare with another period (feature 065)

`compare.allowed` and `compare.default` accept `none`, `previous_period`, `previous_year`,
`same_period_previous_year` and `custom`. `same_period_previous_year` is the explicit wording of
`previous_year` — the engine path is the same — and Parámetros labels it «Mismo trimestre del año
anterior» or «Mismo mes del año anterior» when the period is a quarter or a month.

`custom` adds **Comparar con → Rango personalizado**: the reader chooses two dates and the URL
carries `compare_from` and `compare_to`. KPIs, rankings and tables show `Anterior` from that range;
when it has no data, the KPI says «Sin datos en el período de comparación» instead of a delta.

```yaml
periods: {default: qtd, allowed: [qtd, mtd, ytd]}
compare:
  default: same_period_previous_year
  allowed: [previous_period, same_period_previous_year, custom]
```

## Dashboard text size (feature 065)

The dashboard's text scale is three named steps, never a free-form size: `normal` (the scale the
product had before this feature), `grande` (the default) and `muy_grande` (one step above). A report
pins its own with `appearance.text_size`; the schema validates the enum.

```yaml
appearance:
  text_size: grande        # normal | grande | muy_grande
```

The installation sets the default in **Administración → Apariencia**, «Tamaño de texto de los
tableros»; a report's `appearance.text_size` overrides it, and the viewer may override both in
**Parámetros → «Tamaño de texto»** (Predeterminado / Normal / Grande / Muy grande). The viewer's
choice is saved on their account for every dashboard, survives sessions, and «Predeterminado»
returns to the report's step — or the installation's when the report declares none. It is not a URL
parameter: a share link, a widget and the PDF resolve without the viewer, so they keep the step the
report and the installation define.

## 6. Validate

```bash
bizview validate --write-lock
```

The same validator the server runs, over the same JSON Schemas in `cli/bizview_cli/schemas/` — that
is why a project that validates here applies there. These are the nine checks the pack's `PROMPT.md`
names, in the same order:

- the YAML against its schema, and the folders against the layout;
- that every artifact has an approved spec in its own project;
- that every `spec:` points at a folder that exists, and every reference resolves;
- that SQL is a single read-only statement, and every column a report uses is declared by the
  dataset it reads;
- unique ids across the workspace, spec numbers, image folders and their keys;
- the `images:` sets exist, are not empty, and are not SVG-only when a PDF block draws them;
- that no dataset carries a column flagged as personal data without the integration's spec listing
  it under `**Datos personales**:` (the same gate the server applies before applying a project);
- that every report declares at least one filter — a **warning** here, because a report already
  running keeps validating, but the server will not apply a project whose report offers none;
- that the two import allowances hold: artifacts (400 files, 2 MB each, 20 MB) and images (2 000
  files, 300 KB each, 25 MB), counted apart so a logo set never spends what the specs need.

`--write-lock` writes `bizview.lock` with a hash per file, so an apply can prove nothing changed
after validation. A failure is written to `problems.json`:

```json
[{"file": "projects/panorama/reports/panorama-cripto/report.yaml",
  "path": "/metrics/market_cap/sql",
  "code": "unknown_column",
  "message": "assets.market_cap no existe en el dataset assets",
  "fix": "usa una de: price, volume_24h"}]
```

`--live` also runs each query against the source (structure and counts only) when the installation
lets the CLI reach it. The server's own gate, **Volver a comprobar**, is the same check: a query or
request that has not passed it since its last change keeps the project from being applied.

## 7. Import and apply

**Proyectos → Importar** takes the zip of the project folder. It maps what it finds, reports
collisions, validates again and shows the tree before anything is applied. **Aplicar** creates a
version composed with the other applied projects and starts the schedule. Nothing runs before that.

The details, including the CLI equivalents and the collision rules: [IMPORT.md](./IMPORT.md).

## 8. A worked example

The pieces below are the `coinmarketcap` project: one integration with four datasets joined on
`snapshot_at`, and a report that shows a KPI row, a trend, a ranking and a table.

`specs/001-mercado-cripto/spec.md`

```md
# Mercado cripto

**Tipo**: integracion
**Status**: Approved
**Fuente**: CoinMarketCap
**Tablas**: assets, global_metrics, fear_greed, altcoin_season
```

`integrations/mercado-cripto/queries/assets.sql`

```sql
SELECT captured_at AS snapshot_at, symbol, price_usd AS price,
       market_cap_usd AS market_cap, volume_24h_usd AS volume_24h
FROM public.crypto_assets
```

`integrations/mercado-cripto/integration.yaml` — the dataset from §5 with four entries: `assets`,
`global_metrics`, `fear_greed`, `altcoin_season`, each with its `primary_key`, its `columns` and its
`extract.query`.

`reports/panorama-cripto/report.yaml`

```yaml
id: panorama-cripto
spec: specs/002-panorama-cripto
title: Panorama cripto
description: Mercado de criptomonedas en la última captura
uses:
  assets: mercado-cripto.assets
  global_metrics: mercado-cripto.global_metrics
  fear_greed: mercado-cripto.fear_greed
  altseason: mercado-cripto.altcoin_season
joins:
  - {left: assets.snapshot_at, right: global_metrics.snapshot_at, type: left}
  - {left: global_metrics.snapshot_at, right: fear_greed.snapshot_at, type: left}
  - {left: fear_greed.snapshot_at, right: altseason.snapshot_at, type: left}
date: assets.snapshot_at
metrics:
  market_cap: {label: Capitalización, format: currency, sql: sum(assets.market_cap)}
  dominance: {label: Dominio de la cartera, format: percent,
              formula: market_cap / total_market_cap * 100}
  altseason_index: {label: Índice altseason, format: integer, sql: max(altseason.value)}
dimensions:
  symbol: {label: Moneda, sql: assets.symbol}
periods: {default: last_7_days, allowed: [last_7_days, last_30_days, mtd, ytd]}
views:
  - {id: kpis, type: kpis, metrics: [market_cap, dominance, altseason_index]}
  - {id: tendencia, type: trend, dimensions: [snapshot_at], metrics: [market_cap]}
  - {id: ranking, type: ranking, dimensions: [symbol], metrics: [market_cap], limit: 10}
  - {id: tabla, type: table, dimensions: [symbol], metrics: [market_cap, volume], limit: 50}
```

Then:

```bash
bizview validate --write-lock     # problems.json empty
```

and **Proyectos → Importar** with the zip, **Aplicar**, **Compartir**.

The product's own test suite keeps this project as a fixture
(`backend/tests/fixtures/projects/coinmarketcap/`), so the example is not illustrative: it is
rendered on every run.
