# Quickstart — 065 shares, dual metrics and chart fixes

Prerequisites: the repository's `.venv` (backend + CLI) and `frontend/node_modules`; the backend
tests need `DATABASE_URL_BI` in `.env` (they run in a throwaway `app_test_*` schema).

## 1. Engine and contract

```sh
.venv/bin/python -m pytest \
  backend/tests/test_periods.py \
  backend/tests/test_reports_shares.py \
  backend/tests/test_pdf_declarative_layout.py -q
.venv/bin/python -m pytest cli/tests -q
```

`test_reports_shares.py` proves: `total` / `previous_total` on ranking and table payloads, the
shares over the total, a cross-filter moving the total, dual metrics and both shares, the custom
comparison range and its limits, and the `same_period_previous_year` alias.

## 2. Web

```sh
cd frontend
npx tsc -b
npx vitest run          # shares-dual, report-query-custom-compare and the rest
npm run build
```

`shares-dual.test.tsx` proves the exact «Otros» of 250 categories, 100 % of shares, negative
categories outside the ring, the dual legend and the table's share columns with click-to-sort.

## 3. Browser (Firefox)

The e2e runner rebuilds a throwaway schema and the seeded workspace (`tests/e2e/backend.sh`), so it
runs the whole stack:

```sh
cd frontend
npx playwright test tests/e2e/shares-dual-metrics.spec.ts --project=firefox-375
```

The band test skips every engine but Firefox. The type-scale test writes the 360/1280/1920 evidence
in both themes under `docs/assets/shares-dual-metrics/`; it runs once on the `chromium-320` project.

## 4. Visual check by hand

1. Open `/r/ventas-layout?period=custom&from=2026-09-27&to=2026-09-28&compare=previous_period`.
2. Hover a bar: the chip is at the pointer, never clipped, and flips at the right/bottom edge.
3. Apply a filter by clicking a bar and clear it: the horizontal bars keep their 12–28 px band and
   the card keeps its height.
4. Open **Filtros**: **Comparar con** offers **Mismo trimestre del año anterior** for a quarter and
   **Rango personalizado** with two dates; reload the page and the range survives.
5. With a comparison range that has no rows, a KPI says **Sin datos en el período de comparación**.
6. Open **Parámetros → Tamaño de texto** and pick **Normal**, **Grande** and **Muy grande**: the KPI
   label, its comparison row, the chart titles and the legend grow; **Predeterminado** returns to
   the report's step (or the installation's). Reload: the choice persists, the URL has no
   `text_size` key, and a share link or the PDF keeps the default.
7. As super user, change **Administración → Apariencia → Tamaño de texto de los tableros** and check
   the new default in a new session; a report with `appearance: {text_size: normal}` keeps its own
   step under that default.
