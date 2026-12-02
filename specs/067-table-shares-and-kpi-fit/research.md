# Research — 067-table-shares-and-kpi-fit

Phase 0 decisions. Each one is a choice made before designing, with the alternative that was
rejected. Dates refer to the brief of 2026-12-02 and the code as it stands after features 064 and 065.

## R1 — Where the KPI numeral size comes from

**Decision**: the numeral reads one token, `--text-kpi-value: clamp(24px, 2vw, 36px)`, declared once
in `:root` of `frontend/src/index.css` and exposed as `text-kpi-value` in `tailwind.config.js`. The
three `[data-text-size]` steps stop touching it (they already only change the label/comparison tokens
today; the size rule itself is the one that changes): label `normal` 13 px / `grande` 18 px /
`muy grande` 22 px, comparison row `normal` 13 px / `grande` **16 px** / `muy grande` 22 px, phone
(< 480 px) one step down as today.

**Rationale**: the second round of the brief fixes the numeral at `clamp(24px, 2vw, 36px)` in every
step (the first round's 28–44 px still broke `243,71 mil US` / `D` at «normal»); feature 065's
`clamp(32px, 3vw, 56px)` at 1920 px computes 56 px, which is what overflows a `span: 3` card. One token in `:root` is already "one size rule";
the fix is its value plus the fit hook, not a new per-step matrix.

**Alternatives considered**: a per-step numeral token matrix (rejected: it is exactly the bug);
fluid `font-size: min(...)` in CSS (rejected: the browser cannot know whether the *formatted string*
fits, only the box).

## R2 — How the numeral shrinks to fit

**Decision**: a small hook plus a pure function.

- `frontend/src/lib/fitText.ts` exposes
  `fitPlan({ texts, widths, available, base, floor }) → { index, size, truncated }` where `widths[i]`
  is the rendered width of `texts[i]` at `base`:
  - if `widths[0] ≤ available` → `{index: 0, size: base, truncated: false}`;
  - else `size = max(floor, floor(base × available / widths[0]))`; if that is `≥ floor`, use it;
  - if it is below `floor`, try the next precision text (`texts[1]`) at `base`;
  - when no text fits at `floor`, `{index: last, size: floor, truncated: true}` and the renderer
    applies `text-overflow: ellipsis`.
- `frontend/src/lib/useFitText.ts` wraps it: a `ResizeObserver` on the content box, a hidden-by-layout
  measurement (`scrollWidth` of an `inline-block; white-space: nowrap` span, with the inline
  `font-size` reset to the computed base first), and an imperative `font-size` write. It returns
  `{ ref, textRef, text, truncated }`; the caller keeps the full value in `title` and
  `aria-label`.
- The KPI card renders `<FitValue texts={[compact(2), compact(1)]} className="text-kpi-value">` (the
  class carries the clamp; the hook reads the computed size as `base`).
- The same plan serves `IndexTile` and `ShareTile` (the HTML `FitNumeral`, `text-3xl`/`text-xl`
  classes) and `GaugeTile`, which measures its SVG `<text>` with `getComputedTextLength()` (fallback
  `estimateTextWidth`, `length × size × 0.62`, when the DOM does not answer), uses the gauge's
  ~180-unit viewBox width as the box, and a base of 28 units with a 16-unit floor (≈ 22 px at the
  tile's 280 px cap).

**Rationale**: only a live measurement answers "does this formatted string fit this card"; the pure
function keeps the maths testable in jsdom where layout does not exist. Writing `font-size`
imperatively avoids a render loop, because the hook re-measures from the base size on every resize.

**Alternatives considered**: CSS `container-query` units or `font-size: min(4cqi, …)` (rejected: the
width of the *string* is what matters); `transform: scale()` (rejected: it also shrinks the height and
leaves the box untouched, and a 22 px floor in scaled pixels is unreadable); server-side truncation
(rejected: the card width is a browser fact).

## R3 — Precision step and truncation

**Decision**: `formatValueCompact` in `frontend/src/lib/numbers.ts` gains an optional
`precision: 2 | 1 = 2` for the compact branch, and `compactPrecisionSteps(value, format, currency)`
returns `[compact(2), compact(1)]` (deduplicated: numbers below the compact threshold are not
affected, and `1.234,5` and `1.234,50` collapse). Only when both texts miss the 22 px floor does the
renderer truncate, with the full `formatValue` in `title` and `aria-label`.

**Rationale**: the brief's example (`242,75 mil USD` → `242,8 mil USD`) is one decimal fewer in the
same compact notation. Truncating first would hide a readable number behind an ellipsis.

**Alternatives considered**: dropping the currency code before the precision (rejected: the code is
the unit, and the brief forbids splitting it); rounding the value itself (rejected: it would change
the number the chart shows).

## R4 — Where shares come from

**Decision**: shares divide by the view payload's `total` per metric — the same map the chart and the
PDF already use (feature 065 FR-001, `_share()` in `backend/app/engine/report.py`). The dialog never
sums the listed rows; the API keeps one definition of a share.

**Rationale**: the brief repeats it twice ("the same `total` the chart uses — never the sum of the
listed rows"); a second computation is how the donut and the table disagreed before 065.

**Alternatives considered**: recomputing the total in the dialog from all rows after **Ver todas las
filas** (rejected: the full view is capped at 1,000 rows, so the sum would be wrong again).

## R5 — Which metrics get a share column

**Decision**: a metric is additive when its definition is a `sql` aggregation. The report definition
payload gains `metrics.<id>.additive: true|false` (`"sql" in m`), which the web already receives, so
the dialog needs no extra view payload. A formula metric keeps its value column and gets no share
column; its totals cell prints `total[metric]` (the engine recomputes formulas over the selection's
totals) and `—` when that is `null`.

**Rationale**: `table` payload columns already carry `additive`; ranking payloads do not, and the
definition is loaded for every dashboard anyway. Adding one boolean is smaller than a second payload
map and stays true to the contract "the schemas are the single source".

**Alternatives considered**: deriving additivity in the browser from `format === "percent"` (rejected:
ticket promedio is `currency` and still a formula); a new `additive` map in every view payload
(rejected: duplicated facts).

## R6 — The totals row and the row counter

**Decision**: the totals row is built from `total` (+ `previous_total` where present) and rendered in a
`<tfoot>` with `position: sticky; bottom: 0` inside the dialog's scroll container, so it never scrolls
away and never enters the sorted rows. The row counter is the selection's size (`row_count`), never the
page's. The first round put that count on a truncation caption (`Mostrando 25 de 143 · …`); the second
round's complete, paged dialog replaced the caption by the counter and the page numbers, and the
caption survives only for the engine's 50,000-row safety cap. `row_count` is still emitted for a
truncated in-memory view (`ranking`/`table` with `truncated`), so nothing is counted from the drawn
rows.

**Rationale**: the payload does not know how many rows the selection has — `truncated` is only that
the list was cut at `limit + 1`. One aggregate per truncated view is cheaper than a wrong caption, and
it is skipped entirely for the (common) untruncated case and after **Ver todas las filas**.

**Alternatives considered**: `limit + 1` rows and no denominator (rejected: the brief asks for the
number); a `COUNT(*) OVER ()` on the grouped query (rejected: it would count after the window, not the
selection, and it changes the payload query for every row).

## R7 — Ranking and table share columns in one builder

**Decision**: `frontend/src/lib/dataTable.ts` grows a shared `metricColumns(metrics, {shares})` that
emits, per metric, `{id: metric, value column}` + `{id: "__share_<metric>", shareOf: metric}`, and the
model gains `totals?: DataRow`, `selectionRows?: number`, and `previous/change` columns only when the
payload rows carry previous figures (ranking today; a table payload would opt in by carrying them).
For the dialog, shares are on unless `def.interactions?.data_table_shares === false` or the component
declares `shares: false`; the card of a `table` component keeps 065's rule (`shares: true` on the
component). A KPI dialog keeps its model untouched; the trend dialog gains `totals` only when its
metric is additive and the payload has a total.

**Rationale**: two views, one geometry, one order — the brief's column sequence for every component
that draws a ranking/table view; and the card/dialog switches stay independent so 065 behaviour does
not silently change.

**Alternatives considered**: computing shares in `CardDataTable` from the card model (rejected: the
card's `shares` for a table view comes from YAML, and the dialog must not depend on it); adding a
`shares` column to ranking payloads (rejected: the total is enough).

## R8 — CSV, copy and XLSX

**Decision**: copy and CSV walk the dialog's pages in batches of 500 and include every row of the
selection plus the totals row — never only the visible page. CSV/TSV keep the display column order;
share columns export under `pct_<metric id>`
(`pct_unidades`, `pct_ventas_netas`) with the fraction value (`0.073`), because a spreadsheet needs
the number and the header names the metric. Copy keeps the display formatting (`7,3 %`) like every
other cell. Both append the totals row after the visible rows. XLSX is not offered anywhere in the
product (feature 064's decision), so no percent-formatted XLSX is added.

**Rationale**: a user who opens the CSV in Excel must be able to average the column, and the totals
row must survive the download; adding an export format is a different feature.

**Alternatives considered**: exporting the formatted `7,3 %` string (rejected: it becomes text and the
column cannot be summed); omitting the totals row from the CSV (rejected: the brief requires it).

## R9 — The switch and its contract

**Decision**: `interactions.data_table_shares: boolean` (default `true`) in
`cli/bizview_cli/schemas/report.schema.json`, resolved in `definition_json` like its neighbours
(`interactions.get("data_table_shares") is not False`), documented in `docs/AUTHORING.md` (+ `es/`),
`docs/RENDERING.md` (+ `es/`), the help topic `backend/app/guide/{es,en}/ver-datos-grafico.md` and the
starter `PROMPT.md`, then `make starter-template`. The CLI validator and the import read the schema, so
no separate code path; the backend tests that walk the schema cover the refusal of a wrong type.

**Rationale**: the constitution makes the CLI schemas the single source of the contract; a switch that
only the web knows would let an import accept what the renderer cannot honour.

**Alternatives considered**: a component-level `shares` (already exists for the card, and per-card
defaults in the dialog would multiply switches); an installation setting (rejected: it is a property
of the report, like `data_table`).

## R10 — Testing and "snapshots"

**Decision**: unit tests in `frontend/tests/unit/` (`dataTable` model, the pure `fitPlan`, the KPI card
rendered with stubbed measurements at 1280/1440/1920 and the three sizes, the CSV contract, the
switch, the subtotal, the formula metric, the trend total) plus one e2e case appended to
`frontend/tests/e2e/data-table.spec.ts` (shares and totals visible, axe clean in the dialog). The
repository has no screenshot baseline today (`toHaveScreenshot` is unused), so "snapshots at 360 /
1280 / 1920 in both themes" is met by deterministic render tests at those widths and by the existing
visual e2e checks — no new image baseline is introduced, which would otherwise fail every unrelated
font update.

**Rationale**: the browser layout needed by the numeral cannot be measured in jsdom; the pure
function and stubbed `clientWidth`/`scrollWidth` cover the maths, and the e2e spec covers the real
layout where a backend is available.

**Alternatives considered**: introducing Playwright screenshot baselines (rejected for the reason
above and because the repo deliberately has none).

## R11 — Backend surface

**Decision**: no migration:

1. `definition_json`: `metrics.<id>.additive` and `interactions.data_table_shares` with its default
   resolved;
2. `view_ranking` / `view_table`: `row_count` when `truncated and not full` (skipped for `full`);
3. `view_trend`: `total: {metric: value}` (one aggregate over the selection), so the trend dialog can
   print its totals row;
4. `dialog_table` / `dialog_table_from_payload` plus a `table=1` branch in `reports._data` shared by
   the report, the share link and the widget: the complete selection (`limit`/`top_n` ignored), sorted
   and searched server-side over aggregated rows (formulas included), one page of at most 500,
   `row_count`, `total`, `previous_total`, `subtotal`, capped at 50,000 rows (`truncated`).

**Rationale**: everything else the dialog needs (`total`, `previous_total`, column `additive`) is
already in the payload after feature 065; the constitution forbids migrations that are not needed.

**Alternatives considered**: a new payload `totals` map for every view (rejected: `total` already
exists and the totals row is its projection); computing the trend total in the browser by summing the
buckets (rejected: the sum of `Otros`-style buckets is the bug 065 fixed).

## R12 — What the legend does with negatives

**Decision**: `topSlices` keeps returning the negative entries (they are the only way to compute the
caption's figure and the `list` mode), but the legend draws only the slices and «Otros»: the default
`negatives: hide` lists none of them, and when any exist the card caption adds one line,
`t.layout.negativeCaption(<sum>)` (`Incluye devoluciones netas por −1.234,56 USD; ver la tabla`),
rendered as a button when «Ver como tabla» is available so it opens the complete table ascending.
`negatives: list` (component key, schema/CLI/docs) shows up to five categories plus `y N más`. The
legend is therefore at most `top_n + 1` lines; `line-clamp-2` keeps long names to two lines.

**Rationale**: the customer saw the list under «Vendedores por monto» and asked for the negative
detail to leave the dashboard; the figure still has to be explained because the shares and «Otros»
divide by the grand total and may add to slightly more than 100 %. Keeping the escape hatch is one
closed enum, not a second feature.

**Alternatives considered**: the round-2 folded summary line (rejected by the customer: any negative
row is noise on the dashboard); hiding the figure too (rejected: percentages adding to more than
100 % would be unexplained); a tooltip list (rejected: unreachable on a phone).

## R13 — The dialog owns its request

**Decision**: a `ranking`/`table` dialog no longer renders the in-memory view. It fetches
`{door}/data?...&table=1&view=<id|view_index>&page&size&sort&dir&q` on open and on every page/sort/
search change (search debounced 300 ms), renders one page with `payloadTableModel`, and exports by
walking the pages in batches of 500. The engine function is `dialog_table` (dataset reports) or
`dialog_table_from_payload` (direct reports, paging what the row cap allowed); `_data` branches to it
for all three doors, so the report, the share link and the widget cannot drift. The result is capped
at 50,000 rows (`truncated: true`).

**Rationale**: only the server can ignore `limit`/`top_n`, count the selection and search across it;
keeping one page in the browser also keeps a 50,000-row view from becoming a 50,000-row payload.

**Alternatives considered**: raising `FULL_VIEW_LIMIT` (rejected: memory and JSON size); client-side
paging over one big `full=1` payload (rejected: the brief asks for server-side above 1,000 rows, and
search/sort must see every row).

## R14 — Formula metrics in the paged dialog

**Decision**: the engine sorts in Python over the rows it just aggregated (including formula values),
so a formula column sorts correctly without a second SQL expression; the share aliases (`__share_<m>`,
`pct_<m>`) sort exactly like their metric. The totals and the search subtotal keep the "formula over
the totals" rule (`_subtotal` sums the `sql` dependencies and evaluates the formula).

**Rationale**: feature 065 already evaluates formulas in Python; reusing that is smaller and more
correct than translating them into ORDER BY.
