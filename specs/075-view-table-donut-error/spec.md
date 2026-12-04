# Feature Specification: Safe table views and resilient dashboard rendering

**Feature Branch**: `main`

**Created**: 2026-12-04

**Status**: Draft

**Input**: User description: Fix production "Ver como tabla" blank-page failures on donut cards, make date formatting safe, and isolate rendering errors.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Open every card as a table (Priority: P1)

As a dashboard viewer, I can select **Ver como tabla** on any supported card, including donut cards whose report also has monthly trend views, and see the card's rows, totals, and percentage columns without leaving the dashboard.

**Why this priority**: The production failure blocks a primary inspection workflow and can blank the entire page for affected dashboards.

**Independent Test**: Load `r2box-finanzas` or an equivalent fixture containing ranking and monthly trend views over the same metric, activate **Ver como tabla** for each card, and verify the table opens and matches the card.

**Acceptance Scenarios**:

1. **Given** `r2box-finanzas` is loaded, **When** the viewer opens **Ver como tabla** for either donut, any monthly bar chart, either category bar, the gauge, an index card, a KPI, or the table, **Then** the table opens instead of a blank page.
2. **Given** a card has shares, totals, or comparison values, **When** its table is opened, **Then** rows, totals, and percentage columns match the values shown by that card.
3. **Given** the viewer is using a 360 px-wide viewport, **When** they open any card table, **Then** the dialog remains usable, readable, and navigable without horizontal page failure.

### User Story 2 - Keep invalid dates and source metadata safe (Priority: P1)

As a dashboard viewer, I see a stable placeholder instead of an exception when a date-like value is missing, empty, malformed, or represented as a monthly bucket, while valid dates continue to display in the selected language.

**Why this priority**: A single malformed bucket or freshness timestamp currently can interrupt rendering, and the affected source uses full Sheets loading with month-grain trends and incomplete current-month data.

**Independent Test**: Exercise every frontend date display and export helper with `null`, `""`, `"2026-11"`, `"abc"`, and a valid date, then load a month-grain report containing a missing current month and verify no helper throws.

**Acceptance Scenarios**:

1. **Given** a date helper receives `null`, an empty string, or an unparseable value, **When** it formats the value, **Then** it returns `—` and does not throw.
2. **Given** a date helper receives `"2026-11"`, **When** it formats a month bucket, **Then** it returns a localized month representation and does not throw.
3. **Given** a valid date or source freshness timestamp is present, **When** it is rendered or exported, **Then** it remains correctly formatted and does not alter unrelated dimension text such as `USD efectivo`, `USDT/Apolo`, or `Agua y cafetería`.

### User Story 3 - Isolate rendering failures and recover (Priority: P1)

As a dashboard viewer, if one card or the table dialog encounters an unexpected rendering error, I can see a localized recovery state for that area and continue using the rest of the dashboard, filters, and navigation.

**Why this priority**: A page-wide blank state prevents all other dashboard work and makes one bad card disproportionately harmful.

**Independent Test**: Force a render error in one card and separately in the table dialog; verify the remaining cards and page chrome render, then use **Reintentar** and navigation controls.

**Acceptance Scenarios**:

1. **Given** one card throws during rendering, **When** the dashboard renders, **Then** only that card shows `No se pudo mostrar este contenido.` with **Reintentar** and expandable technical detail while the other cards remain usable.
2. **Given** the table dialog throws during rendering, **When** the dialog is open, **Then** only the dialog body shows the same recovery state and the viewer can close it or retry.
3. **Given** an uncaught routed-page error occurs outside a card, **When** the route renders, **Then** a top-level recovery page offers a button back to Inicio and never leaves a blank page.
4. **Given** the interface is displayed in English, **When** any recovery state is shown, **Then** the equivalent English strings are used.

### Edge Cases

- A ranking view and a month-grain trend view share a metric; a ranking table must not attach trend rows or a month bucket formatter unless it explicitly owns that series.
- A trend point has `null`, `""`, `YYYY-MM`, or non-date bucket data.
- The report data ends before the current month while the selected period is `ytd`.
- A Sheets full-load response has missing, null, or malformed `freshness.updated_at` metadata.
- Free-text dimensions resemble dates or contain slashes, accents, spaces, or punctuation and must remain text.
- CSV export encounters the same invalid date-like values as the on-screen table.
- A retry itself fails; the local error state remains available and the rest of the page stays mounted.
- Recovery content must fit and remain actionable at 360 px width.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The system MUST identify and correct the originating data/model defect that sends a ranking table an inappropriate trend series, bucket, grain, dimension value, or freshness value before any date formatter receives it.
- **FR-002**: The system MUST support `YYYY-MM` as a valid month bucket and render it as a localized month label.
- **FR-003**: Every frontend helper that formats dates or date-like values, including bucket, ISO date, range, date-time, date, relative-time, and CSV-export paths, MUST return `—` for null, empty, or unparseable input and MUST NOT throw.
- **FR-004**: Date validation MUST distinguish date buckets and freshness timestamps from free-text dimensions; values such as `USD efectivo`, `USDT/Apolo`, and `Agua y cafetería` MUST remain dimension labels.
- **FR-005**: The table model MUST keep ranking rows and trend series semantically separated, and any attached series MUST carry the grain and bucket values expected by its formatter.
- **FR-006**: The system MUST render an error boundary around each dashboard card so an unexpected card error is contained within that card.
- **FR-007**: The system MUST render an error boundary around the **Ver como tabla** dialog so an unexpected dialog error is contained within that dialog.
- **FR-008**: Local card and dialog recovery states MUST show `No se pudo mostrar este contenido.`, a **Reintentar** action, and a collapsible technical detail; English equivalents MUST be available through the existing locale system.
- **FR-009**: The system MUST provide a final top-level boundary around routed page content with a recovery action that navigates to Inicio.
- **FR-010**: Recovery from one card or dialog MUST NOT remove or disable the remaining dashboard cards, filters, navigation, or table action on unaffected cards.
- **FR-011**: The system MUST preserve the card's displayed rows, totals, shares, and percentage columns when opened as a table.
- **FR-012**: The system MUST keep all recovery states and table interactions usable at a viewport width of 360 px.
- **FR-013**: The implementation MUST include unit coverage for every date helper using null, empty, `2026-11`, `abc`, and a valid date, plus a render-error test proving local containment and non-blank page behavior.
- **FR-014**: The implementation specification MUST record the reproduction call that threw, the value it received, and the confirmed root cause from the dashboard or equivalent fixture.

### Key Entities *(include if feature involves data)*

- **Dashboard card**: A configured visual component bound to one report view, with its own title, actions, data-table model, and isolated recovery state.
- **Table dialog**: The full-screen or maximized presentation of a card's tabular rows, including totals, shares, comparison values, export actions, and isolated recovery state.
- **Report view payload**: A ranking, trend, KPI, table, or tile result with typed metric, dimension, bucket, grain, and freshness metadata.
- **Date-like value**: A value explicitly identified as a date, timestamp, or bucket; free-text dimensions are excluded.
- **Recovery state**: Localized user message, retry action, and optional technical detail shown after a contained rendering failure.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of the cards listed for `r2box-finanzas` open **Ver como tabla** successfully, including both donuts and all month-grain charts.
- **SC-002**: In the affected dashboard and the equivalent fixture, table rows, totals, and percentage columns match their source cards for every tested card.
- **SC-003**: 100% of date-helper cases in the required matrix complete without throwing; invalid cases return `—`, and `2026-11` renders as a month bucket.
- **SC-004**: A forced render failure in one card or the table dialog leaves 100% of unaffected cards, filters, and navigation usable, with no blank routed page.
- **SC-005**: All required table and recovery checks pass at 360 px viewport width without clipped primary actions or page-level horizontal overflow.
- **SC-006**: Valid date and freshness values retain their existing localized output, while invalid or absent values are visibly represented by `—` in the interface and CSV output.

## Assumptions

- The existing Spanish/English locale system is the source of truth for all new recovery strings.
- The existing report payload contract can expose or preserve freshness metadata; this feature does not change the source of truth for Sheets data.
- A retry re-renders or reopens the affected local content using the current report state; it does not reload the whole application.
- Existing card and table actions remain available unless their own local render state is failed.
- Mobile-first layout conventions and the current 360 px acceptance viewport remain applicable.
- The production report may be unavailable in automated environments, so a deterministic fixture with ranking and month-grain trend views is an acceptable reproduction and regression test.
