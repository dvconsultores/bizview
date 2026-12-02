# Research — 065 shares, dual metrics and chart fixes

## R1 — Where the grand total comes from

`view_ranking` already runs `aggregate(ctx, [mid], sel.current, filters, tz)` to fill `share`; it
never sent it. `view_table` runs no total at all. Decision: both view functions compute the total for
the metrics they carry (one aggregate per metric, or one aggregate for all metrics), attach
`total: {metric: value}` and, when comparing, `previous_total`. The result is part of the view dict,
so the existing `ReportCache` stores it with the payload — no migration, no extra request.

`_view_totals` (feature 026) keeps its meaning: the `totals` row a layout asks for with `totals:
true`, for any view type. `total` is different: it is the base of every share and is always present
on ranking/table.

## R2 — "Otros" without a second request

The exact remainder is `total − Σ(top_n drawn)`. `topSlices` receives `total` and the full
`categories` list; it keeps the first `top_n` positive values, then pushes one slice with the
remainder when `> 0`. Negative values keep today's rule (out of the ring, listed under the legend).
Percentage denominators become `total`, not `Σ slices`. A rounding guard (`Math.max(0, …)`) keeps
floating noise from producing `-0.0000001` slices.

## R3 — Dual metrics payload

A ranking may declare `metrics: [primary, secondary]` (max 2) or `metric` plus `secondary`. The view
carries `metric`, `label`, `format`, `secondary`, `secondary_label`, `secondary_format`; each item
carries `value`, `share`, `secondary_value`, `secondary_share`; `total` holds both ids. `metrics`
order defines primary/secondary, so a view with two metrics keeps the legacy `metric` fields.

For `table` views, the secondary metric is just another declared metric column; a component
`secondary` points at it, and the frontend reads that column from `columns`/`rows`.

Ranking components do not exist in `layout.web` (a ranking is a view); the key is accepted on the
chart components (`pie`, `donut`, `bar`, `asset`) where the bound view supplies both. The CLI also
accepts `secondary` on the `ranking` view as an alias for `metrics: [metric, secondary]`.

## R4 — Additive metrics and share columns

A metric declared with `sql` is an aggregation the engine can total; a `formula` metric is derived and
has no additive share. The table payload adds `"additive": true` to each metric column whose metric
has `sql`. The renderer inserts a `%` column after each additive one when `shares: true`. Values are
`value / total[metric] × 100`; the totals row prints `100 %`. Sorting is client-side (the table is
bounded to 1,000 rows), asc → desc → the declared order, with `sort:` as the initial order.

## R5 — Custom comparison and the previous-year wording

`periods.COMPARISONS` gains `custom`. `resolve(period, compare, today, custom, compare_custom)` builds
`Range` from the requested dates; `custom` without dates raises the existing period errors, and the
same `MAX_CUSTOM_DAYS` bound applies. `same_period_previous_year` is accepted as an alias and
normalized to `previous_year` so the engine path is unchanged; the label depends on the period
(`qtd` → «Mismo trimestre», `mtd`/`last_month` → «Mismo mes»). The URL keys are `compare_from` and
`compare_to`, carried only when `compare=custom`.

## R6 — Value chip portal

The card cannot stop clipping: tables scroll, cards have rounded corners and `overflow: hidden` is
what keeps them tidy. The chip therefore leaves the card: `createPortal` into the nearest dialog
(`[role="dialog"]`) or `document.body`, `position: fixed` at the pointer's client coordinates,
`z-index` from the `overlay` token, flipping on the viewport edges. `usePointerChip` keeps client
coordinates instead of chart-local ones.

## R7 — Bar band and plot height

Root cause in Firefox: a percentage height inside an auto-height flex item. Decision: the drawing
area is `min-height: 0; flex: 1 1 auto; max-height: <card measured height>`, and the plot uses a
fixed row band: `clamp(12px, …, 28px)`; `rows × band + gaps` is the natural height, `min(natural,
available)` the drawn one. Horizontal bars stop deriving the band from the measured height; vertical
bars cap the bar width and the plot the same way.

## R8 — Type tokens

Tokens live in the design system (`frontend/src/index.css` / Tailwind config): `--text-card-title`
(`text-lg` → `text-xl` from 1024 px via a media query), `--text-kpi-value`
(`clamp(32px, 3vw, 56px)`), `--text-kpi-label` and `--text-kpi-compare` (18 px), and
`--weight-kpi-label` (600). Components read the token classes (`.kpi-label`, `.kpi-compare`,
`text-card-title`), never an inline font size, except charts' SVG text which is drawn in px by
design.

## R11 — Text size is a three-step viewer choice

A free numeric size would make every card a layout problem. Three named steps keep the product in
control: `normal` is the pre-065 scale, `grande` is R8's scale and the installation default, and
`muy_grande` is one step above (KPI label and comparison row 22 px, chart titles `text-2xl`,
legend/axis +2 px). They are plain CSS custom properties changed by one attribute,
`data-text-size`, on the report area, so the maximized dialog, charts and tables inherit them with
no prop drilling; the dialog root repeats the attribute because it is rendered outside the area.

Resolution is installation → report → viewer. The installation default is a column on
`appearance_settings` (the existing singleton behind Administración → Apariencia); the report
override is `appearance.text_size` in `report.yaml`; the viewer's choice is `app_user.text_size`,
written through the existing `PATCH /api/me/preferences` and NULL for «Predeterminado». The viewer's
choice is never serialised, and the share/widget/PDF paths resolve with `null`, so those surfaces
keep the report/installation default. Below 480 px a step clamps one level down in CSS, which is
what keeps 360 px phones free of horizontal scroll without a second JavaScript breakpoint.

## R9 — Empty comparison range

The engine already sends `previous: null` per metric when the comparison aggregate has no rows (the
value is `null`, not `0`). The KPI card, when `compared` is true and `previous === null`, prints «Sin
datos en el período de comparación» and suppresses the delta. No new payload flag is needed; a
genuine zero arrives as `0`.

## R10 — Documentation and starter pack

The authoring contract is the schema, so the docs and `PROMPT.md` describe the same keys. The zip is
regenerated with `scripts/build_starter_template.py` (deterministic, compared byte-for-byte by CI).
