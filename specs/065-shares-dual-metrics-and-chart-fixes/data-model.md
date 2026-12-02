# Data model — 065 shares, dual metrics and chart fixes

## 1. Ranking payload (backend → frontend/PDF)

```jsonc
{
  "type": "ranking",
  "id": "por_marca",
  "metric": "monto",                 // primary, unchanged
  "secondary": "unidades",           // new, only when declared
  "label": "Monto", "label_en": "Amount",
  "secondary_label": "Unidades", "secondary_label_en": "Units",
  "format": "currency", "secondary_format": "integer",
  "dimension": "marca", "dimension_label": "Marca",
  "total": { "monto": 1234567.0, "unidades": 41200 },          // filtered selection
  "previous_total": { "monto": 1000000.0, "unidades": 39000 },  // only when comparing
  "items": [{
    "key": "Marca A", "filter": "Marca A",
    "value": 12345.0, "share": 12.34,
    "secondary_value": 500, "secondary_share": 1.21,
    "previous": 11000.0, "change": { "pct": 12.23, "new": false }
  }]
}
```

Rules: `total[id]` is `null` when the aggregation returns `NULL`; `share`/`secondary_share` are
`null` when the total is `null` or `0`; `previous_total` is present iff `selection.previous` exists.

## 2. Table payload

```jsonc
{
  "type": "table",
  "columns": [
    { "id": "marca", "kind": "dimension", "label": "Marca" },
    { "id": "monto", "kind": "metric", "label": "Monto", "format": "currency", "additive": true },
    { "id": "margen", "kind": "metric", "label": "Margen", "format": "percent" }  // formula
  ],
  "rows": [{ "marca": "A", "monto": 12345.0, "margen": 12.3 }],
  "total": { "monto": 1234567.0, "margen": null },
  "previous_total": { "monto": 1000000.0, "margen": null },
  "truncated": false
}
```

`additive` is `true` for metrics declared with `sql`; formula metrics are derived and get no share
column.

## 3. Component keys

| key | components | type | meaning |
|---|---|---|---|
| `secondary` | `pie`, `donut`, `bar`, `asset` | metric id | second metric shown as text beside the primary |
| `shares` | `table` | boolean | adds a `%` column after each additive metric |
| `sort` | `table` (existing) | `{by, dir}` | initial client-side order |

Ranking views: `metrics: [primary, secondary]` (max 2) or `metric` + optional `secondary`.

## 4. Frontend chart types

```ts
export interface ChartSecondary {
  id: string;
  label: string;
  format: MetricFormat;
  values: (number | null)[];
  total: number | null;
}

export interface ChartFrame {
  title: string;
  summary: string;
  showSummary: boolean;
  currency: string;
  /** Grand total of the primary metric: the denominator of every share. */
  total?: number | null;
  secondary?: ChartSecondary;
}
```

`PieChart` receives `total` and `secondaryValues`; `topSlices(categories, values, topN, otherLabel,
roles, total)` returns the ring slices plus the exact remainder.

## 5. Selection

```ts
export type CompareMode = "none" | "previous_period" | "previous_year" | "same_period_previous_year" | "custom";

export interface ReportSelection {
  period: PeriodPreset;
  from: string;          // custom period
  to: string;            // custom period
  compare: CompareMode;
  compareFrom: string;   // custom comparison
  compareTo: string;     // custom comparison
  filters: Record<string, string[]>;
}
```

URL: `compare=custom&compare_from=YYYY-MM-DD&compare_to=YYYY-MM-DD`. The engine normalizes
`same_period_previous_year` to `previous_year` in `selection.compare`.

## 6. Engine selection

```python
@dataclass(frozen=True)
class Selection:
    period: str
    current: Range
    compare: str                 # normalized: none | previous_period | previous_year | custom
    previous: Range | None
    partial: bool
    grain: str
```

`periods.resolve(..., custom=None, compare_custom=None)` validates the custom comparison with the
same bounds as a custom period.

## 7. Text size (feature 065)

```ts
export type TextSize = "normal" | "grande" | "muy_grande";

resolveTextSize(viewer, report, installation): TextSize
// viewer ?? report ?? installation ?? "grande"
```

- Installation: `appearance_settings.text_size` (`normal|grande|muy_grande`, default `grande`),
  edited in Administración → Apariencia and exposed by `/api/config`.
- Report: `report.yaml → appearance.text_size`, sent in the definition as
  `{"appearance": {"text_size": ...}}`. The schema owns the enum.
- Viewer: `app_user.text_size` (NULL = Predeterminado), written through
  `PATCH /api/me/preferences` and read from `GET /api/me`.
- Applied as `data-text-size` on the report area and on the maximized dialog. Share links,
  widgets and PDFs call the resolver with `null` for the viewer.

## 8. Design tokens

| token | value | used by |
|---|---|---|
| `--z-overlay` | `60` (`z-overlay`) | value chip, popovers |
| `--text-card-title` | `1.125rem`, `≥1024px: 1.25rem` | ChartCard, DataTable, RankingTable |
| `--text-kpi-value` | `clamp(32px, 3vw, 56px)` | KpiCard |
| `--text-kpi-label` | `13/18/22px` by step, weight `500/600/600` | KpiCard label |
| `--text-kpi-compare` | `13/18/22px` by step | delta badge and «antes …» figure |
| `--text-chart-axis` / `--text-chart-legend` | `11px` / `0.875rem`, `13px` / `1rem` at `muy_grande` | SVG axis and legends |
