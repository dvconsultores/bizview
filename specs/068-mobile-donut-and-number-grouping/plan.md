# Implementation Plan: Mobile donut cards and thousands grouping

**Branch**: `068-mobile-donut-and-number-grouping` | **Date**: 2026-12-03 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/068-mobile-donut-and-number-grouping/spec.md`

## Summary

Restore the mobile-first card anatomy for every layout card and make thousands grouping
unconditional from 1.000 in every locale.

The donut defect is a sizing/overflow interaction, not a drawing bug: `ChartCard` gives its figure
`flex: 1 1 auto` with `max-height: min(70vh, 640px)`, the pie's inner column (ring + 11 legend rows)
is taller than that cap on a phone, and the overflow is visible. The ring rises over the card
header and the caption sits at the capped box, so it prints over the legend; the next grid row then
starts inside the overflow. The fix removes the cap below 640 px, makes the figure and its measured
box in-flow (no flex growth) on phones, sizes the ring from the measured card content (≤ 260 px),
puts the legend and caption back in normal flow, and marks each card part so a Playwright helper
can measure it.

The number defect is `Intl.NumberFormat`'s Spanish `minimumGroupingDigits: 2`, which leaves
1.000–9.999 ungrouped when `useGrouping` is the boolean `true`. The formatter always asks for
`useGrouping: "always"` and, when an engine refuses or ignores that value, regroups the formatter's
own output using the locale's separators, so currency placement/decimals never change. The backend
already groups four digits (Python's `,` format); it is moved behind one module and covered by the
same table of cases.

## Technical Context

**Language/Version**: TypeScript 5.9 / React 19 / Vite 8 / Tailwind CSS 3.4 (frontend);
Python 3.13 / FastAPI / SQLAlchemy / ReportLab (backend); Playwright 1.63, Vitest 5, Pytest.

**Primary Dependencies**: `Intl.NumberFormat`, React `ResizeObserver`, Playwright bounding boxes,
ReportLab; no new dependency.

**Storage**: none — no model, migration or persisted setting changes.

**Testing**: Vitest (formatter, card anatomy, formatter gate), Playwright (real geometry at 360–1920
px, both themes, cross-filter), Pytest (backend formatter parity).

**Target Platform**: mobile web browsers (360, 393, 414 px) and desktop (768, 1280, 1920 px); PDF and
email use the backend formatter.

**Project Type**: web application (React frontend + FastAPI backend) with a CI regression job.

**Performance Goals**: no new request; the ResizeObserver path is the existing one; the overlap check
adds one browser-only job.

**Constraints**: no constitution amendment; no change to authored layouts; mobile-first; card height
is content-driven below 640 px; desktop ≥ 640 px keeps ring-left/legend-right.

**Scale/Scope**: 9 card types audited, 4 formatter edit sites, 1 fixture, 6 widths × 2 themes.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle / gate | Verdict | Evidence |
|---|---|---|
| I. Mobile-First, Always | **Pass** | The feature restores the phone flow at 360–414 px and is measured in CI; desktop is unchanged above 640 px. |
| II. Backend as ETL | **Pass** | No new origin read; the only backend change is formatting of already-computed values. |
| III. Source of Truth Is External | **Pass** | No source, query or schema changes. |
| IV. Separated Concerns by Folder | **Pass** | Frontend changes stay in `frontend/src`; backend formatter in `backend/app/reports`; tests in their existing folders. |
| V. Fixed Technology Stack | **Pass** | React/Tailwind/Playwright and FastAPI/ReportLab only; no new library. |
| Success criteria: readable at 375 px; PDF from the mobile UI | **Pass** | The no-overlap gate proves the card at 360–414 px; backend parity keeps the PDF identical. |
| License / source link | **Pass** | No new page. |

No violations; no Complexity Tracking entry.

## Project Structure

### Documentation (this feature)

```text
specs/068-mobile-donut-and-number-grouping/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── card-anatomy.md
│   └── number-formatting.md
├── checklists/requirements.md
└── tasks.md
```

### Source Code (repository root)

```text
frontend/
├── src/
│   ├── components/
│   │   ├── report/
│   │   │   ├── LayoutRenderer.tsx          # cell action rail, mobile header clearance
│   │   │   ├── KpiCard.tsx                # data-card/parts, mobile label clearance
│   │   │   ├── DataTable.tsx              # data-card/parts
│   │   │   ├── RankingTable.tsx           # data-card/parts
│   │   │   ├── tiles/{Gauge,Share,Index}Tile.tsx
│   │   │   ├── tiles/AssetGrid.tsx
│   │   │   └── charts/
│   │   │       ├── ChartCard.tsx          # flow below 640 px, data-card/parts
│   │   │       └── PieChart.tsx           # ring size, legend rows, caption
│   │   └── StatTile.tsx                   # no direct Intl call
│   ├── lib/
│   │   ├── intl.ts                        # grouped formatter construction
│   │   ├── numbers.ts                     # the one frontend formatter module
│   │   └── format.ts                      # date/time helper (replaces toLocaleString)
│   └── i18n/{es,en}.ts                    # token copy takes a formatted string
└── tests/
    ├── unit/numbers.test.ts               # grouping + fallback + gate
    ├── unit/card-parts.test.tsx           # data-card/data-part wiring
    ├── unit/layout-guards.test.ts         # grep gate for direct formatters
    └── e2e/
        ├── support/card-overlap.ts        # the no-overlap helper
        └── mobile-overlap.spec.ts         # fixture × 6 widths × 2 themes × cross-filter

backend/
├── app/reports/numbers.py                 # one backend formatter module
├── app/reports/pdf.py                     # re-exports fmt for existing callers
├── app/engine/report.py                   # _pdf_fmt delegates to the module
└── tests/test_number_formatting.py        # same case table as the frontend

.github/workflows/gates.yml                # required `mobile-overlap` job
CHANGELOG.md                               # Unreleased → Fixed
specs/062-mobile-fixes-round-2/tasks.md    # regression note for §4
```

**Structure Decision**: the existing web-application layout is kept. The regression job reuses the
existing Playwright harness and its seeded `ventas-marca` report; the fixture shape is produced by
intercepting that report's payload so no new permanent report or migration is needed.

## Complexity Tracking

No constitution violations. No entry.
