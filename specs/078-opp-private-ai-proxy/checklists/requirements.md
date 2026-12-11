# Specification Quality Checklist: Internal OPP Privacy Proxy for AI

**Purpose**: Validate specification completeness and quality before implementation, then record what
the implementation proved.

**Created**: 2026-12-09

**Feature**: [spec.md](../spec.md)

## Content Quality

- [x] No implementation details in the user stories (languages, frameworks, APIs)
- [x] Focused on user value and business needs
- [x] Written for non-technical stakeholders
- [x] All mandatory sections completed
- [x] Spanish and English behavior preserved (no UI string changed)

## Requirement Completeness

- [x] No unresolved `[NEEDS CLARIFICATION]` marker
- [x] Requirements are testable and unambiguous
- [x] Success criteria are measurable
- [x] Success criteria are technology-agnostic where they describe outcomes
- [x] All acceptance scenarios are defined
- [x] Edge cases are identified
- [x] Scope is clearly bounded
- [x] Dependencies and assumptions identified

## Feature Readiness

- [x] All functional requirements have clear acceptance criteria
- [x] User scenarios cover primary flows
- [x] Feature meets the measurable outcomes of the Success Criteria (see tasks.md, Phase 8)
- [x] No direct provider path, no public proxy route, no migration

## Contract corrections recorded

- [x] Health is `GET /healthz`, not `/health` (OPP `main` README)
- [x] Transcription audio and form fields are **not** masked; BizView has no audio surface since 076
- [x] OPP holds no key: the installation's `Authorization` is forwarded by OPP
- [x] The "Near AI private approach" named in the opening prompt does not exist in this repository;
      the direct provider transport is what was replaced
- [x] `AI_PROVIDER=anthropic` is not proxied (Messages API, not OpenAI chat) and is refused

## What remains a residual risk (documented, not hidden)

- Free text typed by a reader (`question`) and an earlier answer's prose (`previous_analysis`) can
  carry values nobody declared; OPP cannot detect them. Defaults stay `keep`; a project can mask
  both slots explicitly at the cost of the model losing that text.
- Amounts and dates stay visible by OPP's own design.
- The authoring package is handed to an external AI by a person; it carries structure, not rows, and
  the skeleton documents what is sensitive, but its contents leave BizView's network by design.

## Verification evidence

- [x] `docker compose -f bizview.yml config -q`
- [x] `bash deploy/tests/test_install.sh` (76 passed)
- [x] OPP suites: mapping, client, streaming, security (90 tests, all green)
- [x] Affected AI/analytics/starter suites (green)
- [x] CLI `test_starter.py` + `test_layout.py` (green)
- [x] Frontend `tsc --noEmit` (green)
- [x] Full backend suite: 1885 tests executed in five groups with a fresh schema each (the single
      process run died when the platform killed the Docker PostgreSQL at ~43%). 106 failed + 2
      errored, none in this feature; representative failures reproduce at `HEAD`. Not claimed as a
      clean full-suite pass.
- [x] Real OPP `0.1.0` container end-to-end against a mock upstream: upstream body held
      `[PERSON_5385]` / `[COMPANY_5415]` and no values, the answer was restored, and a streamed
      placeholder split across events came back as `Ana Ruiz`.
- [ ] `sh deploy/tests/test_install.sh` / `sh deploy/tests/test_caddy_widget.sh` under `/bin/sh`:
      both are bash scripts and the Caddy one is blocked by this host's file bind-mount behaviour.
