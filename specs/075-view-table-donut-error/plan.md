# Implementation Plan: Safe table views and resilient dashboard rendering

**Branch**: `main` | **Date**: 2026-12-04 | **Spec**: [spec.md](spec.md)

## Summary

Correct the table-model/rendering path that lets a ranking card inherit an unrelated month-grain trend series, harden every date-like formatter against invalid input, and contain unexpected React render failures at card, table-dialog, and routed-page boundaries. The implementation stays within the existing React frontend, locale catalogue, report payload types, and Vitest/Playwright test setup. Source maps are enabled for the reproduction build so the thrown formatter call and received value are recorded in the feature research.

## Technical Context

**Language/Version**: TypeScript 5.9, React 19

**Primary Dependencies**: Vite 8, React Router 7, Tailwind CSS 3, Vitest 5, Playwright

**Storage**: N/A for the frontend change; report data remains API-provided

**Testing**: Vitest unit tests, React DOM tests, Playwright end-to-end/mobile tests, TypeScript build

**Target Platform**: Browser dashboard, mobile-first down to 360 px; existing supported Safari/Chrome/Firefox/Edge targets

**Project Type**: Web application frontend

**Performance Goals**: Preserve current report rendering and table interaction responsiveness; no full-page reload for local retry

**Constraints**: Work on `main` only; no feature branch; Spanish UI strings with English twin; date helpers never throw; a single broken card cannot blank the page; Tailwind and existing locale architecture remain authoritative

**Scale/Scope**: Dashboard card rendering, table dialog/maximized table rendering, date/relative/CSV formatting helpers, routed app boundary, targeted unit/e2e regression coverage

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- **I. Mobile-First, Always**: PASS — recovery states and table/dialog controls will be verified at 360 px and use existing tap-target/Tailwind patterns.
- **II–III. Backend ETL and external source of truth**: PASS — no origin query or backend data ownership changes; the frontend consumes typed payloads and must not reinterpret free-text dimensions as dates.
- **IV. Separated Concerns by Folder**: PASS — changes stay in `frontend/src`, `frontend/tests`, and this feature's `specs` artifacts.
- **V. Fixed Technology Stack**: PASS — existing TypeScript/React/Tailwind/Vitest/Playwright stack only.
- **VIII. AI Is Optional and Private**: PASS — no AI surface or data disclosure is added.
- **IX. Spec-Driven Reporting**: PASS — reproduction, design, tests, and implementation are recorded in this feature's artifacts; no report authoring path changes.

## Phase 0 Research Summary

The current frontend already has explicit `trend` and `ranking` view types and `viewDataTable` builds a trend series only in `kpiModel`. The reported blank-page stack is consistent with an invalid bucket reaching `formatBucket`: current `formatBucket` constructs `new Date(`${iso}T00:00:00Z`)` without validating it, and `formatIsoDate` has the same unsafe pattern. `formatDateTime` and `formatDate` validate only truthiness, so malformed strings still reach `Intl.DateTimeFormat.format`; `relativeTime` can format `Invalid Date` too. The production path must be reproduced with source maps and the received value logged in `research.md` before implementation is finalized.

The table dialog is rendered directly from `ReportView` and currently has no React error boundary. Layout cells likewise render `Component` directly. Existing payload-level `RenderErrorCard` states are not substitutes for catching unexpected render exceptions. The final routed boundary belongs around the route tree inside the already-mounted providers so it can use navigation and locale safely.

## Phase 1 Design

### Data and rendering invariants

1. **Typed view ownership**: ranking/table card models contain only their own rows and columns. A trend series is allowed only when the owning model is a KPI model that explicitly requested the metric's trend.
2. **Typed date ownership**: only bucket/timestamp fields are passed to date helpers. Dimension and metric display paths remain text/numeric paths even if a free-text dimension happens to resemble a date.
3. **Date parsing**: `YYYY-MM` is normalized to the first day of that month in UTC. ISO dates and timestamps are accepted only when `Date.getTime()` is finite. Empty, nullish, malformed, and unsupported values return `—`.
4. **Contained failures**: each card boundary resets on retry; the dialog boundary resets its child content without closing the dialog; the top boundary offers Inicio and preserves a non-blank recovery surface.
5. **Diagnostic detail**: local boundaries expose the error message/stack in a collapsed technical details element, without exposing row values or credentials.

### Planned source changes

- `frontend/src/lib/numbers.ts`: safe month/date parsing and non-throwing `formatIsoDate`, `formatBucket`, `formatRange`.
- `frontend/src/lib/format.ts`: safe `formatDateTime` and `formatDate`.
- `frontend/src/lib/relativeTime.ts`: invalid input fallback.
- `frontend/src/lib/csv.ts` and table display/export helpers: ensure invalid date-like cells do not throw and fall back to `—` where formatted.
- `frontend/src/lib/dataTable.ts`: enforce trend-series ownership and safe bucket formatting; preserve ranking totals/shares.
- `frontend/src/components/ErrorBoundary.tsx` (or equivalent existing shared component): reusable localized recovery boundary with retry and collapsed technical detail.
- `frontend/src/components/report/LayoutRenderer.tsx`: wrap each dashboard card boundary around the card content/actions.
- `frontend/src/components/report/CardDialog.tsx` / `frontend/src/pages/ReportView.tsx`: wrap table-dialog children and maximized content; keep close/retry/navigation usable.
- `frontend/src/App.tsx`: last-net routed-page boundary with Inicio navigation.
- `frontend/src/i18n/es.ts`, `frontend/src/i18n/en.ts`: recovery strings and technical-detail labels.
- `frontend/tests/unit/numbers.test.ts`, new formatter/error-boundary/data-table tests, and targeted e2e/mobile tests.
- `frontend/vite.config.ts`: source maps enabled for the reproduction/debug build (retain production policy as appropriate after evidence is captured).

### Root-cause record to complete during implementation

The implementation must add to `research.md` the exact reproduction route/fixture, source-map call chain, function that threw, and value received. The likely origin is an invalid trend bucket (possibly `YYYY-MM`, null, or a ranking value) passed to `formatBucket`, but this remains an evidence item until the fixture/reproduction confirms it. The record must also state the Sheets full-load `freshness.updated_at` observed and why it is or is not involved.

## Project Structure

### Documentation (this feature)

```text
specs/075-view-table-donut-error/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── checklists/requirements.md
└── tasks.md
```

### Source Code

```text
frontend/
├── src/
│   ├── App.tsx
│   ├── components/
│   │   ├── ErrorBoundary.tsx
│   │   └── report/
│   │       ├── CardDialog.tsx
│   │       └── LayoutRenderer.tsx
│   ├── i18n/
│   │   ├── en.ts
│   │   └── es.ts
│   └── lib/
│       ├── csv.ts
│       ├── dataTable.ts
│       ├── format.ts
│       ├── numbers.ts
│       └── relativeTime.ts
└── tests/
    ├── e2e/
    └── unit/
```

**Structure Decision**: This is an existing frontend-only change with no backend contract or storage migration. Shared recovery behavior belongs in `frontend/src/components`; report-specific containment remains at the card/dialog composition points; pure formatting/model logic remains in `frontend/src/lib`; regression coverage stays beside the existing unit and e2e suites.

## Complexity Tracking

No constitution violations or new architectural layers are required. The three boundary levels are explicitly required by FR-006–FR-009 and reuse one small shared boundary component rather than separate mechanisms.
