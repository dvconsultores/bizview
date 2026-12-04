# Quickstart: Issue 075 validation

## Prerequisites

- Node dependencies installed under `frontend/`.
- Worktree remains on `main`.
- Backend/e2e fixture available for `ventas-marca`; production `r2box-finanzas` may be used when reachable.

## Unit and build checks

```bash
cd frontend
pnpm test
pnpm build
```

Expected: all date-helper cases (`null`, empty, `2026-11`, `abc`, valid date) pass without throws; render-error containment tests pass; TypeScript and Vite build succeed.

## Source-map reproduction

Build with source maps enabled for the diagnostic run, load `r2box-finanzas` (or the equivalent fixture), and activate **Ver como tabla** on both donuts and the month-grain cards. Record the source-mapped throwing function and received value in [research.md](research.md), including the response freshness `updated_at`.

## Table acceptance

For every affected card, verify:

1. The dialog opens.
2. Rows equal the card categories/periods.
3. Totals equal the card total.
4. Share/percentage columns equal the card percentages.
5. Free-text dimensions remain unchanged.
6. Closing/reopening and retrying do not navigate away or reload the dashboard.

Repeat at a 360 px viewport and in English locale.

## Containment acceptance

Force a render exception inside one dashboard card and inside the table dialog. Confirm:

- Only the failed area shows `No se pudo mostrar este contenido.` / `This content could not be displayed.`.
- **Reintentar** / **Retry** is present.
- Technical details are collapsed and expandable.
- Other cards, filters, navigation, and Inicio remain usable.
- A route-level failure shows a non-blank recovery page with a button back to Inicio.
