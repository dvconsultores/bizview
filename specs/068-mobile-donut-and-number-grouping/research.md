# Research — 068 mobile donut cards and thousands grouping

**Date**: 2026-12-03 · **Spec**: [spec.md](./spec.md) · **Plan**: [plan.md](./plan.md)

## R1. Why the ring and caption leave their boxes

**Decision**: the root cause is `ChartCard`'s capped, flexible figure; no SVG geometry changes.

**Rationale**: at 393 px the card content is about 353 px. `ChartCard` puts the measured box in
`flex: 1 1 auto` with `max-height: min(70vh, 640px)` (≈ 546 px on the owner's 851 px-tall phone).
The pie's inner column at that width is the ring (240 px) + a 16 px gap + 11 legend rows
(≥ 32 px each, ≈ 350 px) ≈ 606 px. The box keeps 546 px and its child overflows (nothing clips it):
the ring climbs above the header while the caption is placed after the 546 px box, i.e. over the
last rows of the legend. The next grid row starts at the cell's content bottom, which is inside the
overflow, so the next ring also overlaps.

**Alternatives considered**:

- *`overflow: hidden` on the card*: would hide the ring and legend instead of laying them out; the
  requirement explicitly refuses clipping.
- *Only raising the cap*: any fixed cap fails for a longer legend; the phone layout must be
  content-driven.
- *A 100 vh phone card with internal scrolling*: makes the dashboard a scroll box inside a scroll
  page and keeps absolute actions over the title; rejected.

## R2. Phone vs desktop layout switch

**Decision**: use the application's existing `sm` breakpoint (640 px) for the structural switch and
the existing measured `width` for the ring. Below 640 px the figure is in flow (`flex-none`, no
`max-height`); at/above 640 px it keeps `flex-1` and the existing cap, with the ring left and the
legend right.

**Rationale**: 062 already established `sm` as the ring/legend switch. The renderer must not decide
"phone" from the *card* width: on a 1280 px dashboard a `span: 3` donut is only ≈ 300 px wide but the
legend still belongs beside the ring (desktop is correct today).

**Alternatives considered**: a `ResizeObserver` on the viewport (forbidden by the brief for ring
measurement and no better than CSS); container queries (Tailwind config would need a new plugin and
the layout has fixed grid cells, not a card-size design).

## R3. Ring size and measurement

**Decision**: keep `useChartWidth`/`useChartHeight` on the card's content box. Below 640 px draw the
ring at `min(contentWidth, 260)`; at/above 640 px keep `min(240, contentWidth - 32)`. Maximized keeps
`min(width, 0.6 height, 520)`. Never read `window.innerWidth` for the ring.

**Rationale**: the existing ResizeObserver already reacts to the real content width (card padding,
sidebar, dialog), which is exactly what the ring must not exceed. 260 px is the brief's phone cap;
the desktop cap stays 240 so the verified desktop rendering does not move.

**Alternatives considered**: a percentage (`80 %`) — the ring would leave too little room for the
legend at 393 px and grow unbounded on a tablet.

## R4. Header and action rail on phones

**Decision**: keep the action rail absolutely positioned at the card's top-right (a long-standing
52 px target pattern) and reserve its width in the card header at phone widths with a right padding;
the title clamps to two lines. The ring is in flow below the header, so it can no longer cover the
rail.

**Rationale**: moving the rail into every card's DOM would require a new slot in nine card types
and would duplicate the buttons for screen readers. Reserving the box keeps one rail, one DOM node
and one tab order, removes the visual overlap, and keeps desktop unchanged. The no-overlap helper
measures the card's own parts; the rail is a cell-level control and is also asserted separately by
the existing mobile suites.

**Alternatives considered**: a `CardActions` context (over-engineered for a hotfix); a static row
above the card (changes reading order and adds vertical space on every card).

## R5. Number formatting with `useGrouping: "always"`

**Decision**: one public formatter (`frontend/src/lib/numbers.ts`) and one low-level constructor
(`frontend/src/lib/intl.ts`). `numberFormat()` always merges `useGrouping: "always"` into the
options. On construction, if `"always"` throws `RangeError`, it builds the locale formatter with
`useGrouping: true`, and the wrapper regroups the integer parts of `formatToParts` with the locale's
own group separator. The constructor also verifies the option has an effect (`1000` groups); if the
engine silently ignored it, the same regrouping path is used.

**Rationale**: the Spanish `minimumGroupingDigits: 2` is the actual cause: `1370.52` → `1370,52`;
`18920` → `18.920`. `"always"` is the standard fix (ECMA-402). A post-processing fallback preserves
currency placement (`1.370,52 USD` versus `USD 1.370,52`) and decimals, unlike swapping to `en-US`
for the whole string. English is unaffected because it already groups from 1.000.

**Alternatives considered**:

- *Switching the locale to `es-419` or `en-US`*: changes currency placement, month names and
  decimal separators across the product.
- *`minimumGroupingDigits: 1` alone*: not supported everywhere and not part of the requested API;
  `"always"` is the documented request.
- *Post-processing the final string with a regex*: risks changing digits in currency codes, dates or
  compact suffixes; `formatToParts` confines the edit to integer parts.

## R6. One backend formatter

**Decision**: move `_group`, `fmt`, `fmt_change` and `fmt_date` into `backend/app/reports/numbers.py`
and re-export them from `app/reports/pdf.py` (existing imports keep working); `engine/report.py`
keeps delegating. Add a backend test with the same table of cases as the frontend.

**Rationale**: Python's `f"{abs(n):,.2f}"` already groups from 1.000 in both languages, which is why
the PDF is right while the phone is wrong. The module boundary makes that a tested contract and
stops a future `fmt` copy from reintroducing a locale bug.

**Alternatives considered**: creating a locale-aware Python `Intl` clone (Babel/ICU not in the
stack); keeping `pdf.fmt` as the only implementation but not naming the module (the brief asks for
one formatter module on the backend).

## R7. Regression net: measuring parts, not classes

**Decision**: add `data-card` to every card wrapper and `data-part="header|figure|legend|caption"` to
its structural blocks. The Playwright helper reads each card's parts with
`getBoundingClientRect()` and fails when two parts intersect by more than a 1 px tolerance or a part
leaves the card (also 1 px). It runs on the eight donuts + four KPIs fixture at six widths, both
themes, and after clicking one slice.

**Rationale**: four mobile defects in 056/059/062 were marked complete because tests asserted class
names; a real layout engine is the only oracle for overlap. The 1 px tolerance absorbs sub-pixel
rounding and borders on a `deviceScaleFactor` device.

**Alternatives considered**: screenshot diffing as the primary gate (noisy across fonts/platforms);
axe (accessibility, not geometry).

## R8. Fixture without a new permanent report

**Decision**: the spec intercepts `GET /api/reports/ventas-marca/data` and replaces the layout with
four KPI components and the eight donut components (all bound to the real ranking views), and
synthesises 25 ranking rows per view with long Spanish product names. `top_n: 10` yields ten slices
plus «Otras»: exactly the 11 legend rows of the evidence. No backend seed, migration or permanent
report is added.

**Rationale**: the seeded `ventas-marca` report already has the eight donuts and four dimensions
that cross-filter tests depend on. Mutating the payload keeps those tests untouched while producing
the geometry the production dashboard has. The fixture stays deterministic and needs no database
changes.

**Alternatives considered**: extending `tests/e2e_schema.py` with 11 brands and 25 products (would
change the shared fixture and the cross-filter expectations); a static HTML fixture (would not
exercise the real components, cross-filter or themes).

## R9. Snapshots

**Decision**: the Playwright suite captures one screenshot per donut card at 393 px in light and
dark themes, compares the 16 committed baselines under
`frontend/tests/e2e/mobile-overlap.spec.ts-snapshots/` (project `chromium-393`, Linux) with
`toHaveScreenshot` (maxDiffPixelRatio 0.01), and attaches each image to the report. Chromium only
(the project's deterministic engine for visual evidence); geometry assertions run on Chromium at all
six widths.

**Rationale**: the brief asks for snapshots of the eight cards in both themes; Playwright's
per-card `toHaveScreenshot` is the existing toolchain (no new dependency). The fixture is
intercepted and deterministic, so a local baseline is meaningful. Baselines are generated once on
the same Playwright/Chromium version CI pins.

**Alternatives considered**: a custom PNG folder without comparison (does not fail on regression);
Vitest HTML snapshots (no visual evidence, no layout engine).
