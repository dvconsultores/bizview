# Feature Specification: Shares and totals in «Ver como tabla», and KPI numbers that fit

**Feature Branch**: `067-table-shares-and-kpi-fit`

**Created**: 2026-12-02

**Status**: Ready for planning

**Input**: Production review of `/r/ventas-marca` on 2026-12-02 (desktop 1920 px, text size «grande»):
the KPI «Ventas netas» renders `242,75 mil US` on one line and `D on the next`, because the value
grew with the text-size step and wrapped inside a `span: 3` card — the customer asked for a bigger
*title* and *comparison row* only, and the main number was already the right size. Beside it, «Ver
como tabla» for `Datos: Marcas por unidades top 10` lists `Marca | Unidades | Ventas netas` with no
percentages and no totals, while the donut legend next to it already says `1.484 (7,3 %)`: the table
is poorer than the chart it explains. The customer wants, in every table, units, amount, **% of
units**, **% of amount**, and a final row with **total units** and **total amount**.

Second round, same day (amendment): (3) a donut over a view of 307 customers (`limit: 500`,
`top_n: 10`) prints the top 10, «Otros clientes» and then **every** negative category — dozens of
legend lines that run out of the card and over the caption; the author had raised the `limit` only so
that «Ver como tabla» would list every row. (4) The customer followed up on the KPI: at «normal» the
amount still breaks as `243,71 mil US` / `D`, so the numeral must be smaller than the first round
proposed.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - The KPI number always fits on one line (Priority: P1)

A reader opens a dashboard whose «Ventas netas» card is narrow (three of twelve columns) at «grande»
and reads `242,75 mil USD` on a single line, inside the card, with the unit on the same line. At
«muy grande» the label and the «antes …» figure grow; the numeral keeps one size rule in every step,
shrinks a little when the card is narrow, and only when it can no longer be read does it shorten the
amount one precision step (`242,75 mil USD` → `242,8 mil USD`) before cutting the text short — the
exact value is always in the tooltip.

**Why this priority**: a wrong-looking number is the first thing a customer reports: `242,75 mil US`
+ `D` is unreadable, and it happened in the customer's own report.

**Independent Test**: render the KPI card at 1280, 1440 and 1920 px in the three text sizes with
`242,75 mil USD` and `1.234.567,89 USD`; assert one line, inside the card, the same numeral size in
the three steps, and the full value in the tooltip when the shown text is shortened.

**Acceptance Scenarios**:

1. **Given** any text-size step, **When** the KPI card draws, **Then** the numeral uses the same
   size rule in all three steps (`clamp(24px, 2vw, 36px)` — 36 px at 1920 px) while only the label
   and the comparison row follow the step (the maximized dialog and TV mode keep their own numeral
   sizes).
2. **Given** a `span: 3` card at 1280 px with `242,75 mil USD`, **When** it draws, **Then** the value
   stays on one line, inside the card content box, never splitting the number from its currency code.
3. **Given** a value wider than the card content box, **When** it is laid out, **Then** the numeral
   shrinks until it fits, never below 20 px.
4. **Given** a value that does not fit even at 20 px, **When** it is laid out, **Then** the compact
   format is shortened one precision step (`242,75 mil USD` → `242,8 mil USD`) and, only if still
   too wide, the text is cut short; the full value is the tooltip and the accessible name.
5. **Given** «grande», **When** the comparison row draws, **Then** the badge and «antes …» are 16 px
   and share one line; when the line does not fit, «antes …» moves to a second line and the badge
   never overlaps it.
6. **Given** a `gauge`, `index` or `share` card, **When** its headline number draws, **Then** the
   same fit rule applies (one line, shrink to the floor, precision step, full value in the tooltip).

---

### User Story 2 - Every table shows its shares and its totals (Priority: P1)

A reader opens **Ver como tabla** on the donut «Datos: Marcas por unidades top 10». The table now
reads `Marca | Unidades | % Unidades | Ventas netas | % Ventas netas`, with a pinned final row
`Total | 20.400 | 100 % | 3.317.500 USD | 100 %`, and — because the chart lists 25 of the 143 brands
of the selection — a caption `Mostrando 25 de 143 · los totales incluyen todas las filas`. When a
comparison is active, `Anterior` and `Variación` close the row for the primary metric. The
percentages are computed against the view's grand total for the current filters, exactly the ones
the chart draws, so the donut legend and the table finally agree.

**Why this priority**: the table exists to explain the chart; without shares and totals it shows less
than the chart does, and the customer reads amount and units together.

**Independent Test**: open the table of a donut bound to a two-metric ranking; assert the column
order, that each share equals `value / grand total`, that the totals row carries both grand totals
and `100 %` in both share columns, and that the rows sum to the totals when the list is not
truncated.

**Acceptance Scenarios**:

1. **Given** a `ranking` or `table` view drawn by any component (donut, pie, bar, ranking, table,
   asset), **When** its table dialog opens, **Then** the columns are the dimension(s), then for each
   additive metric of the view its value column followed by its share column (`% Unidades`,
   `% Ventas netas`), then `Anterior` and `Variación` for the component's primary metric when a
   comparison is active.
2. **Given** any share column, **When** its cell draws, **Then** the share is the row value divided by
   that view's payload grand total for the current filters — never by the sum of the listed rows.
3. **Given** a dialog, **Then** a totals row is always present, pinned at the bottom of the scrolling
   area, labelled `Total`, printing the grand total of every additive metric and `100 %` in every
   share column, and it never moves when the rows are sorted.
4. **Given** the dialog, **Then** it shows the complete selection page by page (feature 067's second
   round: `limit` is ignored), so the old truncation caption only appears if the safety cap is reached;
   either way the totals row holds the selection's grand totals.
5. **Given** a metric that is not additive (a formula such as ticket promedio, a ratio, a percent
   metric), **Then** it gets no share column and its totals cell shows the total recomputed over the
   totals, or `—` when it cannot be derived.
6. **Given** a cross-filter or a period change, **When** the table reopens, **Then** the shares and
   the totals follow the filtered payload the chart uses.

---

### User Story 3 - Sort, search, copy and download keep the table honest (Priority: P2)

A reader sorts by `% Ventas netas`, searches `marca`, and compares the `Subtotal de la búsqueda`
row with the pinned `Total`; then copies the table and downloads the CSV and gets the shares as
numbers (`0.073`) in a `pct_unidades` column together with the totals row.

**Why this priority**: shares are only trustworthy if they survive the operations the dialog already
offers; a sort or an export that loses the totals would hide the denominator.

**Independent Test**: sort by a share column; search and assert the subtotal row plus the totals row;
copy and download and assert the share columns, the totals row, the `pct_<metric>` headers and the
fractionary values.

**Acceptance Scenarios**:

1. **Given** the dialog, **When** the reader clicks any header — including a share column — **Then**
   every column sorts ascending → descending → declared order and the totals row stays pinned.
2. **Given** a search that filters rows, **Then** the totals row is kept and a `Subtotal de la
   búsqueda` row is drawn above it with the sum of the listed rows and their share of the grand
   total; with no filter the subtotal row is absent.
3. **Given** **Copiar**, **Then** the TSV carries the share columns and the totals row; **Descargar
   CSV** carries them too, with shares as fractions (`0.073`) and headers `pct_unidades`,
   `pct_ventas_netas`; when the product offers XLSX, share cells are formatted as percent.
4. **Given** a share link without export, **Then** the table keeps its shares and totals row and only
   copy/CSV are hidden.

---

### User Story 4 - The author decides whether the dialog shares (Priority: P2)

An author writing `report.yaml` keeps the defaults (the dialog shows shares with no YAML) or turns
them off for the whole report with `interactions: {data_table_shares: false}`; a `table` component
that already declares `shares: true` keeps its `%` column on the card, and the dialog follows the
report switch. The schema, the CLI validator, the authoring docs (ES/EN), the help topic and the
starter pack all describe the key.

**Why this priority**: the feature must be declarable outside Bizview and refuse wrong YAML before it
reaches a dashboard; the switch is what an author uses when a table is not about shares.

**Independent Test**: validate a project with the key and one with a wrong value; render a report
with the switch off and assert no share column but the totals row; assert the docs and starter PROMPT
mention the key.

**Acceptance Scenarios**:

1. **Given** a `report.yaml` with `interactions.data_table_shares: false`, **Then** every card's
   table dialog drops the share columns and keeps the totals row.
2. **Given** a wrong value (`shares: "no"`), **Then** the CLI validator and the import refuse it.
3. **Given** a `table` component with `shares: true`, **Then** its card keeps the `%` columns of
   feature 065 and the dialog follows the report switch.
4. **Given** the docs (`AUTHORING` ES/EN, `RENDERING`), the help topic «Ver los datos de un gráfico»
   and the starter `PROMPT.md`, **Then** the new key and the default are documented.

### User Story 5 - Pie and donut legends show only what the ring shows (Priority: P1)

A reader opens a donut over 307 customers where 23 have net returns. The legend shows the top 10 and
«Otros clientes» — nothing else. The card caption adds one short line,
`Incluye devoluciones netas por −1.234,56 USD; ver la tabla`, and pressing it opens the complete table
sorted ascending, the returns first. The card keeps the height of the card beside it and the caption
stays below the legend. An author who wants the detail sets `negatives: list`: then up to five
negative categories are listed and a sixth line says `y N más`.

**Why this priority**: the legend currently runs over the caption and into the next section, which
hides the very figures the card is for, and the customer has asked for the negative detail to leave
the dashboard.

**Independent Test**: a donut over a 300-row view with 40 negatives: the legend has exactly
`top_n + 1` lines (top N + «Otros»), no negative category appears, the caption names the net returns,
and the card height equals its neighbour's. With `negatives: list`, five categories plus `y N más`.

**Acceptance Scenarios**:

1. **Given** negative or zero-valued categories, **When** the legend draws, **Then** they are neither
   drawn nor listed (default `hide`): the legend is the slices plus «Otros», at most `top_n + 1`
   lines.
2. **Given** negatives and the default mode, **Then** the card caption adds exactly one line naming
   their net figure and offering the table; the sentence is clickable to open the table ascending and
   is otherwise plain text.
3. **Given** `negatives: list`, **Then** up to five negative categories are listed with their figures
   and one line says `y N más` for the rest; there is no folded summary line.
4. **Given** percentages, **Then** the slices and «Otros» keep dividing by the grand total (so they
   may add to slightly more than 100 % when negatives exist), and no per-category row is created for
   the negatives anywhere in the legend.
5. **Given** a long category name, **Then** it wraps to two lines and then ellipses, and the caption
   stays below the legend.

### User Story 6 - «Ver como tabla» is not limited by the chart (Priority: P1)

A reader opens the table of a view with `limit: 25` over 307 matching rows: the counter says
`307 filas`, the dialog pages 50 at a time (7 pages), the search finds a customer on page 6 and
sorting by amount ascending shows the returns first. Copy and CSV carry all 307 rows plus the totals.

**Why this priority**: the author raised the chart's `limit` only to make the table complete; the
table must be independent of the drawing, or the dashboard pays for the table in lost chart quality.

**Independent Test**: view `limit: 25`, 307 matching rows; counter, pages, search on a late page,
ascending sort, CSV row count.

**Acceptance Scenarios**:

1. **Given** a ranking/table view with any `limit`, **When** its dialog opens, **Then** it requests the
   complete result for the current period and filters (`limit`/`top_n` ignored) and counts every row.
2. **Given** the dialog, **Then** it pages 50 rows at a time; sorting and searching run on the server
   when the selection is above 1,000 rows, and the totals row keeps the grand totals.
3. **Given** a search, **Then** a row on any page is found the same way as one on page 1, and the
   `Subtotal de la búsqueda` row covers every match.
4. **Given** the dialog, **Then** **Ver todas las filas** does not exist — every row is already there
   — and copy/CSV export all rows and the totals, not only the visible page.
5. **Given** a chart with a small `limit`, **Then** its table needs no YAML change.
6. **Given** any active selection — the Filtros sheet, several values of one dimension and filters on
   several dimensions, or clicks on the dashboard — **When** a table dialog opens, **Then** it lists
   only that selection's rows, its totals and shares are the filtered selection's, and its header
   shows the active filter chips.
7. **Given** a table dialog and a click on one of its rows, **Then** the row's value is added to (or
   removed from) the cross-filter, the dashboard and the table refresh **in place** (the dialog stays
   open), and the selected rows are marked.
8. **Given** the card whose dimension was clicked, **Then** its table keeps every value of that
   dimension — like its chart — while the other cards' tables are narrowed by the filter.

### Edge Cases

- A grand total of `0` or `null`: every share is `—`, never `Infinity`, `NaN` or `0 %`.
- A negative category: its share is negative, printed in the negative token, and it is never
  excluded from the totals row.
- A list that is not truncated has no caption and its totals row is still the grand total, never the
  sum of the rows (the two agree only when nothing is `Otros` or filtered).
- A formula metric whose inputs are not in the view cannot be recomputed over the totals: its totals
  cell is `—`.
- A trend table: no share columns, but a totals row with the sum of the buckets for an additive
  metric (the buckets' sum must equal the payload total).
- A KPI table: unchanged from feature 064 (metric, value, previous, change, sparkline series).
- The numeral also shrinks inside the maximized dialog when the dialog content box is narrower than
  the value, and TV mode keeps its own size rule.
- A value that is text (`format: text`): kept on one line, shrunk, then truncated; never split.
- Share columns on a phone (360 px): the table scrolls horizontally as today, the first column stays
  frozen, and the totals row stays pinned at the bottom.
- The comparison row with a very long previous figure at «muy grande»: the badge keeps its size,
  «antes …» takes the second line, the card grows only as much as the row needs.
- A pie where every category is negative: no ring, the empty text, and only the caption line (no
  legend rows); with `negatives: list`, up to five categories plus `y N más`.
- A selection above the safety cap (50,000 rows): the dialog says it is showing the first 50,000 and
  the totals stay the selection's.
- A direct report: the dialog pages the rows its BI-ready source allowed (row cap), never more.
- A search with no match: the counter says 0 and the totals row stays (no subtotal row).
- A cross-filter on a dimension the view does not group by: the table narrows without adding a
  column for it; the chip still names it.
- Several values of one dimension arrive as repeated `filter.<dim>` parameters; the table shows their
  union, and removing one inside the dialog keeps the rest.
- The dialog of the source card shows its dimension's other values but its totals are computed without
  its own dimension's filter, exactly like its chart.

## Requirements *(mandatory)*

### Functional Requirements

**A. KPI numerals always fit**

- **FR-001**: the KPI numeral MUST use one size rule in every text-size step —
  `clamp(24px, 2vw, 36px)` (36 px at 1920 px); the text-size steps MUST change only the KPI label and
  the comparison row. The maximized dialog and TV mode keep their own numeral sizes.
- **FR-002**: the numeral MUST never wrap and MUST never split a number from its unit or currency
  code (`white-space: nowrap`, no word breaking).
- **FR-003**: the numeral MUST shrink to fit its card content box, measured live as the card changes
  size, down to a floor of **20 px**; the value size MUST be equal across the three text-size steps
  (only the label and the comparison row differ).
- **FR-004**: below the floor the compact format MUST drop one precision step
  (`242,75 mil USD` → `242,8 mil USD`) before the text is cut short, and the full value MUST be the
  tooltip and the accessible name.
- **FR-005**: at «grande» the comparison row (delta badge and «antes …») MUST be **16 px** on one
  line; when it does not fit, «antes …» MUST wrap to a second line and the badge MUST never overlap
  it. «Normal» and «muy grande» keep their steps (13 px and 22 px).
- **FR-006**: the `gauge`, `index` and `share` headline numbers MUST apply the same size rule, floor,
  precision step and tooltip.
- **FR-007**: no numeral, label or comparison row MAY cause horizontal page scroll at 360 px, and a
  card's minimum height MUST stay as today so rows keep their rhythm.
- **FR-008**: the KPI table dialog (metric, value, previous, change, sparkline) MUST stay unchanged.

**B. Shares and totals in «Ver como tabla»**

- **FR-009**: a `ranking` or `table` view MUST expose in its table dialog, in this order: the
  dimension column(s); then, for **each additive metric of the view**, its value column followed by
  its share column (`% Unidades`, `% Ventas netas`); then, when a comparison is active, `Anterior`
  and `Variación` for the component's primary metric. This holds whatever component draws the view
  (donut, pie, bar, ranking, table, asset).
- **FR-010**: every share MUST be the row value divided by the view's payload grand total for the
  current filters (the same `total` the chart uses), never by the sum of the listed rows.
- **FR-011**: a totals row MUST always be present, pinned at the bottom of the dialog's scrolling
  area (sticky), labelled `Total`, printing the grand total of every additive metric and `100 %` in
  every share column; sorting MUST NOT move it.
- **FR-012**: the dialog MUST show the selection's row count (its page counter and «N filas»), and
  the old truncation caption MAY only appear when the engine's safety cap was reached. A payload that
  reports a truncated list keeps the grand totals and, when it knows the count, says how many rows the
  selection has; it never counts the drawn rows as if they were the whole selection.
- **FR-013**: every column — including the share columns — MUST sort ascending → descending →
  declared order, and the totals row MUST stay put.
- **FR-014**: search MUST keep the totals row and, when it filters rows, add a
  `Subtotal de la búsqueda` row above it with the sum of the listed rows and their share of the grand
  total; with no filter no subtotal row is drawn.
- **FR-015**: a metric that is not additive (a formula such as ticket promedio, a ratio, a percent
  metric) MUST get no share column; its totals cell MUST show the total recomputed over the totals,
  or `—` when it cannot be derived.
- **FR-016**: **Copiar** and **Descargar CSV** MUST include the share columns, every row of the
  selection (not only the visible page) and the totals row. CSV
  MUST carry shares as fractions (`0.073`) with the headers `pct_<metric id>` (e.g. `pct_unidades`);
  when the product offers XLSX, share cells MUST be formatted as percent. A share link without export
  keeps the shares and the totals row and hides copy/CSV.
- **FR-017**: a `table` component keeps its feature-065 behaviour (`shares: true` adds a `%` column
  per additive metric on the card); in «Ver como tabla» the share columns are **on by default** and
  need no YAML.
- **FR-018**: the report MUST accept `interactions.data_table_shares: false` to turn the dialog's
  share columns off for every card while keeping the totals row; an explicit `shares: false` on a
  `table` component turns them off for that card's dialog and card.
- **FR-019**: the KPI table MUST stay unchanged; the trend table MUST keep no share column but add a
  totals row for its additive metric.
- **FR-020**: the definition MUST state which metrics are additive, and the ranking/table/trend
  payloads MUST carry the per-metric grand total and the selection's row count, so the web can
  decide the share columns without guessing.
- **FR-021**: the schema (`interactions.data_table_shares`), the CLI validator, `docs/AUTHORING.md`
  and `docs/es/AUTHORING.md`, `docs/RENDERING.md` and `docs/es/RENDERING.md`, the help topic «Ver los
  datos de un gráfico» (ES/EN) and the starter pack `PROMPT.md` MUST document the new key and the
  defaults, and `bizview-starter-template.zip` MUST be regenerated.
- **FR-022**: every new visible text MUST exist in Spanish and English.
- **FR-023**: the CHANGELOG MUST record the change under **Unreleased**, and the constitution MUST
  NOT change.
- **FR-024**: negative or zero-valued categories MUST stay out of the ring and, by default, out of
  the legend entirely — no per-category lines and no summary line. When they exist the card caption
  MUST add one line naming their net figure (`Incluye devoluciones netas por <amount>; ver la tabla`),
  and that sentence MUST open the complete table sorted ascending when the card offers a table.
- **FR-025**: the legend MUST never exceed `top_n + 1` lines in the default mode; a long name MUST
  wrap to two lines and then ellipse; the card caption MUST stay below the legend.
- **FR-025a**: a `pie`/`donut` component MUST accept `negatives: hide | list` (default `hide`); `list`
  MUST show at most five negative categories plus `y N más`, and MUST be documented in the schema, the
  CLI validator, the docs (ES/EN), the help topic and the starter pack.
- **FR-026**: the table dialog of a `ranking`/`table` view MUST request the complete result for the
  current period and filters, ignoring `limit` and `top_n`, and MUST show the selection's row count.
- **FR-027**: the dialog MUST page 50 rows at a time; sorting (`sort`/`dir`) and search (`q`) MUST run
  on the server when the selection exceeds 1,000 rows, with the engine returning `row_count`, `total`,
  `previous_total` and the search `subtotal`.
- **FR-028**: **Ver todas las filas** MUST disappear; copy and CSV/XLSX MUST export every row and the
  totals row, not only the visible page.
- **FR-029**: `negatives` MUST be part of the report schema and the CLI validator as a closed enum,
  and the docs (AUTHORING/RENDERING + `es/`), help topic and starter PROMPT MUST describe it.
- **FR-030**: the safety cap (50,000 rows) MUST be visible in the dialog, and a direct report MUST page
  what its BI-ready row cap allowed.
- **FR-031**: a table dialog MUST reflect the active selection — the Filtros sheet, the period and every
  cross-filter, including several values of one dimension and filters on several dimensions — in its
  rows, totals, shares and header chips.
- **FR-032**: pressing a row MUST add or remove that value from the cross-filter, keep the dialog open
  and refresh it in place (the address keeps `?tabla=`/`?ampliar=`), marking the selected rows.
- **FR-033**: the table of the card that owns the clicked dimension MUST keep every value of that
  dimension, like its chart (feature 063b's source rule), while other cards' tables are filtered.

### Key Entities

- **View payload**: `total` per metric for the filtered selection (the denominator of every share),
  `previous_total` when comparing, `row_count` (rows in the selection when the list is truncated);
  a `table` row's columns carry `additive: true` for metrics that can be shared.
- **Metric definition**: `additive` (a `sql` metric the engine can total) versus a formula metric
  (derived: no share column, its total recomputed over the totals).
- **Data-table model**: columns with `shareOf` (the metric a share column divides by) and `additive`;
  a pinned totals row; an optional search subtotal row; the truncation caption's numbers.
- **KPI fit**: the base numeral size rule, the floor (22 px), the compact precision steps, and the
  full value kept as the tooltip.
- **Report interactions**: `data_table_shares` beside `data_table` and `cross_filter`.
- **Table payload (server)**: one page of the complete selection with `row_count`, `total`,
  `previous_total`, `subtotal` while searching, `page`, `size`, `sort`, `dir`, `q`, the request's
  `component` (the owning card) and the view's columns (with `additive`).
- **Dialog request**: the dashboard's own selection query (`period`, `compare`, `filter.*`,
  `source.*`) plus `table=1`, `view`/`view_index`, `component`, paging and search.
- **Negative caption**: the summed figure of the negative categories and the opening direction
  (`asc`) of the table it opens; the component's `negatives` mode (`hide` or `list`).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: in 100 % of the tested widths (1280, 1440 and 1920 px) and text sizes, `242,75 mil USD`
  and `1.234.567,89 USD` draw on one line inside a `span: 3` KPI card, with the numeral at the same
  size in the three text sizes and the full value available as the tooltip.
- **SC-002**: the comparison row at «grande» is 16 px and never overlaps the badge; «antes …» moves to
  a second line when there is no room.
- **SC-003**: a donut bound to a two-metric ranking opens a table with
  `Marca | Unidades | % Unidades | Ventas netas | % Ventas netas`, shares equal `value / grand total`
  (±0,01), a pinned totals row with both totals and `100 %`, and the truncation caption on a cut list.
- **SC-004**: with a cross-filter applied, the dialog's total, shares and totals row follow the filter;
  without one, the unfiltered total is used.
- **SC-005**: sorting any column leaves the totals row in place and in the same figures; a search adds
  the subtotal row and keeps the totals row.
- **SC-006**: copy and CSV contain the share columns and the totals row; CSV shares are fractions with
  `pct_<metric>` headers.
- **SC-007**: a formula metric gets no share column and its totals cell shows the recomputed value; a
  non-derivable metric shows `—`.
- **SC-008**: `interactions.data_table_shares: false` removes every share column and keeps the totals
  row; the schema and the CLI validator refuse a wrong value.
- **SC-009**: no horizontal page scroll at 360 px with the dialog open; the first column stays frozen
  and the totals row pinned; axe reports no new violation.
- **SC-010**: a donut over a 300-row view with 40 negatives draws exactly `top_n + 1` legend lines (top
  N + «Otros»), no negative category at all, a caption naming the net returns, the same card height as
  its neighbour's, and nothing overlapping the caption.
- **SC-011**: a dialog over a view with `limit: 25` and 307 matching rows shows `307 filas`, 7 pages,
  finds a row on page 6 through the search, orders the negatives first when sorted ascending, and its
  CSV has 307 rows plus the totals row.
- **SC-012**: the KPI numeral is never above 36 px on the dashboard and the same size in the three
  text sizes, and at 1280/1440/1920 px `242,75 mil USD` and `1.234.567,89 USD` stay on one line.
- **SC-013**: with `marca = REVEEX` and two products selected by click, every table dialog lists only
  that selection's rows, its totals match the KPI cards, the header shows the filter chips, and a
  click on a third product inside the dialog adds it (`producto IN (a, b, c)`) while the dialog stays
  open; the products card itself keeps all its products, with the selected ones marked.

## Assumptions

- The backend already emits `total` / `previous_total` for `ranking` and `table` views (feature 065);
  the only payload additions are the metric `additive` flag, the trend's total and the selection's
  `row_count` when a list is truncated.
- "Additive metric" means a metric declared with `sql`; a formula metric is derived and gets no share
  column, but its total is still computed over the selection's totals by the engine.
- The share columns' internal value is percentage points (e.g. `7.3`), so the dialog, the PDF and the
  card of feature 065 keep one representation; the CSV converts it to a fraction (`0.073`) because a
  spreadsheet needs the number, not the label.
- The precision step applies to compact forms only (amounts from 100 000 up); a smaller value that
  does not fit at the floor is truncated directly.
- The dialog's share columns do not need YAML: `data_table_shares` only exists to turn them off.
- XLSX is still not offered anywhere in the product (feature 064 decision), so the percent formatting
  requirement is met by the documented CSV contract; adding a new export format is out of scope.
- The fit rule is measured live in the browser; the tests cover the calculation with fixed measured
  widths and the layout at the three viewports.
- No database migration is needed.
- The dialog's complete result is capped at 50,000 rows (a safety bound, shown to the reader); a direct
  report pages what its BI-ready source's row cap allowed.
- The negative caption's figure comes from the payload rows the chart already received; the table it
  opens is the engine's complete, paged result. With `negatives: list` the five shown categories are
  those the payload already carries.

## Decisiones tomadas (modo autónomo)

- [specify] decision — the numeral keeps one rule in every step and «grande»'s comparison row becomes
  16 px, while «normal» stays 13 px and «muy grande» stays 22 px: the brief fixes only the «grande»
  figure, and one step above «grande» must remain a step above it.
- [specify] decision — the truncated caption's denominator comes from a payload `row_count`; an older
  payload without it prints `Mostrando 25 filas · los totales incluyen todas las filas` instead of
  pretending 25 is everything.
- [specify] decision — `interactions.data_table_shares: false` governs every dialog; a `table`
  component's explicit `shares: true` keeps ruling its own card (feature 065), so an author can have
  shares on a card and not in the dialog only by setting `shares: false` with the report switch on.
  Keeping the two switches independent is the smallest rule that does not silently change 065.
- [specify] decision — the trend dialog gains a totals row only when the metric is additive and the
  payload carries its total; a trend of a formula metric keeps no totals row, like its card.
- [specify] decision — the search subtotal sums the listed rows (it is a subtotal of the search, not
  of the selection) and divides by the payload's grand total, so `Subtotal` and `Total` are directly
  comparable.
- [specify] decision — the dialog's share header is `% <metric label>` (`% Unidades`) as the brief
  writes it; the card keeps feature 065's `% de <label>` wording.
- [specify] decision — the second round lowers the numeral to `clamp(24px, 2vw, 36px)` and the floor
  to 20 px: the customer's follow-up («the amounts need to be smaller», still split at «normal») says
  the first round's 28–44 px was still too big for a `span: 3` card.
- [specify] decision — the table dialog asks the engine for its own paged payload (`table=1`,
  `view`/`view_index`, `page`, `size`, `sort`, `dir`, `q`) instead of the in-memory view: that is what
  makes `limit` irrelevant, keeps one page in memory and lets the count be the selection's. KPI and
  trend dialogs keep the in-memory table (they have no cut to lift).
- [specify] decision — the negatives leave the legend by default (the customer's decision after
  seeing «Vendedores por monto»); `negatives: list` is the escape hatch, capped at five categories plus
  «y N más», and the caption is the only place that names their total. The caption sentence is
  clickable only when the card offers «Ver como tabla»; otherwise it is plain text.
- [specify] decision — the safety cap for one dialog selection is 50,000 rows; above it the dialog says
  so and the totals remain the selection's. A direct report pages what its BI-ready row cap returned.
- [specify] decision — the dialog inherits the dashboard's own selection query instead of rebuilding
  it: `period`, `compare`, `filter.*` and `source.*` are exactly what the charts receive, so "the same
  filtered selection" is true by construction. The only new parameter is `component`, which lets the
  engine apply feature 063b's source rule to the table.
- [specify] decision — applying a cross-filter from inside the dialog keeps `?tabla=` and `?ampliar=`
  in the address; the previous rewrite dropped them and closed the dialog, which the requirement
  ("refreshes in place") rules out.
- [specify] decision — XLSX stays out of scope for the reason recorded in feature 064.
