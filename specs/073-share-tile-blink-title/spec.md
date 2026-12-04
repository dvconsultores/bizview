# Feature Specification: The `share` tile blinks, has no title and leaves half the card empty

**Feature Branch**: `main` (no feature branch, per the request)

**Created**: 2026-12-04

**Status**: Implemented

**Input**: Dashboard **Cripto impacto** (`reports/cripto-impacto/report.yaml`), component:

```yaml
- id: dominancia
  type: share
  view: indicadores
  items: [btc_dominance, eth_dominance]
  remainder_label: Otros
  title: Dominancia
  span: 4
```

The card shows `BTC 55,3 % · ETH 10,6 % · Otros 34,1 %` and the bar, but it blinks while nobody
touches the dashboard, the title `Dominancia` is missing, and the content sits at the top with the
lower half of the card empty (the row takes the height of its taller neighbours). Nothing in
`report.yaml` controls any of it.

## Step 0 — why it blinked (reproduced and recorded)

The reproduction used the project's own frontend harness (the layout/refresh tests) and the code
paths below. It is **not** a `share`-component bug and it is **not** authored in `report.yaml`.

| Question from the request | Finding |
|---|---|
| Refetch on a timer / `data_version`? | Yes. `useAutoRefresh` checks `/api/reports/{id}/version` every 60 s in `data` mode, and the integration worker refreshes the snapshot every 30 min. Interval modes, TV mode (`tv=1`) and a visible window after being hidden all use the same `refreshData`. |
| Unmounted/mounted, skeleton or `—` on refetch? | The page did **not** set `loading` on a background refresh, so no skeleton was shown. `refreshData` did always call `setData(...)`, which replaced every view object. The share tile itself kept its node; its `—` branch is only reached when `items` is empty, which the normal refresh path did not do (and Cripto impacto declares `remainder_label`, so a missing metric still leaves a remainder segment). The visible blink was the shared re-render/remount below. |
| Wrapped in a key that changes with the response? | **Yes — this is the root cause.** `ChartCard` rendered its drawing as `<div key={signature} className="chart-data-in">`, where `signature` was `JSON.stringify(...)` of the values. Every changed refresh therefore unmounted the drawing and replayed `chart-data-in`. The page also had no ETag/`If-None-Match` path, so even an identical payload became a new object and a full re-render. |
| Parent re-render recreating a component type? | No. `Component`, `ShareTile`, `GaugeTile` and `IndexTile` are module-level functions. |
| Do gauge/index/asset tiles blink too? | They share the refresh path, so the fix belongs in the shared layer. The charts were the ones that visibly remounted; the tiles re-rendered and could jump when numeric values changed. |

**Root cause**: the background refresh replaced the dashboard payload on every scheduled check and
the drawing wrapper was keyed by a data-derived signature; the client never used the data door's
ETag/304 contract. The `share` tile made the symptom conspicuous because it also had no title and
did not use the card's vertical space, but removing only `ShareTile`'s rendering would not stop the
refresh from re-rendering the dashboard.

## User Scenarios & Testing

### User Story 1 - Leave the dashboard open without a blink (P1)

A reader leaves **Cripto impacto** open across a 30-minute integration refresh and the more frequent
version checks. The previous values stay on screen while a request runs; a 304 or an unchanged
`data_version` produces no tile re-render; a changed payload updates numbers in place and animates
only the bar widths (200 ms). No card unmounts, flashes a skeleton or shows `—`.

### User Story 2 - Read the dominance card like its neighbours (P1)

`ShareTile` renders `title` / `title_en` at the top with the `text-card-title` token (the same scale
as the gauge, index and chart cards, including feature 065's text-size steps). The legend, values
and bar are centred in the remaining height. The bar is 12 px minimum and grows to 20 px on a taller
card. Five or more segments wrap; long labels are not clipped; at 360 px each value stays on one
line, uses `tabular-nums` and the card never scrolls horizontally.

### User Story 3 - The figures are honest at the edges (P1)

If the declared items add to more than 100 %, the bar scales to their sum and the remainder segment
is hidden. A segment under 2 % keeps a visible 2 px sliver. The bar is an `img` whose accessible name
lists every segment and its percentage. The PDF `share` block prints the title too.

## Requirements

- **FR-001**: Background refresh uses stale-while-revalidate: previous data stays visible until the
  new response, skeletons only on the first load, and a 304 or an identical payload does not replace
  the data object, so tiles are not re-rendered.
- **FR-002**: Tile and wrapper keys come from the component id (layout) or the view id (default
  cards), never from values, timestamps, signatures or ETags.
- **FR-003**: An entry animation (`chart-data-in`) runs only after a reader changes a filter,
  parameter, period or comparison; an automatic refresh never replays it. `prefers-reduced-motion`
  keeps disabling it.
- **FR-004**: `ShareTile` renders the localised `title` at the top with the shared card-title token.
- **FR-005**: The share body is vertically centred in the remaining card height; the bar is
  `clamp`-like 12 px … 20 px (12 px at a short card, 20 px on a tall one); legend wraps; values are
  one-line, `tabular-nums` and never cause horizontal scrolling at 360 px.
- **FR-006**: When values change on a refresh, bar segment widths transition in 200 ms; the numbers
  update without fading the card.
- **FR-007**: When items sum above 100, the bar is scaled to the sum and the remainder is omitted.
- **FR-008**: A segment below 2 % is drawn with a 2 px minimum width.
- **FR-009**: The bar has `role="img"` and an `aria-label` naming every segment and its percentage.
- **FR-010**: The PDF `share` block prints `title` / `title_en`, omits the remainder above 100 and
  scales the bar to the sum.

## Acceptance

1. Ten minutes on Cripto impacto across at least one data refresh: no tile blinks, flashes a skeleton
   or shows `—`.
2. On slow 3G a background refresh keeps the old values visible until the new ones arrive.
3. Dominancia shows `Dominancia` and its content is vertically centred, matching its neighbours.
4. A filter change still produces the short fade exactly once.
5. At 360 px the card reads cleanly with no horizontal overflow.
6. This spec names the root cause found in Step 0: the data-signature key on `ChartCard` plus the
   refresh path replacing the payload without using the ETag/304 contract.
7. Frontend tests assert no remount on refresh (same DOM node), the title, the over-100 sum and the
   tiny segment.
