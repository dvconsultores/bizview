# Run report — 072 table period comparison

## What was run

- `backend/.venv/bin/python -m pytest tests/test_reports_table_comparison.py` — union rows, zero
  previous, non-additive totals, `none`, switch off, per-view opt-out, filters, sorting and the
  inline limit after the union.
- `backend/.venv/bin/python -m pytest tests/test_reports_shares.py tests/test_reports_params.py
  tests/test_pdf_declarative_layout.py tests/test_layout_parity.py tests/test_docs_parity.py
  tests/test_i18n_catalogue.py tests/test_guide.py` — regressions and the new PDF comparison test.
- `cli: pytest tests/test_starter.py tests/test_schema_descriptions.py tests/test_validate.py
  tests/test_report_layout.py`.
- `frontend: npx vitest run` — 993 tests, including the new `table-comparison.test.tsx` (model,
  labels, CSV, switch persistence, phone selector/expansion, table component and PDF-adjacent
  strings).
- `frontend: npm run build` and `npx tsc -b`.
- `ruff check` on every touched backend file.

The backend suites ran against the local PostgreSQL used for this workspace
(`DATABASE_URL_BI=postgresql://…@172.17.0.2:5432/bizview`); the configured remote database was
unreachable from the agent host.

## Known constraints

- The product has no Excel/XLSX writer (064 decision): every table export is CSV, which now carries
  the comparison columns. The specification's "Excel" line is therefore CSV only.
- PDF tables of a **ranking** view keep the feature-065 legend; the new comparison columns are
  printed for `table` views (the PDF "table" block). The web ranking dialog does compare.
- Two pre-existing repository tests were repaired while running the broader suites: a stale
  `table["rows"]` assertion for a ranking payload and a layout-parity fixture that named views
  differently from its layout blocks.
