# Feature Specification: Period comparison inside tables («Ver como tabla»)

**Feature Branch**: `072-table-period-comparison` (implemented on `main`)

**Created**: 2026-12-04

**Status**: Implemented

**Input**: Stakeholder voice note, Medicalvet, dashboard «Ventas por marca»: the KPI cards compare
November against October, but the tables do not. For each selected product she needs this period's
figures beside the comparison period's, in the table (not in the charts).

## User Scenarios & Testing

### User Story 1 - Compare a table with the previous period (P1)

A reader opens **Ver como tabla** on a ranking/table card, or reads a `table` component, while the
report's comparison is `previous_period`, `previous_year` or `custom`. Every metric shows the current
value, the comparison-period value (header labelled with its month or range), the difference `Δ` and
the variation `Δ %`. The row set is the union of both periods: a product sold only in the comparison
period appears with current `0` and variation `−100 %`.

### User Story 2 - Totals and filters agree with the cards (P1)

The current totals equal the KPI cards; the comparison totals equal the cards' comparison figures.
Non-additive metrics are recomputed over the whole selection for each period. Every active filter,
parameter and cross-filter (including several values and several dimensions) applies identically to
both periods; the comparison shifts only the date range.

### User Story 3 - Choose the comparison and read it on a phone (P1)

A switch in the table header, **Comparar con período anterior** / **Comparar con año anterior**,
turns the table comparison on and off; it is on by default when the report compares, hidden when the
report does not, and remembered per user and report. Under 640 px the dimension column is sticky, a
segmented control picks one metric, the table shows current, previous and `Δ %` for it, and `Δ` plus
share columns sit behind a row tap. The totals row stays at the bottom. No page-level horizontal
scroll.

### User Story 4 - Export and per-view switch (P2)

CSV exports include the comparison columns exactly as shown, with the period label in each header.
PDF tables include current, previous and `Δ %` (and `Δ` when the width allows). A table view can
declare `compare: false` to opt out for that view.

## Requirements

- FR-001: with the report comparison other than `none`, every table (the table dialog of any card and
  every `table` component, including the default table view) shows comparison columns. Charts are
  unchanged.
- FR-002: per metric, in order: current, previous, `Δ`, `Δ %`; share columns stay (current period
  only); variation green/red with an arrow, `Nuevo` when previous is 0, `—` when both are 0, honouring
  `better: lower`.
- FR-003: rows are the full outer union of both periods on the dimension key; default sort stays;
  every new column sorts; the limit applies after the union and the caption says «Mostrando N de M
  filas» when cut.
- FR-004: totals for current, previous and `Δ`; `Δ %` of totals from the totals, never from the rows.
- FR-005: a header switch, default on, remembered per user and report; hidden with `compare: none`.
  `compare: false` on a view turns it off for that view.
- FR-006: one query per period, joined in the engine; the range comes from `periods.resolve`, so the
  cards and the tables cannot disagree; the cache key includes the comparison mode/range and switch.
- FR-007: CSV/XLSX exports include the comparison columns; PDF tables include current, previous and
  `Δ %`, dropping `Δ` when the width does not allow it.
- FR-008: under 640 px: sticky dimension, metric selector, current/previous/`Δ %`, `Δ` and shares
  behind a row tap, totals row visible, no page horizontal scroll.
- FR-009: schema, CLI, AUTHORING docs (ES/EN), starter pack and README document `compare: false` on a
  table view.
