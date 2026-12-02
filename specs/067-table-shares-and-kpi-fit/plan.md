# Implementation Plan: Shares and totals in «Ver como tabla», and KPI numbers that fit

**Branch**: `067-table-shares-and-kpi-fit` | **Date**: 2026-12-02 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/067-table-shares-and-kpi-fit/spec.md`

## Summary

Two production complaints from `/r/ventas-marca` (2026-12-02, 1920 px, «grande»), fixed on the same
render path that draws them.

**KPI numbers fit.** The numeral stops growing with the dashboard text size: one token,
`clamp(24px, 2vw, 36px)`, in every step, with the label and comparison row carrying the steps
(comparison row 16 px at «grande»). The numeral never wraps, is measured against its card's content
box with a `ResizeObserver`, shrinks to a 20 px floor, drops one compact precision step
(`242,75 mil USD` → `242,8 mil USD`) before truncating, and keeps the full value in `title`. The
`gauge`, `index` and `share` headlines use the same primitive.

**Tables show shares and totals.** «Ver como tabla» for every `ranking`/`table` view gains, for each
additive metric, its value column followed by its share column computed against the payload's grand
total (never the sum of the listed rows), then `Anterior`/`Variación` where the payload carries them.
A sticky totals row always prints the grand totals and `100 %`; a search adds
`Subtotal de la búsqueda`; every column sorts; copy and CSV carry the shares and the totals (CSV:
`pct_<metric>`, fractions).

The second and third rounds add what the production review demanded: the **pie/donut legend shows only
what the ring shows** — negative/zero categories are neither drawn nor listed (default `hide`), the
card caption is the one line that names their net figure and opens the table ascending, and
`negatives: list` keeps up to five categories plus «y N más»; and the **dialog asks the engine for the
complete result** of the view — ignoring `limit`/`top_n` — with a row count, 50-row pages,
server-side sort/search and exports of every row (`chart limit` no longer costs the table anything).
A report turns the columns off with `interactions.data_table_shares: false`; a `table` component keeps
its 065 `shares: true` for its own card.

Backend additions: metric `additive`, `interactions.data_table_shares`, the trend's `total`, and a
paged `table=1` mode on the existing data doors (`view`/`view_index`, `page`, `size`, `sort`, `dir`,
`q`) backed by `dialog_table`/`dialog_table_from_payload` — no migration, no new route, no
constitution change.

## Technical Context

**Language/Version**: Python 3.11+ (backend, existing), TypeScript 5 / React 19 (frontend, existing).

**Primary Dependencies**: FastAPI + SQLAlchemy/psycopg (payload), React 19 + Tailwind CSS + lucide-react
(UI). No new dependency: the fit uses `ResizeObserver`, already used in the codebase.

**Storage**: PostgreSQL (external, read-only for reports). No schema change and no migration;
`row_count` is one aggregate in the same read-only session as the existing totals query.

**Testing**: `pytest` (backend payload tests — `backend/tests/`), `vitest` + Testing Library
(frontend unit tests — `frontend/tests/unit/`), Playwright (e2e — `frontend/tests/e2e/`, needs the
external test database).

**Target Platform**: mobile-first web (360 px up), desktop up to 1920 px, plus the maximized dialog,
TV mode, share links and widgets; the payload is shared with the PDF renderer (unchanged).

**Project Type**: web application (`backend/` + `frontend/`), with the validation contract in `cli/`
and the authoring docs in `docs/`.

**Performance Goals**: no measurable cost for untruncated views (the count query is skipped); one
extra aggregate for a truncated ranking/table and one for a trend total — same round trip budget the
report already spends on `total`/`previous_total` (API target < 200 ms on optimized models).

**Constraints**: payload budget — `row_count` is one integer and is omitted when not truncated; the
numeral fit must not loop renders (imperative `font-size`, measured from the base on each resize);
mobile 360 px has no horizontal page scroll; every text exists in Spanish and English.

**Scale/Scope**: ~8 frontend files, 3 lib modules (new `fitText.ts`, `useFitText.ts`, extended
`dataTable.ts`), 2 backend functions + 1 helper, the report schema, 4 docs files, 2 help topics, the
starter `PROMPT.md` + regenerated zip, i18n (ES/EN), CHANGELOG. Two P1 stories, two P2.

## Constitution Check

*GATE: must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle / constraint | Verdict |
|---|---|
| I. Mobile-First | **Pass.** 360 px is an acceptance case: no page-level horizontal scroll, the dialog's table keeps its frozen first column and the totals row pinned; the fit hook is what keeps a numeral inside a narrow card. |
| II. Backend as ETL, direct reads by exception | **Pass.** No new direct-read path; the count aggregate runs in the existing read-only session and is skipped when not truncated. |
| III. Source of truth is external | **Pass.** Read-only SQL only, no origin writes, one session reused (`session=` argument already threaded). |
| IV. Separated concerns by folder | **Pass.** Web behaviour in `frontend/src/`, payload facts in `backend/app/engine/report.py`, contract in `cli/bizview_cli/schemas/`, docs in `docs/`; nothing crosses folders. |
| V. Fixed technology stack | **Pass.** No component added or replaced; `ResizeObserver` is a browser API already used (feature 056 charts measure labels). |
| VI. Data tuning over raw storage | **Pass.** The share denominator stays the engine's pre-computed `total`; the browser never aggregates. |
| VII. One product, many installations | **Pass.** No customer text or value: the brief's numbers live in tests and docs examples as generic examples. |
| VIII. AI optional and private | **Pass.** No AI surface touched. |
| IX. Spec-driven reporting | **Pass.** The switch is declared in `report.yaml`, validated by the CLI schema before import, documented in the authoring pack; no in-app authoring added. |
| Constraint: credentials, security profile, audit, import limits | Not touched. |
| Constraint: JSON API, ReportLab PDFs, html2canvas only for snapshots | **Pass.** The payload stays JSON; the PDF already reads `total` and the dialog model does not alter it. |
| Constraint: every visible text in ES and EN | **Pass.** New keys in `es.ts` and `en.ts`, plus the two help topics and the docs pairs. |
| Success criteria / quality gates | **Pass.** API answers stay pre-computed; the dashboard still renders inside the 2 s target because no new request is added to the page. |
| Governance: constitution changes | **None** (spec FR-023). |

No violation needs justification → Complexity Tracking stays empty.

## Project Structure

### Documentation (this feature)

```text
specs/067-table-shares-and-kpi-fit/
├── plan.md              # this file
├── research.md          # Phase 0 decisions R1–R11
├── data-model.md        # Phase 1 payload/model/token/CSV contracts
├── quickstart.md        # Phase 1 validation guide
├── spec.md              # feature specification
├── checklists/
│   └── requirements.md  # specification quality checklist
└── tasks.md             # Phase 2 (/speckit-tasks)
```

### Source Code (repository root)

```text
frontend/src/
├── lib/
│   ├── fitText.ts           # NEW: pure fitPlan + compact precision candidates
│   ├── useFitText.tsx       # NEW: FitNumeral (HTML, ResizeObserver)
│   ├── reportTable.ts       # tableTarget (view id/index), TableOpenOptions
│   ├── dataTable.ts         # metricColumns, totals row, selectionRows, trend totals
│   ├── numbers.ts           # formatValueCompact(precision), compactPrecisionSteps
│   └── csv.ts               # (unchanged; CardDataTable builds the pct contract)
├── components/report/
│   ├── KpiCard.tsx          # FitNumeral + 16 px comparison row at grande
│   ├── CardDataTable.tsx    # in-memory table for KPI/trend dialogs
│   ├── RemoteDataTable.tsx  # NEW: paged dialog over the engine's complete result
│   ├── charts/PieChart.tsx  # negatives hidden from the legend (caption → table) or listed (max 5)
│   └── tiles/{GaugeTile,IndexTile,ShareTile}.tsx   # same fit primitive
├── index.css                # --text-kpi-value, --text-kpi-compare, --kpi-fit-floor
├── i18n/{es,en}.ts          # share header, subtotal, caption
└── api/types.ts             # additive flag, data_table_shares, row_count, trend total

backend/app/engine/report.py  # definition_json additive + switch, row_count, trend total,
                              # dialog_table / dialog_table_from_payload (paged, capped at 50 000)
backend/app/api/reports.py    # `table=1` branch shared by the report, share and widget doors
backend/app/guide/{es,en}/ver-datos-grafico.md  # help topic

cli/bizview_cli/schemas/report.schema.json      # interactions.data_table_shares
cli/bizview_cli/workspace_template/…/PROMPT.md  # starter pack
docs/{AUTHORING,RENDERING}.md + docs/es/…       # authoring docs
bizview-starter-template.zip                    # regenerated by `make starter-template`
CHANGELOG.md                                    # Unreleased

frontend/tests/unit/{data-table,text-size,kpi-fit}.test.tsx
backend/tests/test_report_payloads.py           # additive / row_count / trend total
frontend/tests/e2e/data-table.spec.ts           # shares + totals + axe
```

**Structure Decision**: web application, existing layout. The payload facts stay in
`backend/app/engine/report.py` (IV); the fit primitive is a `lib/` module so both the KPI card and the
tiles share it; the dialog's rendering stays in `CardDataTable` and the model stays in `dataTable.ts`,
which is where 064/065 put them.

## Phase 0 — Research (completed)

See [research.md](./research.md). Decisions: R1 token, R2 fit primitive, R3 precision step, R4 share
source, R5 additivity, R6 totals row + `row_count`, R7 one column builder, R8 CSV contract, R9 switch,
R10 tests, R11 backend surface.

## Phase 1 — Design (completed)

- [data-model.md](./data-model.md): payload fields, the paged table payload, the negative legend
  line, `DataTableModel`, totals/subtotal rules, fit plan, tokens, CSV contract.
- [quickstart.md](./quickstart.md): how to validate each requirement by hand and with the suites.

No `contracts/` folder: the feature exposes no new HTTP endpoint — the payload is an extension of an
existing one and its contract is the schema in `cli/bizview_cli/schemas/report.schema.json` plus the
payload tables of `data-model.md`.

## Phase 2 — Implementation order (fed to `/speckit-tasks`)

1. **Tokens and fit primitive** (frontend, no backend): `fitText.ts`, `useFitText.ts`, tokens,
   `formatValueCompact` precision, `KpiCard` + tiles, i18n — US1 testable alone.
2. **Backend facts**: `additive`, `data_table_shares` resolution, `row_count`, trend `total`
   (+ pytest).
3. **Model**: `dataTable.ts` columns/totals/selectionRows for ranking, table and trend.
4. **Dialog**: sticky totals row, truncation caption, search subtotal, sort, CSV/copy contract.
5. **Switch and contract**: schema, CLI, docs ES/EN, help topics, starter PROMPT, `make
   starter-template`.
6. **Tests and close-out**: vitest cases, e2e case, CHANGELOG under Unreleased, gates (`make check`,
   `npm test`, `pytest`).

## Complexity Tracking

No constitution violations; nothing to justify.

## Risks and mitigations

| Risk | Mitigation |
|------|------------|
| Fit hook loops (measure → resize → measure) | measure from the base size imperatively, one write per observation; the pure `fitPlan` has no state. |
| Sticky `<tfoot>` not honoured in an old engine | the totals row is also the last row of the table flow; pinning is progressive enhancement (verify Chromium/Firefox/WebKit in e2e). |
| `row_count` slows a truncated report | one aggregate, same session, only when `truncated and not full`; measured against the 200 ms target. |
| A payload without the new fields (older project cache) | every consumer treats the fields as optional: no `row_count` → shorter caption, no `additive` → definition fallback, no trend `total` → no totals row. |
| `shares: false` and `data_table_shares` conflicting | documented rule: the component's explicit `false` wins for its own dialog; the report switch only turns off the default. |
