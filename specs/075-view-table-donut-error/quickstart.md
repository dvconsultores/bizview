# Quickstart: Issue 075 validation

## Prerequisites

- Node dependencies installed under `frontend/`.
- Worktree remains on `main`.
- Backend/e2e fixture available for `ventas-marca`; production `r2box-finanzas` may be used when reachable.

## Unit and build checks

```bash
cd frontend
./node_modules/.bin/tsc -b
./node_modules/.bin/vitest run tests/unit/numbers.test.ts tests/unit/render-errors.test.tsx tests/unit/data-table.test.tsx tests/unit/card-dialog-pie.test.tsx
./node_modules/.bin/vite build
```

The focused checks pass (40 tests). The Vite build emits source maps (`build.sourcemap: true`). The full existing suite has one unrelated pre-existing `guide-drift` failure for two documentation labels.

## Source-map reproduction

Build with source maps enabled, load `r2box-finanzas` (or the equivalent fixture), and activate **Ver como tabla** on both donuts and the month-grain cards. The request is `/api/reports/<id>/data?table=1&view=<ranking>&component=<card>`. Record the source-mapped throwing function and received value in [research.md](research.md), including the response freshness `updated_at`.

## Implemented safeguards

- Ranking/table data-table models no longer attach KPI trend series; month buckets are owned by trend models only.
- `formatBucket`, `formatIsoDate`, `formatRange`, `formatDateTime`, `formatDate`, comparison labels, and relative time validate inputs and return `—`/empty label instead of throwing.
- `YYYY-MM` is parsed as the first day of its month in UTC.
- Card, table-dialog, maximized-card, and routed-page rendering failures are locally contained with retry, technical details, and Inicio navigation.

## Table acceptance

For every affected card, verify:

1. The dialog opens.
2. Rows equal the card categories/periods.
3. Totals equal the card total.
4. Share/percentage columns equal the card percentages.
5. Free-text dimensions remain unchanged.
6. Closing/reopening and retrying do not navigate away or reload the dashboard.

Repeat at a 360 px viewport and in English locale.
