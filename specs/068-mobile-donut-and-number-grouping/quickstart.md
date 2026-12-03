# Quickstart — 068 mobile donut cards and thousands grouping

**Feature**: 068 · **Plan**: [plan.md](./plan.md)

## What must be true

1. A donut card on a phone is header → ring → legend → caption, with no part over another.
2. `1370.52` prints `1.370,52 USD` in the web, the PDF and the email digest.
3. The no-overlap gate runs in CI as a required job.

## Prerequisites

- Node 22+ and `frontend` dependencies (`npm ci` once).
- Python 3.13 and the backend environment (`backend/.venv`).
- For the Playwright suite only: a reachable test database in `DATABASE_URL_BI` and
  `npx playwright install chromium` (the local harness uses chromium).

## 1. Frontend unit checks

```sh
cd frontend
npx tsc --noEmit
npx vitest run tests/unit/numbers.test.ts tests/unit/card-parts.test.tsx tests/unit/layout-guards.test.ts
```

Expected: every case in the formatter table passes; the guard reports no direct numeric
`Intl.NumberFormat`/`toLocaleString`; card parts are marked.

## 2. Backend formatter parity

```sh
cd backend
.venv/bin/python -m pytest -q tests/test_number_formatting.py
```

Expected: the same table passes in Spanish and English.

## 3. The geometry gate

```sh
cd frontend
npx playwright test tests/e2e/mobile-overlap.spec.ts --project=chromium-393
```

The spec uses the seeded `ventas-marca` report, intercepts its data payload to produce four KPIs and
eight donuts with 11 legend rows and 25-row views, and then:

- for each width `[360, 393, 414, 768, 1280, 1920]` and theme `[light, dark]`, runs
  `expectNoCardOverlap(page)` and asserts the ring is inside the card and below the header at the
  three phone widths;
- clicks one legend row and repeats the check with the cross-filter applied;
- at 393 px takes the eight donut card snapshots in both themes.

To prove the gate catches the defect, run it on the parent commit before applying the fix: it fails
at 360, 393 and 414 px with a message naming the card and the intersecting parts.

## 4. CI

The `mobile-overlap` job in `.github/workflows/gates.yml` is required. It starts the e2e backend,
builds the frontend, installs Chromium and runs only `mobile-overlap.spec.ts`. A red job blocks the
merge.

## Manual smoke test (393 px)

1. Open `/r/ventas-marca` on a phone-sized window.
2. Each donut: title visible, ring below it, legend below the ring, caption below the legend.
3. Read a four-digit amount: `1.370,52 USD`.
4. Repeat in dark mode; repeat after tapping a legend row.
