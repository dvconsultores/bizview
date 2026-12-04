# Implementation Plan: The share tile blinks, has no title and leaves half the card empty

**Branch**: `main` | **Spec**: [spec.md](./spec.md)

## Summary

The root cause is in the shared refresh path: every scheduled refresh replaced the payload object
and `ChartCard` keyed its drawing with a data signature, replaying `chart-data-in`; the client never
sent the data door's ETag. The fix keeps the payload when the response is 304 or its
`data_version` is unchanged, makes layout/view keys structural, and moves the entry fade behind a
page-level key that only a reader's selection change raises. `ShareTile` gains the card title, a
flex column that uses the full height, a measured 12–20 px bar, 200 ms width transitions, honest
over-100/remainder handling, a 2 px sliver and an accessible label. The PDF `share` block prints the
title and follows the same over-100 rule.

## Files

- `frontend/src/api/client.ts`: `getConditional` returning `{data, etag, notModified}` for the
  `If-None-Match` / 304 contract.
- `frontend/src/pages/ReportView.tsx`: ETag refs, stale-while-revalidate on query changes, identical
  payload short-circuit in `refreshData`, entry-key provider; `SharedDashboard.tsx` and
  `WidgetView.tsx` get the provider for their own filter changes.
- `frontend/src/components/report/entryAnimation.tsx`: the context and `useEntryAnimation(query)`.
- `frontend/src/components/report/charts/ChartCard.tsx`: no signature key; entry key only.
- `frontend/src/components/report/charts/{BarChart,LineChart,PieChart}.tsx`: drop the signatures.
- `frontend/src/components/report/LayoutRenderer.tsx`: key by component id.
- `frontend/src/components/report/ReportViews.tsx`: memoised dashboard and view-id keys.
- `frontend/src/components/report/tiles/ShareTile.tsx`: title, centred flex body, measured bar,
  transition, wrap-safe legend, over-100 scale, 2 px sliver, `role="img"` label.
- `backend/app/reports/pdf_layout.py`: `share` title, over-100 denominator, hidden remainder.
- Tests: `frontend/tests/unit/share-tile-073.test.tsx`,
  `frontend/tests/unit/chart-refresh-073.test.tsx`, updated `layout-tiles.test.tsx`;
  `backend/tests/test_pdf_visual_components.py`.

## Gates

- No new dependency, no migration, no `report.yaml` change.
- Refresh remains automatic: the fix keeps the timer and the version checks.
- Mobile-first: base styles are the phone's; only `sm`/`md` enhancements.
- Spanish product strings stay in the existing i18n catalogue; this feature adds no user-facing
  copy beyond authored titles/labels.
