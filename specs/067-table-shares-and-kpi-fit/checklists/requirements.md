# Specification Quality Checklist: Shares and totals in «Ver como tabla», and KPI numbers that fit

**Purpose**: Validate specification completeness and quality before proceeding to planning
**Created**: 2026-12-02
**Feature**: [spec.md](../spec.md)

## Content Quality

- [x] No implementation details (languages, frameworks, APIs)
- [x] Focused on user value and business needs
- [x] Written for non-technical stakeholders
- [x] All mandatory sections completed

## Requirement Completeness

- [x] No [NEEDS CLARIFICATION] markers remain
- [x] Requirements are testable and unambiguous
- [x] Success criteria are measurable
- [x] Success criteria are technology-agnostic (no implementation details)
- [x] All acceptance scenarios are defined
- [x] Edge cases are identified
- [x] Scope is clearly bounded
- [x] Dependencies and assumptions identified

## Feature Readiness

- [x] All functional requirements have clear acceptance criteria
- [x] User scenarios cover primary flows
- [x] Feature meets measurable outcomes defined in Success Criteria
- [x] No implementation details leak into specification

## Notes

- Items marked incomplete require spec updates before `/speckit-clarify` or `/speckit-plan`.

### Validation run 1 (2026-12-02)

- **Content Quality / implementation details**: pass with the two exceptions this repository's spec
  style already allows — design-token values (`clamp(28px, 2.6vw, 44px)`, the 22 px floor, 16 px
  comparison row) and YAML keys (`interactions.data_table_shares`, `shares`). Both were given by the
  owner brief as behaviour, not as a choice of technology; no language, framework or API is named.
- **Content Quality / non-technical stakeholders**: pass. The narratives are reader-facing; the
  YAML keys appear only in User Story 4, which is the author's perspective (the product's authoring
  contract is user-visible).
- **Requirement Completeness / no clarification markers**: pass. `[NEEDS CLARIFICATION]` count is 0;
  six decisions that the brief left open are recorded in «Decisiones tomadas (modo autónomo)», per
  the owner's instruction not to ask questions.
- **Requirement Completeness / testable and unambiguous**: pass. Each FR names an observable
  behaviour with its numbers (16 px, 22 px, `100 %`, `0.073`, `pct_<metric>`); FR-012 and FR-020
  name the payload facts the truncation caption needs instead of leaving the denominator implicit.
- **Requirement Completeness / technology-agnostic success criteria**: pass. SC-001…SC-009 describe
  what a reader sees and measures at viewports/sizes; the only mechanism named (`ResizeObserver` in
  the brief) was moved out of the SCs into FR-003 as "measured live", with the mechanism left to the
  plan.
- **Feature Readiness / user stories independently testable**: pass. US1 (numeral fit) and US2
  (shares + totals) are both P1 and each delivers value alone; US3 (sort/search/copy) and US4
  (author switch) sit on top without redefining them.
- **Feature Readiness / no implementation leak**: pass, as noted above (tokens and YAML keys only).

**Result**: all items pass. Ready for `/speckit-plan`.

### Validation run 2 (2026-12-02, second-round amendment)

The specification gained User Stories 5 and 6 (the folded negatives legend and the complete, paged
table) and FR-024…FR-030; the numeral rule is now `clamp(24px, 2vw, 36px)` with a 20 px floor. All
checklist items still pass:

- **No implementation details**: the new requirements are reader behaviour plus the authoring key
  `negative_label` and the response facts (`row_count`, `total`, `subtotal`), all of which the product
  shows; no language/framework/API is named.
- **Testable**: SC-010 (legend lines, card height), SC-011 (307 rows, 7 pages, search on page 6, CSV
  307 + totals) and SC-012 (36 px cap, one line at the three widths) are directly assertable.
- **Clarification markers**: still 0; the second round's open points are recorded as decisions (the
  complete-table request, the KPI/trend exception, the 50 000-row cap, the clickable line).

### Validation run 3 (2026-12-02, negatives decision)

The customer removed the negative detail from the dashboard: User Story 5 and FR-024/FR-025 now say the
negatives are neither drawn nor listed (caption line + `negatives: hide|list`), and SC-010 demands
exactly `top_n + 1` legend lines. All checklist items still pass: the requirement is reader-visible,
measurable (line count, caption text, five-line list cap) and records its decision in the spec.

### Validation run 4 (2026-12-02, dialog follows the selection)

D gained the requirement that the dialog reflect the active cross-filters, show the filter chips, let a
row click add/remove a filter and refresh in place, and keep the source card's own dimension complete
(like its chart). Recorded as US6 scenarios 6–8, FR-031…FR-033 and SC-013; all checklist items still
pass (reader-visible, measurable through row sets, totals, chips and an `IN (a, b, c)` request).
