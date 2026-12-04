# Data Model: Safe table views and resilient dashboard rendering

## Dashboard card

- **Identity**: layout component id or view-card index.
- **Inputs**: component declaration, resolved report view, report definition, filters, comparison state.
- **Outputs**: chart/tile/table content and card actions.
- **Failure state**: local recovery boundary with user message, retry, and collapsed technical detail.

## Report view payload

- **Kinds**: KPI, trend, ranking, table, and tile-compatible KPI payloads.
- **Ranking fields**: dimension, metric(s), items, totals, shares, comparison values.
- **Trend fields**: metric, `grain` (`day`, `week`, or `month`), points with typed bucket strings and values.
- **Table fields**: dimension/metric columns and rows; date formatting is driven only by a column explicitly marked as a bucket.
- **Freshness**: optional `updated_at` timestamp metadata; invalid/missing values are display-safe and never interpreted as dimension text.

## Table model

- **Columns**: id, label, kind (`dimension`, `metric`, `derived`), optional format, alignment, and comparison/share metadata.
- **Rows**: raw values retained for sorting/export; optional dimension identity for cross-filtering.
- **Totals**: pinned aggregate row and metric denominators for shares.
- **Trend series**: optional nested model only for an owning KPI model that explicitly requested the metric trend; carries its own `grain`.

## Date-like value

- **Accepted**: valid ISO date/timestamp and `YYYY-MM` month bucket.
- **Rejected**: null, empty, malformed values, and free-text dimensions.
- **Display fallback**: `—` for every rejected value in UI/date export paths.

## Recovery state

- **User-facing message**: Spanish `No se pudo mostrar este contenido.`; English twin.
- **Action**: `Reintentar`, resetting the local boundary.
- **Technical details**: collapsed by default; error message and stack/component context only.
- **Scope**: card, table dialog, or routed page; failure must not escape to a wider scope when a narrower boundary exists.
