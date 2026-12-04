# Tasks — 073 share tile refresh, title and height

## Refresh (shared)
- [X] T001 Record the Step 0 cause in `spec.md`
- [X] T002 `api.getConditional` with `If-None-Match` and 304 handling
- [X] T003 `ReportView`: keep previous data, skip `setData` on 304/unchanged `data_version`
- [X] T004 `ReportView`: ETag is scoped to the query it was fetched for
- [X] T005 Structural keys: layout by component id, default views by view id
- [X] T006 Memoise the dashboard so a parent re-render does not touch the cards
- [X] T007 Entry-animation context; chart cards no longer key by data signature
- [X] T008 Keep the filter/parameter fade on report, share-link and widget pages

## Share tile
- [X] T009 Title with `text-card-title` (feature 065 scale)
- [X] T010 Full-height flex column; body centred in the remaining space
- [X] T011 Measured bar 12 px … 20 px; 200 ms width transition
- [X] T012 Wrap-safe legend; one-line `tabular-nums` values at 360 px
- [X] T013 Over-100: scale to the sum, hide the remainder
- [X] T014 2 px minimum sliver for a segment under 2 %
- [X] T015 `role="img"` + `aria-label` listing every segment and percentage

## PDF and tests
- [X] T016 PDF `share` prints the title; over-100 bar/remainder rule
- [X] T017 Frontend tests: no remount, title, over-100, tiny segment, accessible label
- [X] T018 Chart test: background payload keeps the drawing node; a reader change fades
- [X] T019 Backend PDF tests: title and over-100 remainder
- [X] T020 Run vitest, `tsc -b` and the PDF renderer; fix failures
