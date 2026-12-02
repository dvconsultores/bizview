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
   size rule in all three steps (`clamp(28px, 2.6vw, 44px)`) while only the label and the comparison
   row follow the step (the maximized dialog and TV mode keep their own numeral sizes).
2. **Given** a `span: 3` card at 1280 px with `242,75 mil USD`, **When** it draws, **Then** the value
   stays on one line, inside the card content box, never splitting the number from its currency code.
3. **Given** a value wider than the card content box, **When** it is laid out, **Then** the numeral
   shrinks until it fits, never below 22 px.
4. **Given** a value that does not fit even at 22 px, **When** it is laid out, **Then** the compact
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
4. **Given** a truncated list, **Then** the totals row still holds the grand totals and, above the
   rows, a caption reads `Mostrando 25 de 143 · los totales incluyen todas las filas`; after **Ver
   todas las filas** the caption disappears and the totals do not change.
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

## Requirements *(mandatory)*

### Functional Requirements

**A. KPI numerals always fit**

- **FR-001**: the KPI numeral MUST use one size rule in every text-size step —
  `clamp(28px, 2.6vw, 44px)`; the text-size steps MUST change only the KPI label and the comparison
  row. The maximized dialog and TV mode keep their own numeral sizes.
- **FR-002**: the numeral MUST never wrap and MUST never split a number from its unit or currency
  code (`white-space: nowrap`, no word breaking).
- **FR-003**: the numeral MUST shrink to fit its card content box, measured live as the card changes
  size, down to a floor of **22 px**; the value size MUST be equal across the three text-size steps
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
- **FR-012**: a truncated list MUST keep the grand totals and show a caption
  `Mostrando 25 de 143 · los totales incluyen todas las filas`; to say `143` the payload MUST report
  how many rows the current selection has, and when that number is unavailable the caption MUST omit
  the denominator rather than count the drawn rows. After **Ver todas las filas** the caption
  disappears and the totals do not change.
- **FR-013**: every column — including the share columns — MUST sort ascending → descending →
  declared order, and the totals row MUST stay put.
- **FR-014**: search MUST keep the totals row and, when it filters rows, add a
  `Subtotal de la búsqueda` row above it with the sum of the listed rows and their share of the grand
  total; with no filter no subtotal row is drawn.
- **FR-015**: a metric that is not additive (a formula such as ticket promedio, a ratio, a percent
  metric) MUST get no share column; its totals cell MUST show the total recomputed over the totals,
  or `—` when it cannot be derived.
- **FR-016**: **Copiar** and **Descargar CSV** MUST include the share columns and the totals row. CSV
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
- [specify] decision — XLSX stays out of scope for the reason recorded in feature 064.
