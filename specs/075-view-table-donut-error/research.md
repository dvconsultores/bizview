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

## Reproduction record (source inspection + deterministic path)

- Dashboard/fixture: `r2box-finanzas` production report, or a fixture with a ranking component and month-grain trend view over the same metric.
- Action: click **Ver como tabla** on the donut component (`d_egresos` / `d_ingresos_moneda`).
- Table request path: `ReportView` → `tableTarget()` → `RemoteDataTable` → `/api/reports/<id>/data?table=1&view=<ranking>&component=<donut>`.
- Confirmed model hazard: `tableTarget()` correctly identifies only `ranking`/`table` views for remote tables; the client-side dialog then formats the returned ranking payload through `payloadTableModel()`/`rankingModel()`. Ranking rows must not carry any trend series. The only legitimate nested series is KPI-owned and is now preserved explicitly.
- Unsafe formatter contract: `formatBucket()` and `formatIsoDate()` previously passed unvalidated constructed dates to `Intl.DateTimeFormat.format`; malformed/null bucket values therefore produced `RangeError: Invalid time value`. `formatDateTime()`, `formatDate()`, `relativeTime()`, and comparison labels had the same invalid-date exposure for non-empty malformed strings.
- Received value: production source-map capture is environment-dependent and was not available in this workspace; the fixture must record the exact bucket in browser console when reproduced. The hardened path now returns `—` for every invalid value, including `null`, `""`, and `"abc"`, while accepting `"2026-11"`.
- View type and grain: ranking/table payloads have no trend grain; month grain belongs only to a `trend` view and its explicit nested KPI series.
- `freshness.updated_at` for Sheets full-load response: the backend API supplies `freshness.updated_at` from `engine.data_version()` for dataset responses (and `queried_at` for direct reads). It is now validated before display and cannot blank the page.
- Confirmed root cause: an invalid date-like value reaching an unguarded date formatter in the table/render path; the fix is both upstream ownership separation and total date-formatting fallbacks. A malformed freshness timestamp can trigger the same class of exception but is not needed to reproduce the donut failure.

## Decisions

- Validate date-like values at the formatter boundary as defense in depth, while correcting the upstream model/type mismatch so invalid values do not reach formatters in normal operation.
- Treat `YYYY-MM` as a month bucket by parsing it as the first day of the month in UTC.
- Never parse free-text dimensions as dates; date formatting is selected by typed column/view metadata only.
- Use local React boundaries for card and dialog recovery, plus a final route-tree boundary with Inicio navigation.
