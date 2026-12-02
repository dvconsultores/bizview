# Feature Specification: Honest shares, dual metrics and chart rendering fixes

**Feature Branch**: `065-shares-dual-metrics-and-chart-fixes`

**Created**: 2026-12-01

**Status**: Ready for planning

**Input**: Owner brief of 2026-12-01 after the customer review of `/r/ventas-marca`: the donut's
"Otros" slice is built from the view's truncated rows instead of the grand total; percentages are
shares of the drawn slices, not of the selection; amount and units are never shown together; a
horizontal bar chart grows without bound in Firefox after a filter; value chips are clipped by the
card; chart and KPI type is too small on desktop; and "current quarter vs the same quarter last
year" is not an option, nor is any custom comparison range.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Every percentage is against the selection's grand total (Priority: P1)

A reader opens a report whose ranking view has `limit: 10` and whose donut has `top_n: 6`. The donut
legend says `Otras marcas 42.310 USD (31,7 %)`, where «Otras marcas» is the whole remainder of the
filtered selection — not ranks 7–10 — and every slice percentage divides by total sales, so the
legend percentages add up to 100 %.

**Why this priority**: a share that is not a share of the total is a wrong number, and wrong numbers
are the one thing a dashboard may not show.

**Independent Test**: build a ranking payload over 250 categories with `limit: 10`, open a donut with
`top_n: 10`, and assert that «Otros» equals `total − top 10` and that the shares sum to 100 %.

**Acceptance Scenarios**:

1. **Given** a `ranking` view, **When** its payload is built, **Then** it carries `total` per metric
   for the filtered selection (and `previous_total` when a comparison applies).
2. **Given** a `table` view, **When** its payload is built, **Then** it carries `total` per metric
   and, when comparing, `previous_total`.
3. **Given** a pie or donut whose `top_n` is smaller than the view's rows, **When** it draws, **Then**
   «Otros» is `total − sum(top_n)` and no «Otros» slice is drawn when that remainder is ≤ 0.
4. **Given** a negative category, **When** the ring draws, **Then** it is left out of the ring and
   listed under the legend, as today.
5. **Given** a cross-filter, **When** the selection narrows, **Then** the total, the shares and
   «Otros» follow the filter (they come from the same filtered payload).
6. **Given** a radius, bar, ranking, value chip or PDF chart, **Then** its percentages use the same
   total.
7. **Given** a pie/donut whose `top_n` is lower than the view's `limit`, **When** the project is
   validated, **Then** no `layout_chart_unsuitable` warning is raised for that reason.

### User Story 2 - Amount and units on the same card (Priority: P1)

A chart or ranking shows `Monto 10.000 USD (15 %) · Unidades 500 (10 %)` in its legend row, its value
chip, «Ver como tabla» and the PDF legend. A table can switch on a `%` column after each additive
metric and sort by any column.

**Why this priority**: the owner reads amount and units together; a chart that only shows one makes
the reader open another card to reconcile.

**Independent Test**: author a ranking with `metrics: [monto, unidades]` and a donut with
`secondary: unidades`; assert both values and both shares in legend, chip, table view and PDF.

**Acceptance Scenarios**:

1. **Given** a `ranking` view with `metrics: [primary, secondary]` (or `metric:` plus `secondary:`),
   **Then** the payload carries both metrics and both shares for every row.
2. **Given** a `pie`, `donut`, `bar`, `asset` or `ranking` with `secondary: <metric id>`, **Then** the
   payload computes the secondary metric for the same rows.
3. **Given** a card with a secondary metric, **When** the legend, chip, «Ver como tabla» or PDF legend
   draws, **Then** it shows `<primary value> (<share> %) · <secondary value> (<share> %)`.
4. **Given** a `table` component with `shares: true`, **Then** a `%` column follows each additive
   metric, its header sorts by click asc/desc, `sort:` is the initial order, and the totals row
   prints 100 %.

### User Story 3 - Charts keep their size and tooltips stay on top (Priority: P2)

After a filter leaves three bars, the card keeps its height and every bar keeps a 12–28 px band; the
value chip follows the pointer above the card and flips at the viewport edge; chart titles, KPI
values, labels and delta badges are readable on a 1280 px desktop.

**Why this priority**: the drawing bugs make a correct payload unreadable, and the owner reported
them as defects.

**Independent Test**: on Firefox, apply and clear a filter on a horizontal bar chart with 1, 2 and 10
rows; assert band ≤ 28 px and stable card height. Hover a mark at a card edge; assert the chip is
visible and on top.

**Acceptance Scenarios**:

1. **Given** a horizontal bar chart with few categories, **Then** the bar band is clamped to
   `[12px, 28px]` and the plot height is `rows × band + gaps`, capped by the card.
2. **Given** the same guard for vertical bars, **Then** bars never stretch past the card either.
3. **Given** a hovered mark, **Then** the value chip is rendered in a portal on `document.body`, is
   fixed-positioned with the `overlay` z-index token, flips to stay in the viewport, and is never
   clipped by an `overflow: hidden` card; inside the maximized dialog it portals into the dialog.
4. **Given** desktop ≥ 1024 px, **Then** chart/card titles are `text-xl`, KPI values
   `clamp(32px, 3vw, 56px)`, KPI labels 18 px semibold and the comparison row 18 px with the
   previous value in ink and tabular figures, all from design-system tokens.
5. **Given** the reader picks **Tamaño de texto → Muy grande** in Parámetros, **Then** KPI labels and
   the comparison row are 22 px, chart titles `text-2xl` and legend/axis text is +2 px; the choice
   survives a reload without appearing in the URL and every dashboard follows it.

### User Story 5 - The reader chooses how large the dashboard text is (Priority: P2)

A reader who finds the KPI cards small picks **Tamaño de texto** in Parámetros: **Normal**,
**Grande** (the installation's default) or **Muy grande**, or **Predeterminado** to follow the
report and the installation. The choice is saved to the account for every dashboard, survives a
reload, never appears in the URL, and does not change a shared link, a widget or the PDF. A report
may pin its own step with `appearance: {text_size}` in `report.yaml`; the super user sets the
installation default in Administración → Apariencia.

**Why this priority**: the KPI labels and the «antes …» figure were too small to read at a glance,
and one fixed scale cannot serve a desktop screen and a phone.

**Independent Test**: in Parámetros choose each step; assert the KPI label, the comparison row,
chart titles and legend/axis text; reload and assert persistence; open the share link and the PDF
and assert the default step; check no horizontal scroll at 360 px in all three steps.

**Acceptance Scenarios**:

1. **Given** a report with no `appearance`, **When** it loads, **Then** the installation default
   (`grande`) applies, or another one if the super user changed it in Apariencia.
2. **Given** a report declaring `appearance.text_size: normal`, **When** the viewer has no
   preference, **Then** the report draws `normal`; the viewer's own choice overrides it.
3. **Given** the Parámetros sheet, **Then** **Tamaño de texto** is a chip row after **Paleta** and
   **Tema** with Predeterminado, Normal, Grande and Muy grande; the choice is saved per account and
   is not serialised in the URL.
4. **Given** a share link, a widget or the PDF, **Then** the report/installation step applies, never
   the viewer's.
5. **Given** 360 px, **Then** any step keeps KPI cards, legends and titles inside their card with no
   horizontal scroll (the step clamps one level down below 480 px).

### User Story 4 - Compare with the same period last year, or any range (Priority: P2)

In Parámetros the reader picks «Trimestre en curso» and «Mismo trimestre del año anterior», or
«Comparar con → Rango personalizado» and two dates. The URL carries the choice; KPIs, rankings and
tables show `Anterior` from that range; when the comparison range has no data the KPI says «Sin datos
en el período de comparación» instead of an empty delta.

**Why this priority**: the comparison the business asks for every quarter is not expressible today.

**Independent Test**: choose quarter + same quarter previous year and assert the request and the
`Anterior` figures; choose a custom range and reload the URL; choose a range with no data and assert
the message.

**Acceptance Scenarios**:

1. **Given** the period is a quarter or a month, **Then** the comparison select offers «Mismo
   trimestre del año anterior» / «Mismo mes del año anterior» as the label of the previous-year
   comparison; the engine path is unchanged.
2. **Given** `compare: custom`, **Then** `compare.allowed` accepts it, the sheet offers two dates,
   and the URL carries `compare_from` and `compare_to`.
3. **Given** a custom comparison range, **Then** the meta line shows that range and KPIs, rankings and
   tables show its `Anterior` figures.
4. **Given** a comparison range with no data, **Then** the KPI card shows «Sin datos en el período de
   comparación» and no delta.

### Edge Cases

- A donut with `top_n` equal to the number of positive categories has no «Otros».
- All categories negative: the ring is empty and the legend lists them; no «Otros».
- `total = 0` or `null`: shares are `null`, never `Infinity` or `NaN`.
- A secondary metric equal to the primary is refused by the validator.
- A `secondary` id that is not declared is an error card in the web renderer, refused by the CLI.
- `shares: true` on a view with only formula metrics adds no share column (not additive).
- A custom comparison range longer than the custom period limit is refused with the period error.
- A comparison range that ends after the current range's end is still accepted (the author decided
  the dates); only start ≤ end and the length cap are enforced.
- A table with `shares: true` and `totals: false` still prints shares; the totals row appears only
  when `totals` is on and the engine sent `totals`.
- Chip portal: a chart inside a dialog that itself scrolls; the chip must follow the dialog's box.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: every `ranking` and `table` payload MUST carry `total` per metric over the filtered
  selection, and `previous_total` when a comparison applies; they MUST be cached with the view.
- **FR-002**: `pie`/`donut` MUST compute «Otros» as `total − sum(top_n)` and MUST not build it from
  the truncated rows; no «Otros» when the remainder is ≤ 0.
- **FR-003**: every percentage shown for a view (pie/donut slice and legend, bar radius/labels/args,
  ranking share, value chip, «Ver como tabla», PDF tables and legends) MUST divide by that view's
  `total`.
- **FR-004**: the CLI MUST stop warning `layout_chart_unsuitable` for a `top_n` smaller than the
  view's `limit` on pie/donut.
- **FR-005**: `secondary: <metric id>` MUST be an optional component key for `pie`, `donut`, `bar`,
  `asset`; a ranking view MUST accept `metrics: [primary, secondary]` while `metric:` stays valid.
- **FR-006**: legend rows, value chip, «Ver como tabla» and PDF legends MUST show both metrics as
  `<primary value> (<share> %) · <secondary value> (<share> %)` when a secondary exists.
- **FR-007**: a `table` component MUST accept `shares: true`, adding a `%` column after each additive
  metric; every column header MUST sort by click (asc → desc → declared order), `sort:` being the
  initial order; the totals row MUST print 100 % on share columns.
- **FR-008**: horizontal bar charts MUST use a fixed bar band `clamp(12px, …, 28px)`; the plot height
  MUST be `rows × band + gaps`, capped by the card; the chart area MUST be `min-height: 0; flex: 1 1
  auto` with an explicit `max-height`; the same guard MUST apply to vertical bars.
- **FR-009**: the value chip MUST render through a portal (on `document.body`, or into the maximized
  dialog), fixed-positioned at the pointer, with the `overlay` z-index token, flipping to stay inside
  the viewport, never clipped by an `overflow: hidden` ancestor.
- **FR-010**: type scale MUST be defined as design-system tokens: chart/card titles `text-lg` →
  `text-xl` from 1024 px, KPI value `clamp(32px, 3vw, 56px)`, KPI label 18 px semibold, comparison
  row 18 px with the previous value in ink and tabular figures.
- **FR-016**: dashboard text size MUST be three named steps (`normal | grande | muy_grande`),
  applied through one `data-text-size` attribute on the report area so every card, chart, table and
  the maximized dialog follow; `grande` is the default, `muy_grande` is 22 px on KPI label and
  comparison row, `text-2xl` chart titles and +2 px legend/axis text.
- **FR-017**: the resolution order MUST be installation default (Administración → Apariencia) →
  report override (`appearance.text_size` in `report.yaml`) → viewer choice.
- **FR-018**: the viewer's choice MUST be a Parámetros chip row after Paleta and Tema (with
  Predeterminado), saved per account for all dashboards, never a URL parameter, and MUST NOT change
  share links, widgets or PDFs. A step MUST clamp one level down below 480 px so nothing overflows
  at 360 px.
- **FR-011**: the comparison presets MUST accept `same_period_previous_year` as the explicit
  previous-year choice for a quarter or month, with «Mismo trimestre/mes del año anterior» in
  Parámetros and in the meta line; the engine path MUST be the existing `previous_year`.
- **FR-012**: `compare.allowed` MUST accept `custom`; the Parámetros sheet MUST offer two dates; the
  URL MUST carry `compare_from`/`compare_to`; KPIs, rankings and tables MUST show `Anterior` from
  that range.
- **FR-013**: when the comparison range has no data, KPI cards MUST show «Sin datos en el período de
  comparación» and no delta.
- **FR-014**: schema, CLI validator, `docs/AUTHORING.md` (+ `docs/es/`), `docs/RENDERING.md`, help
  topics, starter pack `PROMPT.md` and the regenerated template zip MUST describe the new keys.
- **FR-015**: the constitution MUST NOT change.

### Key Entities

- **View payload**: `total` / `previous_total` maps (`metric id → number | null`); a ranking's
  `items[]` carry `value`, `share`, and optional `secondary_value` / `secondary_share`; a table's
  `columns[]` carry `additive: true` for metrics that can be shared.
- **Component**: the web/PDF component keys `secondary` and `shares` beside the existing `top_n`,
  `totals`, `sort`.
- **Selection**: `period`, `current`, `compare`, `previous`, plus the custom comparison range; the URL
  keys `compare_from`, `compare_to`.
- **Design tokens**: `overlay` z-index, the type-scale tokens, and the three `data-text-size` steps.
- **Text size setting**: installation `appearance_settings.text_size`, report `appearance.text_size`,
  and the viewer's account preference (NULL = Predeterminado).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: in a report of 250 categories with a `limit: 10` ranking and a `top_n: 6` donut, the
  donut's «Otros» equals the selection total minus the six drawn values, and the legend percentages
  sum to 100 % (±0,1).
- **SC-002**: with a cross-filter applied, the total and every share change with the filter; a
  report with no cross-filter shows the unfiltered total.
- **SC-003**: a card with a secondary metric shows both values and both shares in four places
  (legend, chip, table view, PDF) with no extra request.
- **SC-004**: on Firefox, a horizontal bar chart with 1, 2 and 10 rows keeps a band between 12 and
  28 px and the same card height before and after applying and clearing a filter.
- **SC-005**: a value chip hovered at any card edge is fully visible and paints above neighbouring
  cards.
- **SC-006**: quarter + «Mismo trimestre del año anterior» compares against the same quarter a year
  earlier; a custom comparison range round-trips with page reload; an empty comparison range shows
  the message and no delta.
- **SC-007**: snapshots at 360, 1280 and 1920 px in both themes show the new type scale and no
  clipping.
- **SC-008**: each of the three text-size steps changes the KPI label, comparison row, chart titles
  and legend/axis text as specified; the choice persists across dashboards and sessions, resolves
  installation → report → viewer, leaves the URL, share links and PDF unchanged, and produces no
  horizontal scroll at 360 px.

## Assumptions

- «Otros» is computed from the payload's grand total and the drawn values; values that are `null` or
  ≤ 0 do not enter the ring (negative categories are listed under the legend, as the product does
  today).
- "Additive metric" means a metric declared with `sql` (an aggregation the engine can total); a
  formula metric is derived and gets no share column.
- The secondary metric is a text companion, not a second geometry: charts keep drawing the primary
  metric only, so a card never becomes two charts.
- `same_period_previous_year` is a wording/URL alias of `previous_year`, not a new engine path.
- A custom comparison range is bounded by the same `MAX_CUSTOM_DAYS` as a custom period.
- The design-system tokens live in the frontend theme layer; components read tokens, not literals.
- No database migration was needed for shares; the text-size feature adds one small migration
  (`appearance_settings.text_size` default `grande`, `app_user.text_size` nullable).
- "Today's scale" for `normal` means the sizes the product shipped before this feature; `grande`
  is the scale of FR-010.
