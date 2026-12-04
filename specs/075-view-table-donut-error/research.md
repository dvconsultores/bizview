# Research: Safe table views and resilient dashboard rendering

## Investigation status

The production reproduction and source-map call record are still required before implementation. The current source inspection establishes the following candidates and invariants.

## Findings from source inspection

- `frontend/src/lib/numbers.ts` currently calls `Intl.DateTimeFormat.format(new Date(...))` in `formatIsoDate` and `formatBucket` without checking `Date.getTime()`.
- `frontend/src/lib/format.ts` checks only truthiness; malformed non-empty strings can still reach `Intl.DateTimeFormat.format`.
- `frontend/src/lib/relativeTime.ts` can pass `Invalid Date` to the date formatter after `new Date(iso).getTime()` returns `NaN`.
- `frontend/src/lib/dataTable.ts` attaches a trend `series` only from `kpiModel`, based on a KPI component metric. Ranking models do not currently attach a series. This makes a direct ranking-to-trend leak less likely in this file, but the dialog/table composition and component view resolution still need fixture-level verification.
- `formatCell` sends any string in a `bucket` column to `formatBucket`, so a wrong bucket value is sufficient to produce the reported `RangeError`.
- Existing `RenderErrorCard` handles payload-declared report failures but does not catch arbitrary React render exceptions. `LayoutRenderer` maps each card without an error boundary, and `ReportView` renders table dialog children without one.

## Required reproduction record

To complete during implementation with source maps:

- Dashboard/fixture:
- Action:
- Throwing call:
- Source-mapped function:
- Received value:
- View type and grain:
- `freshness.updated_at` for the Sheets full-load response:
- Confirmed root cause:

## Decisions

- Validate date-like values at the formatter boundary as defense in depth, while correcting the upstream model/type mismatch so invalid values do not reach formatters in normal operation.
- Treat `YYYY-MM` as a month bucket by parsing it as the first day of the month in UTC.
- Never parse free-text dimensions as dates; date formatting is selected by typed column/view metadata only.
- Use local React boundaries for card and dialog recovery, plus a final route-tree boundary with Inicio navigation.
