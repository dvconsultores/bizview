# Feature Specification: Mobile donut cards and thousands grouping

**Feature Branch**: `068-mobile-donut-and-number-grouping`

**Created**: 2026-12-03

**Status**: Draft

**Input**: Production hotfix, owner evidence of 2026-12-03 at `/r/ventas-marca` on an Android phone
(≈ 393 CSS px, light theme): every donut card draws its ring over the card title, its action buttons
and the previous/next card, and the card caption prints across the last legend rows. Separately,
four-digit amounts lose the thousands separator (`5348,25 USD`, `1370,52 USD`) while five-digit
amounts are right (`18.920,00 USD`). Ship A and B together in one release; C is the regression net
that makes a recurrence of A fail the build.

**Builds on**: 026 (declarative layouts), 056/056b (card polish, maximized cards), 059 (mobile
first), 062 (mobile fixes round 2, §4 pie/donut on phones), 065 (shares and dual metrics), 067
(negatives and table shares). Constitution: no change — this restores principle I, *Mobile-First,
Always*.

## User Scenarios & Testing *(mandatory)*

### User Story 1 — A donut card reads top-to-bottom on a phone (Priority: P1)

A reader opens a dashboard on a phone. Each donut card is a normal vertical stack: title (wrapped to
two lines at most), its action buttons, the ring, the legend and finally the caption. Nothing is
drawn over anything else, the card grows to hold its content, and the next card starts below the
previous caption. The ring keeps a readable size and is horizontally centred.

**Why this priority**: this is the production defect: eight of eight donut cards are unusable on the
phone because the ring covers the title and the caption covers the legend.

**Independent Test**: open the `ventas-marca`-shaped dashboard at 360, 393 and 414 px in both themes;
no two marked parts of a card intersect and every part stays inside its card. At 360 px the ring is
no wider than the card's content and its top is not above the header's bottom.

**Acceptance Scenarios**:

1. **Given** a 360–414 px viewport and a donut card with 11 legend rows, **When** the dashboard
   renders, **Then** the document order and the visual order are header → ring → legend → caption,
   and no part overlaps another part or leaves the card.
2. **Given** the same card, **When** the ring is measured, **Then** its square width is
   `min(card content width, 260 px)`, it is centred horizontally and it starts at least 12 px below
   the header.
3. **Given** the same card, **Then** every legend row is at least 32 px high, the name is left, the
   value and share are right-aligned with tabular figures, and a long name wraps to two lines and
   then ellipsises.
4. **Given** the caption, **Then** it follows the legend with at least 12 px of separation and never
   overlaps it.
5. **Given** a viewport of 640 px or more, **Then** the ring stays left and the legend right, and the
   caption still follows the legend in normal flow.

### User Story 2 — Four-digit amounts show their thousands separator (Priority: P1)

A reader sees `1.370,52 USD`, never `1370,52 USD`, in every place a person reads a number: cards,
axes, legends, value chips, tables, KPI comparison lines, captions, PDF, email and CSV captions.
Currency placement, decimals, negative sign and compact forms do not change.

**Why this priority**: it understates/overstates the reading of the amount and fails the customer's
explicit requirement; it is independent of A and must ship in the same release.

**Independent Test**: format the values of the acceptance list in the web and in the PDF; both print
the same grouped strings in Spanish and English.

**Acceptance Scenarios**:

1. **Given** Spanish, **When** `1370.52` is formatted as currency, **Then** the result is
   `1.370,52 USD`.
2. **Given** Spanish, **When** `5348.25`, `999.5`, `1234` and `-1370.52` are formatted as currency,
   currency, integer and currency respectively, **Then** the results are `5.348,25 USD`, `999,50 USD`,
   `1.234` and `−1.370,52 USD`.
3. **Given** a compact figure such as `1,13 M USD`, **Then** it keeps that form; grouping does not
   turn it into a full amount.
4. **Given** a CSV numeric cell, **Then** the exported value stays raw; only captions and labels are
   human-formatted.

### User Story 3 — The phone layout cannot break again unnoticed (Priority: P2)

The team keeps an automated overlap check that measures real bounding boxes on a dashboard shaped
like the production one and runs at 360, 393, 414, 768, 1280 and 1920 px, in both themes and with a
cross-filter applied. A required CI job fails the build when the check fails.

**Why this priority**: four previous mobile defects were marked done because tests asserted classes
instead of geometry; this is the net that catches the next one.

**Independent Test**: run the check against the current build before the fix: it fails at 360–414 px.
Run it after the fix: it passes at all six widths.

**Acceptance Scenarios**:

1. **Given** a fixture with four KPIs and eight donuts (11 legend rows, long names, 25-row views),
   **When** the no-overlap check runs at any of the six widths, **Then** no two parts of a card
   intersect and every part lies inside its card.
2. **Given** both themes and a cross-filter applied, **Then** the check still passes.
3. **Given** a pull request that reintroduces the overlap, **Then** the required CI job fails.

### Edge Cases

- A single-slice donut still draws a circle; the legend has one row and the caption follows it.
- A card whose data has not arrived keeps a minimum height and does not jump when the data lands.
- A long product name wraps to two lines in the legend, then ellipsises; the full name remains in the
  row's accessible name/title.
- A negative or zero category keeps its existing treatment (out of the ring and named in the caption
  by default, or listed when `negatives: list`).
- A four-digit percentage (`1234 %`) groups its integer part.
- A locale that already groups four digits (English) is unchanged: `1,370.52 USD`.
- An engine that only accepts a boolean `useGrouping` still prints `1.370,52`; the fallback does not
  change currency placement or decimals.
- At ≥ 640 px the ring/legend row stays side by side; only the caption moves fully into flow.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Below 640 px the pie/donut card MUST be a normal vertical flow — header (title, at most
  two lines, then actions), ring, legend, caption — with no absolutely positioned or negative-margin
  content and no fixed card height, no `overflow: hidden` clipping and no `aspect-ratio` on the card.
- **FR-002**: The card height MUST be the sum of its content; each block pushes the next down and the
  next card starts after the caption.
- **FR-003**: The ring MUST be a square of `min(card content width, 260 px)`, centred horizontally,
  measured from the card's content with a `ResizeObserver` (never from `window`), and its top MUST be
  at least 12 px below the header.
- **FR-004**: The legend MUST sit below the ring on phones, one row per slice, at least 32 px high,
  name left (two-line clamp then ellipsis), value and share right-aligned with tabular figures.
- **FR-005**: The caption MUST follow the legend with at least 12 px of separation.
- **FR-006**: At 640 px and above the ring stays left and the legend right; the caption follows the
  legend in normal flow at every width.
- **FR-007**: The same overlap audit MUST hold for `bar`, `line`, `area`, `gauge`, `share`, `index`,
  `asset`, `table` and `kpi` cards at 360 px: no element of a card may overlap another element of the
  same card or leave the card's box.
- **FR-008**: Every number shown to a person MUST group thousands from 1.000 upwards in every
  locale. The formatter MUST request `useGrouping: "always"`; on engines that only accept a boolean
  it MUST fall back without changing the locale's separators, currency placement or decimals.
- **FR-009**: Grouping MUST apply to currency, integer, decimal, percent, compact, axis ticks,
  legends, value chips, tables, KPI comparison lines, captions, PDF, email and CSV captions. CSV
  numeric cells stay raw.
- **FR-010**: There MUST be one formatter module on the frontend and one on the backend. No component
  may call `toLocaleString` or `Intl.NumberFormat` directly; a grep gate enforces it.
- **FR-011**: Currency code placement and decimals MUST remain unchanged: `1.370,52 USD` (es),
  `USD 1,370.52` (en); percent keeps its locale space rule; compact forms keep their shape.
- **FR-012**: A Playwright helper MUST read the bounding boxes of `[data-card]` descendants marked
  `[data-part=header|figure|legend|caption]` and assert that no two parts of a card intersect and
  every part lies inside its card.
- **FR-013**: The helper MUST run on a fixture shaped like `ventas-marca` (four KPIs and eight donuts
  with 11 legend rows, long names and 25-row views) at 360, 393, 414, 768, 1280 and 1920 px, in both
  themes and with a cross-filter applied.
- **FR-014**: CI MUST run that check as a required job; a mobile overlap MUST fail the build.
- **FR-015**: Snapshots of the eight donut cards at 393 px MUST be produced in both themes as part of
  the regression evidence.

### Key Entities

- **Card part**: one measured region of a card (`header`, `figure`, `legend`, `caption`) used by the
  regression check; a part belongs to exactly one `[data-card]`.
- **Formatter result**: the human-readable string of a numeric value for a metric format, a locale
  and a currency; the same result is expected from the web and the PDF.
- **Dashboards fixture**: a browser-test payload shaped like the production `ventas-marca` dashboard:
  four KPI cards and eight donut cards, with long names and 25-row views so the legend reaches 11
  rows.

## Success Criteria *(mandatory)*

- **SC-001**: At 360, 393 and 414 px, zero pairs of card parts intersect and zero parts fall outside
  their card on the fixture; the previous code fails this at 360–414 px.
- **SC-002**: At 360 px the ring width is ≤ the card content width and the ring top is ≥ the header
  bottom.
- **SC-003**: The formatter outputs `1.370,52 USD`, `5.348,25 USD`, `999,50 USD`, `1.234` and
  `−1.370,52 USD` in the web and in the PDF.
- **SC-004**: No component calls `toLocaleString` or `Intl.NumberFormat` directly; the grep gate
  passes.
- **SC-005**: The CI job `mobile-overlap` is required and fails on a reintroduced overlap.
- **SC-006**: The eight donut cards of the fixture are snapshotted at 393 px in light and dark themes.

## Assumptions

- The phone breakpoint is the application's existing 640 px (`sm`); below it cards stack.
- The production dashboard and the browser fixture share the shape of the seeded `ventas-marca`
  report; the fixture may be produced by the test from that report's payload.
- The backend already groups four digits because Python's `,` format groups from 1.000; its formatter
  is moved behind one module and covered so it cannot drift.
- CSV numeric cells are intentionally raw, as the specification says; "CSV captions" means the
  human-readable labels around them, of which the current export has none with figures.
- Visual snapshots are added in the existing Playwright suite; the fixture is deterministic
  (intercepted payload) so the images are stable within one browser engine.
