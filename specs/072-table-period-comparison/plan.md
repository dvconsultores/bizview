# Implementation Plan: Period comparison inside tables

**Branch**: `main` | **Spec**: [spec.md](./spec.md)

## Summary

The engine gains a full-outer union of the current and comparison aggregates for `table` and
`ranking` view payloads (`comparison_available`, `comparison`, `__previous_<m>`, `__difference_<m>`,
`__variation_<m>` keys and `previous_total`). The table dialog and the inline `table` card compose
the four columns per metric from that payload; charts keep their existing payloads. A
`table_compare=0` request parameter (from the per-user switch persisted in `localStorage`) skips the
comparison work and is part of the cache key. The PDF layout block composes current, previous and
variation columns from the same payload.

## Files

- `backend/app/engine/report.py`: union helpers, `view_table`, `_dialog_table`, `_dialog_ranking`,
  `count_union_rows`, comparison metadata.
- `backend/app/api/reports.py`, `backend/app/engine/direct.py`: thread `table_compare`.
- `backend/app/reports/pdf_layout.py`: PDF comparison columns and labels.
- `frontend/src/lib/dataTable.ts`, `lib/comparison.ts`, `lib/csv.ts`: model columns, totals, labels.
- `frontend/src/components/report/{DataTable,CardDataTable,RemoteDataTable,TableToolbar}.tsx`:
  switch, desktop columns, phone metric selector and row expansion.
- `frontend/src/pages/{ReportView,SharedDashboard,WidgetView}.tsx`: persisted switch + query.
- Schema, docs, starter pack, CHANGELOG.

## Gates

No new dependency; no migration; charts unchanged; mobile-first; one query per period per view.
