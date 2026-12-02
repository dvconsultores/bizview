# Data model — 067-table-shares-and-kpi-fit

No database migration: the feature reuses `total` / `previous_total` (feature 065) and adds facts the
web can already receive. "Payload" means the JSON the engine sends to the web (`definition_json`,
`view_ranking`, `view_table`, `view_trend`).

## 1. Definition payload (report.json, web)

| Field | Type | Rules |
|-------|------|-------|
| `metrics.<id>.additive` | `boolean` | **New.** `true` when the metric is a `sql` aggregation; `false` for a formula. Decides the share column. |
| `interactions.data_table_shares` | `boolean` | **New.** Resolved default `true`; `false` turns every dialog's share columns off. Sits beside `data_table`, `cross_filter`, `cross_filter_mode`. |

Validation: `interactions.additionalProperties` is `false` in the schema, so only the declared keys are
accepted; `data_table_shares` is a boolean and a string (`"no"`) is refused by the schema, the CLI and
the import.

## 2. View payloads

### `ranking`

| Field | Type | Rules |
|-------|------|-------|
| `total` | `Record<metric, number \| null>` | Already in 065: grand total of every metric of the view over the filtered selection. Denominator of every share. |
| `previous_total` | `Record<metric, number \| null>` | Already in 065: its comparison counterpart. |
| `row_count` | `number` | **New.** Rows in the selection. On a truncated in-memory view it is emitted only when `truncated`; the paged `table=1` payload always carries it. |
| `items[].value`, `secondary_value` | `number \| null` | Row values. |
| `items[].share`, `secondary_share` | `number \| null` | Percentage points (`7.3`), `null` when the total is `0`/`null`. |

### `table`

| Field | Type | Rules |
|-------|------|-------|
| `total` / `previous_total` | `Record<metric, number \| null>` | As above (065). |
| `row_count` | `number` | **New**, same rule as the ranking's. |
| `columns[].additive` | `boolean` | Already in 065. The web prefers it; the definition's flag is the fallback for hand-built payloads. |

### `trend`

| Field | Type | Rules |
|-------|------|-------|
| `total` | `Record<metric, number \| null>` | **New**: one aggregate over the selection, recomputed for a formula metric. The trend dialog's totals row reads it; absent → no totals row. |

### `kpis`

Unchanged. No totals and no shares; the dialog stays as feature 064 wrote it.

## 3. Data-table model (`frontend/src/lib/dataTable.ts`)

```ts
interface DataColumn {
  id: string;
  label: string;
  kind: "dimension" | "metric" | "derived";
  format?: MetricFormat | "bucket";
  align: "left" | "right";
  shareOf?: string;      // NEW: the metric this column is a percentage of
  metricId?: string;     // NEW: the metric a value column reads
  additive?: boolean;    // NEW
}

interface DataTableModel {
  title: string;
  columns: DataColumn[];
  rows: DataRow[];
  totals?: DataRow;          // NEW: pinned grand-total row (never sorted, never part of `rows`)
  previousTotals?: DataRow;  // NEW: optional, when `previous_total` exists
  selectionRows?: number;    // NEW: payload `row_count`
  truncated: boolean;
  series?: DataTableModel;
  grain?: "day" | "week" | "month";
}
```

### Column construction

1. dimension column(s), in the payload's order (`key` / declared table dimensions);
2. for each metric the view draws (ranking: primary then secondary; table: declared metric columns, in
   the component's `columns` order when it declares one): the value column, then — when the metric is
   additive and shares are on — `{ id: "__share_<metric>", shareOf: metric, label: "% <label>",
   format: "percent" }`;
3. when the payload rows carry previous figures (ranking today): `Anterior` (`format` of the primary
   metric) and `Variación` (`percent`).

### Totals row

| Column | Cell |
|--------|------|
| first dimension | `Total` (localized `t.layout.totals`) |
| other dimensions | empty |
| value of an additive metric | `total[metric]`, or `null` |
| value of a formula metric | `total[metric]` (recomputed over the totals), or `null` → `—` |
| share column | `100` when `total[metric]` is a non-zero number, else `null` → `—` |
| `Anterior` / `Variación` | empty (the totals row is not a comparison) |

### Search subtotal (rendered by `CardDataTable`, not part of the model)

Computed from the rows the search matched: each additive metric column = the sum of the matched
values; each share column = that sum / `total[metric]` × 100; formula columns = empty. Rendered only
when a search narrows the list (`query.trim() !== ""`) and at least one matched row exists.

## 4. Fit model (`frontend/src/lib/fitText.ts`)

```ts
interface FitPlan { index: number; size: number; truncated: boolean }
function fitPlan(args: {
  texts: string[];      // precision candidates, widest first
  widths: number[];     // measured width of texts[i] at `base`
  available: number;    // content box width in px
  base: number;         // current computed size of the token
  floor: number;        // 20 for the KPI; 14 SVG units for the gauge
}): FitPlan
```

Rules:

- `widths[0] ≤ available` → `{ index: 0, size: base, truncated: false }` (never grows past `base`);
- otherwise `size = max(floor, floor(base × available / widths[0]))`, and when `size ≥ floor` that is
  the plan;
- otherwise advance to the next text and start again at `base`; a text that still does not fit at
  `floor` yields `{ index: last, size: floor, truncated: true }` (the renderer adds
  `text-overflow: ellipsis`).

Tokens:

| Token | `normal` | `grande` | `muy grande` |
|-------|----------|----------|--------------|
| `--text-kpi-value` | `clamp(24px, 2vw, 36px)` | same | same |
| `--text-kpi-label` | 13 px | 18 px | 22 px |
| `--text-kpi-compare` | 13 px | **16 px** | 22 px |
| fit floor (`KPI_FIT_FLOOR` in `frontend/src/lib/fitText.ts`) | 20 px | 20 px | 20 px |

`< 480 px` keeps 065's one-step-down clamp for label and comparison; the value token and the floor do
not change.

## 6. Paged table payload (`table=1` on any data door)

Request: the dashboard's selection params plus `table=1`, `view=<declared id>` or `view_index=<n>`,
`page` (1-based), `size` (default 50, max 500), `sort` (column id or `__share_<metric>`/`pct_<metric>`),
`dir` (`asc|desc`), `q` (search). `limit` and `top_n` are ignored; the safety cap is 50,000 rows
(`truncated: true` above it). The response is `{selection, filters, freshness, render_reference,
table}` with one `table` page: `type`, view metadata, `columns` (table), `rows` (the page, ranking items
or table rows), `total`, `previous_total`, `subtotal` (while searching), `row_count`, `page`, `size`,
`sort`, `dir`, `q`. A direct report pages what its BI-ready row cap allowed.

## 7. Negative categories in a pie/donut (feature 067)

- `negatives: "hide"` (default): the legend draws the slices and «Otros» only — at most `top_n + 1`
  lines. When the payload carries negative/zero categories, the ChartCard caption gains one node:
  `t.layout.negativeCaption(sum)` = `Incluye devoluciones netas por <sum>; ver la tabla`, rendered as a
  `<button data-negative-caption>` when `onViewNegatives` exists (it opens the table with
  `dir: "asc"`), otherwise as text.
- `negatives: "list"`: up to `NEGATIVE_LIST_LIMIT` (5) categories are listed with their figures, then
  one line `t.layout.moreCategories(rest)` (`y N más`). No caption line in this mode.
- Percentages and «Otros» keep dividing by the payload `total`; the legend never adds a row per
  negative category beyond the list mode's cap.

## 5. CSV / copy contract (`CardDataTable`)

| Column kind | CSV id | CSV value |
|-------------|--------|-----------|
| dimension | column id | string as emitted |
| metric | column id | number (`10`) or empty |
| share | `pct_<metric id>` | fraction (`0.073`) or empty |
| comparison | `previous:<metric>` / `change:<metric>` | number / empty |

Rows: every row of the selection (the dialog walks its pages in batches of 500), then the totals row
(`Total`, grand totals, `1`). Empty cells for a `null`. Copy (`TSV`) uses the display strings and the
same row order, including the totals row.
