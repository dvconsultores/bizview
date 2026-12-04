# Voice Audit Checklist: Broad Dashboard Commands and Safe Rejection

**Purpose**: Review whether voice-command requirements are complete, precise, safe, and measurable for broad filter/period speech and rejection of unrelated requests.
**Created**: 2026-12-04
**Feature**: [../spec.md](../spec.md)

**Note**: This custom checklist is generated from the voice-command audit request and existing feature context.
**Review Ownership**: This is a reviewer-owned requirements-quality artifact. Mark `[x]` only when the reviewer determines the requirement-quality criterion is satisfied.
**Marker Semantics**: `[x]` means requirements quality was reviewed; it does not mean implementation is complete.

## Requirement Completeness

- [ ] CHK001 Does the specification define the complete supported vocabulary for periods, years/generations, comparisons, filters, cards, and tables in Spanish and English? [Completeness, Spec §FR-009, FR-020]
- [ ] CHK002 Does it explicitly require arbitrary accessible filter values rather than a hardcoded list such as Jesús or Biológicos Forte? [Gap, Spec §FR-012]
- [ ] CHK003 Are filler, polite wording, reordered phrases, missing accents, singular/plural forms, and common ASR substitutions covered? [Gap]
- [ ] CHK004 Are cooking, jokes, weather, downloads, email, authoring, and administration explicitly refused categories? [Completeness, Spec §FR-014]
- [ ] CHK005 Does it define mixed-command behavior when an allowed action is combined with a forbidden request? [Completeness, Edge Case]
- [ ] CHK006 Are requirements defined for the complete lifecycle from permission through audio cleanup, ASR, parsing, resolution, URL application, feedback, limits, and audit? [Completeness, Spec §FR-006–FR-017]

## Requirement Clarity

- [ ] CHK007 Is “understand all filter values” clarified as access-scoped values from the current report and selection? [Clarity, Spec §FR-012]
- [ ] CHK008 Is “confident match” quantified with explicit scoring, tie, and low-confidence thresholds? [Ambiguity, Spec §FR-012]
- [ ] CHK009 Is transcript normalization clearly separated from preservation of meaningful warehouse-value tokens? [Clarity, Gap]
- [ ] CHK010 Is the response contract clear for applied, ambiguous, unsupported, no-match, unavailable-option, permission, provider, quota, and rate-limit outcomes? [Clarity, Spec §FR-008, FR-012, FR-014, FR-016]
- [ ] CHK011 Is “generation” defined consistently as a year/range command rather than an unrelated action? [Ambiguity, Gap]
- [ ] CHK012 Are Spanish and English refusal semantics explicit so irrelevant speech cannot become a dashboard command? [Clarity, Spec §FR-014]

## Requirement Consistency

- [ ] CHK013 Are broad natural-language forms and the closed action allow-list consistent, so language coverage never expands capabilities? [Consistency, Spec §FR-009, FR-014]
- [ ] CHK014 Are names-only model privacy and local filter-value matching explicitly consistent? [Consistency, Spec §FR-010, FR-012]
- [ ] CHK015 Are fallback rules consistent with the requirement that arbitrary speech must not become a command merely because it contains a month, year, or number? [Conflict, Spec §FR-009–FR-011]
- [ ] CHK016 Are auto-stop, manual stop, no-speech cancellation, retry, and duplicate-submit requirements mutually consistent? [Consistency, Spec §FR-006, Edge Cases]
- [ ] CHK017 Are transcript retention, audit, privacy, and provider-boundary requirements aligned across spec, docs, and contracts? [Consistency, Spec §FR-017, FR-019]

## Acceptance Criteria Quality

- [ ] CHK018 Can broad filter recognition be measured with accents, ASR errors, filler, multiple values, multiple dimensions, and dimensionless values? [Measurability, Gap]
- [ ] CHK019 Can unsupported-command safety be measured with `cocina un bistec`, `cook a steak`, jokes, weather, email, downloads, authoring, and mixed commands? [Acceptance Criteria, Gap]
- [ ] CHK020 Do success criteria define both supported-command recognition and zero application for unsupported commands? [Measurability, Spec §SC-002, SC-003, Gap]
- [ ] CHK021 Can no-partial-application for mixed commands be objectively verified? [Acceptance Criteria, Edge Case]
- [ ] CHK022 Are latency and resource limits specified for searching thousands of access-scoped filter options? [Measurability, Spec §FR-012, Gap]

## Scenario Coverage

- [ ] CHK023 Are primary scenarios complete for period, year, comparison, filter, card, table, and navigation commands? [Coverage, Spec §US1–US2]
- [ ] CHK024 Are alternate Spanish and English natural-language forms documented, including reordered words and polite filler? [Coverage, Gap]
- [ ] CHK025 Are exception scenarios complete for empty speech, malformed ASR, unsupported language, no match, ambiguity, and unavailable report options? [Coverage, Spec §Edge Cases]
- [ ] CHK026 Are recovery requirements defined for denied permission, busy microphone, provider timeout, retry, and ambiguity choice? [Coverage, Spec §US3, Gap]
- [ ] CHK027 Are privacy/security scenarios covered for share links, embeds, ungranted users, disabled installations, model fallback, and audit review? [Coverage, Spec §US3–US4]

## Edge Case Coverage

- [ ] CHK028 Does the specification define similar values, prefixes, accent-only differences, and near-homophones? [Edge Case, Spec §FR-012]
- [ ] CHK029 Does it define several values in one dimension and values spanning multiple dimensions? [Edge Case, Spec §FR-012]
- [ ] CHK030 Does it define filler that overlaps with a legitimate warehouse value? [Edge Case, Gap]
- [ ] CHK031 Does it define valid period/year tokens inside unrelated speech? [Edge Case, Gap]
- [ ] CHK032 Does it define cleanup and idempotency when auto-stop and pointer-up happen together? [Edge Case, Spec §US1, Gap]
- [ ] CHK033 Does it define server-side duration validation independently of browser metadata? [Edge Case, Gap]

## Non-Functional Requirements

- [ ] CHK034 Are accessibility requirements specified for recording, transcript, error, ambiguity, retry, and refusal feedback? [Completeness, Spec §FR-008, Gap]
- [ ] CHK035 Are browser/OS permission, HTTPS, and Permissions-Policy requirements specified without assuming one browser? [Coverage, Spec §FR-006, Gap]
- [ ] CHK036 Are privacy requirements explicit about audio, transcript, model catalogue, filter values, credentials, and identity? [Security, Spec §FR-010, FR-015, FR-017]
- [ ] CHK037 Are degradation requirements defined when ASR or model fallback is unavailable? [Resilience, Gap]
- [ ] CHK038 Are performance requirements defined for upload, parsing, filter resolution, and end-to-end feedback? [Performance, Spec §SC-001, Gap]

## Dependencies and Assumptions

- [ ] CHK039 Are ASR languages, audio containers, browser fallback, provider limits, and timeout assumptions consistent with implementation? [Dependency, Spec §Assumptions]
- [ ] CHK040 Is bounded, access-scoped option retrieval documented and validated? [Assumption, Spec §FR-012]
- [ ] CHK041 Are report dependencies documented for custom periods and custom comparisons? [Dependency, Spec §FR-009, Edge Cases]
- [ ] CHK042 Is the distinction between parser confidence, model classification confidence, and matcher confidence documented? [Dependency, Gap]

## Ambiguities and Conflicts

- [ ] CHK043 Does the spec resolve “all filter/period audio” versus the finite action allow-list by defining broad language but narrow semantics? [Conflict, Spec §Scope, FR-014]
- [ ] CHK044 Does it define whether low-confidence parsing is refused, confirmed by the user, or sent to fallback? [Ambiguity, Gap]
- [ ] CHK045 Does it define whether unsupported requests consume quota and how they are audited? [Ambiguity, Spec §FR-016–FR-017]
- [ ] CHK046 Does it define exact localized wording for “I do not understand” versus “I cannot do that by voice”? [Ambiguity, Spec §FR-008, FR-014]

## Notes

- Mark items `[x]` only after review confirms the requirement-quality criterion is satisfied.
- This checklist evaluates requirements quality, not implementation behavior.
- `/speckit-implement` reads checklist state as a gate and must not modify markers.
