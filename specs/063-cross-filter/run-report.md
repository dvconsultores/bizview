# Run report — 063 cross-filter

## Outcome

Implemented click-to-filter across bars, slices, legend entries, ranking rows, table dimension
cells and asset cards, with multi-select, chips, URL state, author switches and an
"except own dimension" view so the source chart keeps every value.

## Verification

| Command | Result |
|---------|--------|
| `cd backend && uv run pytest -q tests/test_guide.py tests/test_guide_api.py tests/test_reports_params.py` | passed |
| `cd frontend && npx tsc -b` | passed |
| `cd frontend && npx vitest run` | 808 passed |
| `cd frontend && npm run build` | passed |
| `cd frontend && npx playwright test tests/e2e/report-params.spec.ts` (cross-filter cases) | passed |
| `python3 scripts/check_docs_parity.py` | 91 pairs checked |
| `make starter-template` | regenerated |

## Notes

- `cross_filter: false` and `cross_filter: ignore` are covered by unit tests; the e2e workspace
  fixture declares a single dimension (`product`), so the AND/multi-dimension path and the
  author switches are unit-covered rather than e2e.
- Pre-existing, unrelated failures observed while working (unchanged by this feature):
  `frontend/tests/e2e/flows.spec.ts` ("Ventas" / "Ventas (layout)" switch), the
  `test_i18n_core.py` source-label mismatch, and `test_report_render_errors.py` expecting
  `PreviewVersion`.

## Convergence 063b (owner review, 2026-12-01)

### Outcome

Three defects fixed on top of 063, no new spec number: a plain click now **accumulates** (another
value of the same dimension joins `IN`, another dimension opens `AND`, a selected value removes only
itself; `interactions.cross_filter_mode: replace` restores 063's single selection); **only the card
that was clicked** keeps its unfiltered-by-own-dimension data, while every other card — including
another one on the same dimension — is filtered (`source.<dimension>=<card id>` in the data request,
never in the URL, so a reload leaves every card filtered); and the dashboard **no longer prints the
layout warnings** (the payload omits `layout_problems` for viewers; the editor's «Problemas» panel
keeps them). The chip row gains **Limpiar** and a multi-value chip opens its value list.

### Verification (this checkout)

| Command | Result |
|---------|--------|
| `cd frontend && npx tsc --noEmit --noUnusedLocals` | passed |
| `cd frontend && npx vitest run` | 852 passed, 1 failed — `audit-labels.test.ts`, caused by the branding audit kinds the feature 066 work in this same checkout added to `models.py` without their i18n labels; unrelated to 063b |
| `cd frontend && npm run build` | passed |
| `cd cli && python -m pytest` | 738 passed, 1 skipped |
| `make check` (gates + docs parity) | all gates passed, 94 document pairs |
| `make starter-template` | regenerated (36 files) |
| backend engine checked without a database (`source_components`, `source_view_id`, `cross_views`, `definition_json`) | passed |

### Notes

- `backend/tests/test_reports_params.py` and `test_pdf_declarative_layout.py` cover the new engine
  contract; they need `DATABASE_URL_BI`, which this environment cannot reach (the server closes the
  connection), so the database-backed suites were not run here.
- The e2e fixture (`backend/tests/e2e_schema.py`) now seeds a `ventas-marca`-shaped report — eight
  donuts over `marca`, `producto`, `cliente` and `vendedor` — and a `ventas-marca-clasico` variant
  with `cross_filter_mode: replace` and a deliberate validation warning; the project validates
  offline (`bizview validate`) with exactly that warning. `frontend/tests/e2e/cross-filter.spec.ts`
  drives it; the browser suite needs the external BI database, so it was not executed here.
- `flows.spec.ts` keeps its pre-existing "Ventas" / "Ventas (layout)" ambiguity; the new fixture
  titles deliberately avoid the word "Ventas".
