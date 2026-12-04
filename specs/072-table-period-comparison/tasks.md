# Tasks — 072 table period comparison

## Engine
- [X] T001 Union helpers, comparison metadata and `count_union_rows` in `engine/report.py`
- [X] T002 `view_table` union, limit after union, truncation count
- [X] T003 `_dialog_table` union, comparison sort ids, previous totals
- [X] T004 `_dialog_ranking` union, previous per metric, comparison sort ids
- [X] T005 Thread `table_compare` through API, cache key and direct path

## UI
- [X] T006 `dataTable.ts`: comparison columns, totals, changes, metric groups; CSV
- [X] T007 Switch (persisted per user/report) and header/toolbar wiring
- [X] T008 Desktop columns in DataTable/RemoteDataTable/CardDataTable
- [X] T009 Phone: sticky dimension, metric selector, row expansion, totals
- [X] T010 PDF comparison columns

## Docs and tests
- [X] T011 Schema `compare` on views, CLI parity
- [X] T012 AUTHORING (ES/EN), starter pack, README, CHANGELOG; regenerate zip
- [X] T013 Backend tests: union, zero previous, non-additive totals, none, filters
- [X] T014 Frontend tests: model, CSV, switch, phone, totals
- [X] T015 Run pytest, vitest, build; fix failures
