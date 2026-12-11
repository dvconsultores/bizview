# Implementation Plan: Result-Based AI Analysis

**Branch**: `077-result-ai-analysis` | **Date**: 2026-12-06 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/077-result-ai-analysis/spec.md`, the 076 analytics
implementation it builds on, and the repository constitution.

## Summary

Add a **text-only “Analyze this dashboard result”** capability. The reader opens the analysis from
the report they are already looking at, and the AI explains **only that fetched result** — its
summary, observations, changes, risks, opportunities, recommendations, limitations and evidence.

The analysis deliberately does **not** re-query anything:

1. the browser already holds the standard dashboard payload (`GET /api/reports/{id}/data`);
2. the analysis request carries that payload plus the `result_version` it was bound to;
3. the backend re-authorizes, re-validates the closed selection, compares `result_version` with the
   server's current `data_version` (stale detection) and refuses on a mismatch;
4. product code composes a **bounded, privacy-safe context** from the active scope, the visible
   KPI/ranking/trend/table values, labels, units, currency, caveats and errors;
5. the AI interprets that context only — every number stays a server-composed value, and the model
   is told the supplied result is the only source of truth;
6. the backend validates the answer against a closed schema (extra keys, unbounded text and
   ungrounded observations/recommendations are refused) and returns the structured document;
7. exactly one attempt is audited and counted with the existing analytics entitlement, rate limit,
   quota, retention and error policies.

Follow-up questions reuse the same payload and version plus the previous analysis, so the AI can
answer without silently changing the dashboard state.

## Technical Context

**Language/Version**: Python 3.13 / FastAPI / SQLAlchemy (backend); TypeScript 5.9 / React 19 /
Vite 8 / Tailwind 3.4 (frontend). No new stack component.

**Primary Dependencies**: existing `pydantic` v2, the existing analytics package
(`app.analytics.settings`, `app.analytics.audit`, `app.analytics.limits`), the existing access check
(`app.api.reports.report_context`), the existing report definition/version metadata
(`app.engine.report`), the existing AI provider layer (`app.ai.get_provider`), and the existing
React report data and sheet/`View`/`CopyButton` patterns. No new npm or Python dependency.

**Storage**: PostgreSQL product schema only. No new table and no migration: analysis attempts are
reused through `analytics_attempt` (which is also the retention store) and the existing audit
channel `analytics_question`. No change to dashboard tables, filters or fetch behavior.

**Testing**: pytest (context construction, byte budget, privacy, visible-view filtering, grounding,
stale detection, empty/partial, malformed output, provider failure, entitlement/audit reuse);
Vitest (action, loading, error, stale, sections, evidence, limitations, follow-up, copy, no
dashboard refetch, no URL mutation); repository lint/type/build/compat gates; and the
SC-001–SC-005 evaluation fixtures and rubric once a provider and database are available (see
Evaluation Plan).

**Target Platform**: mobile web first (360/393 px), then desktop. The action lives in the existing
report actions menu; the panel reuses the existing `View` sheet.

**Performance Goals**: the endpoint performs no dashboard data query; it adds one metadata read
(`data_version`) and one provider call. The first answer targets the spec's 10-second p95; empty
results answer immediately without a provider call.

**Constraints**: the spec's FR-002, FR-004, FR-016, FR-017 and FR-018 are the normative
constraints (no new dashboard query, no hidden or non-visible data, bounded context, unchanged
filters/layout/fetch, text only); the closed structured response is FR-011 and bilingual text is
the constitution's requirement. No constraint beyond those and the Constitution Check applies.

**Scale/Scope**: one installation; the existing analytics quotas (300 questions/month installation,
100/user, 10/5 min with a 2-minute cool-down) bound the feature; one report and one result at a
time; context bounded to 24 KB and 8 views.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle / gate | Verdict | Evidence |
|---|---|---|
| I. Mobile-First, Always | **Pass** | The action reuses the report-actions menu and the panel reuses the `View` sheet, the phone-first control set at 360/393 px; Tailwind only. |
| II. Backend as ETL, Direct Reads by Exception | **Pass** | The analysis reads no origin and runs no dashboard query; it works on the already-fetched aggregate payload and metadata only. |
| III. Source of Truth Is External | **Pass** | No origin connection, write or credential is introduced. |
| IV. Separated Concerns by Folder | **Pass** | Backend logic in `backend/app/analytics/` and the route in `backend/app/api/analytics.py`; frontend in `frontend/src/analytics/` and `frontend/src/components/analytics/`; tests in their existing folders. |
| V. Fixed Technology Stack | **Pass** | Reuses FastAPI, pydantic, the existing AI layer, React, Vite, Tailwind. No new dependency. |
| VI. Data Tuning Over Raw Storage | **Pass** | No data model change; analysis consumes pre-computed engine aggregates. |
| VII. One Product, Many Installations | **Pass** | Nothing installation- or customer-specific in code; behavior follows the existing analytics settings. |
| VIII. AI Is Optional and Private | **Pass with condition (C1)** | Off unless the installation enables analytics (existing gate); inputs documented below; only aggregates/metadata composed by product code; no credentials, hosts, raw rows, hidden views or identities; provider key never returned. The principle's enumeration of in-product AI surfaces does not yet name result analysis — see the scope note below and T039. |
| IX. Spec-Driven Reporting | **Pass** | The feature is a product surface, not a report artifact; it does not author or mutate reports. |
| Spanish + English text | **Pass** | New server messages in `app/i18n/{es,en}.py`; new UI strings in `src/i18n/{es,en}.ts`. |
| No destructive migration | **Pass** | No schema change. |

### AI inputs documented (Principle VIII)

The provider receives only: report id/title/currency; selection (period, current range, compare,
previous range, partial flag, grain); active filters as `{dimension label, values}`; declared metric
and dimension names with localized labels and formats; visible view summaries (KPI items with
label/value/previous/change, ranking items with key/value/share/change, sampled trend points, table
columns and up to 10 rows); caveats/errors as product codes or engine messages; the server
`result_version`; the optional follow-up question and previous structured analysis; and the locale.
It never receives credentials, hosts, connection strings, session data, user identities, hidden
views, `source_views`/`ignore_views`, the dialog/table payload, or internal database identifiers.

### Principle VIII scope note (C1)

Principle VIII says that AI inside the product is limited to read-only help, AI-assisted structure
generation and connectors that consume approved reports. Result-based analysis is a fourth
read-only surface: it writes nothing, authors nothing, exposes no tools, runs no command and
receives only the product-composed aggregates and metadata listed above.

The constitution now names this bounded surface through the approved feature-077 amendment
(version 3.3.1 → 3.4.0). The feature remains behind the existing analytics entitlement and off by
default.

**Approved amendment.** Principle VIII now includes “read-only interpretation of a dashboard
result the reader has already fetched” — one pass that explains visible aggregates and metadata of
an approved report, with no tools, writes, dashboard re-query, hidden rows, other reports or
credentials. The constitution was amended from 3.3.1 → 3.4.0 with a Sync Impact Report entry; no
other principle or constraint changed.

## Evaluation Plan (SC-001–SC-005)

None of these targets has been measured. The fixtures (`backend/tests/fixtures/analysis_eval/`), the
offline scorers (`backend/tests/test_result_analysis_eval.py`) and the SC-004 harness
(`backend/scripts/bench_analysis_latency.py`) exist, but `.env` sets `AI_PROVIDER=anthropic` with no
API key present and `DATABASE_URL_BI` remains unavailable, so no provider run or evaluator session
can happen yet. Until tasks T040–T044 run, no target may be reported as met.

**Fixture format.** One JSON file per case under `backend/tests/fixtures/analysis_eval/`:

```json
{"id": "scope-filters-01", "spec_ref": "US1.3", "locale": "es",
 "fetch_payload": {"views": ["…the standard GET /api/reports/{id}/data payload…"]},
 "selection": {"…": "closed selection"}, "filters": {"…": "active filters"},
 "expected": {"report": "Ventas", "period": "2026-09-27 – 2026-09-28",
              "compare": "previous_period", "filters": ["Producto: Vacuna_triple"],
              "values": ["Ventas netas: 165 502,98 USD"], "unsupported": false,
              "limitation_required": false}}
```

**SC-001 (scope/value accuracy, ≥90%).** For each fixture, compare the response `scope` and the
cited evidence with `expected` (report, period, comparison, filter labels/values, KPI labels and
values). A case passes only when every expected field appears and no field contradicts the
payload. Score = passing cases / total cases; gate at ≥0.90.

**SC-002 (evidence traceability, ≥95%).** Count every item in `observations`, `changes`, `risks`,
`opportunities` and `recommendations` (the closed schema already refuses an unsupported
observation or recommendation). A claim is traceable when `evidence` is non-empty and every entry
appears verbatim in the fixture's expected visible labels/values. Score = traceable claims / total
claims; gate at ≥0.95.

**SC-003 (unsupported questions, ≥90%).** Fixtures with `"unsupported": true` ask for evidence the
result does not contain. A case passes when `limitations` is non-empty, names the missing
evidence, and no invented entity or number appears. Score = passing cases / unsupported cases;
gate at ≥0.90.

**SC-004 (latency, ≤10 s in ≥95% of requests).** Measure wall time from request start to response
on a provider-available installation over N ≥ 40 normal requests. Compute the nearest-rank 95th
percentile; gate at p95 ≤ 10 000 ms. Record provider, model and installation.

**SC-005 (evaluator comprehension, ≥80%).** Protocol: ≥5 evaluators, each reading ≥10 generated
analyses without prompting; per analysis each evaluator identifies (a) the main result, (b) the
most important change and (c) one supporting contributor. A pair passes when all three match the
fixture's expected values. Score = passing pairs / total pairs; gate at ≥0.80.

**Gate classification.** SC-001–SC-004 are pre-merge gates once a provider and database are
available. SC-005 is an **accepted post-launch measurement, not a pre-merge gate**: it needs human
evaluators who cannot run in CI, so the technical merge gate is SC-001–SC-004 plus the repository
suites. SC-005 is never reported as met; it stays tracked as T044 and is named unmeasured in the
release notes until the protocol runs.

## Edge-Case Rules

- **Units.** The report contract has no separate unit field: a metric's unit is expressed by its
  declared `format` (`currency`, `integer`, `number`, `percent`, `text`) plus the report
  `currency`. An absent format falls back to `number` and an absent currency to the report's
  default; units are preserved as written and never converted. An unsupported or unknown unit
  stays plain (no unit is invented) and, when the unit is required to interpret a value, the
  analysis discloses the limitation. No API field and no migration are added.
- **Mixed currencies.** Each value keeps the currency its view carries (`value_text` includes the
  symbol). The server never sums, compares, ranks or normalises across currencies; when a claim
  would need to combine them, the prompt requires an explicit limitation instead. Tracked as T045.
- **Zero or unavailable previous value.** The payload carries `change.pct = null` when the
  previous value is zero or missing (`engine.periods.change`). The context omits `change_pct` in
  that case, so the server computes no percentage; the prompt requires the response to say the
  percentage cannot be determined. Tracked as T046.
- **Provider timeout.** One provider call bounded by `AI_TIMEOUT_SECONDS` (default 30 s, 1–300);
  no automatic retry. A timeout is `503 model_unavailable`, audited once as `refused` with that
  error code, and the panel offers a manual retry. Tracked as T047.

## Project Structure

### Documentation (this feature)

```text
specs/077-result-ai-analysis/
├── plan.md              # This file
├── spec.md              # Feature specification
├── tasks.md             # Dependency-ordered tasks
└── checklists/
    └── requirements.md  # Spec quality checklist
```

### Source Code (repository root)

```text
backend/
├── app/analytics/
│   ├── schema.py            # + ResultAnalysisItem/ResultAnalysis/AnalyzeResultIn, parse_analysis
│   ├── result_context.py    # NEW: bounded context, prompts, response parsing, empty answer
│   ├── service.py           # + analyze() orchestration (stale, entitlement, audit, usage)
│   └── prompts/
│       └── result_analysis.md  # NEW: system policy for the analysis model
├── app/api/analytics.py     # + POST /api/analytics/analyze
├── app/i18n/{es,en}.py      # + stale_result / invalid_result / invalid_analysis
└── tests/test_analytics_analysis.py  # NEW

frontend/
├── src/analytics/
│   ├── types.ts             # + ResultAnalysis types
│   └── useAnalyze.ts        # NEW: analysis state machine bound to the result version
├── src/api/analytics.ts     # + analyzeResultJson()
├── src/components/analytics/ResultAnalysisPanel.tsx  # NEW: sections/evidence/copy/follow-up
├── src/pages/ReportView.tsx # + “Analizar” action + View
├── src/i18n/{es,en}.ts      # + t.analytics.analyze / t.analytics.analysis.*
└── tests/unit/result-analysis.test.tsx  # NEW
```

**Structure Decision**: web application with the existing backend/frontend split; the analysis is a
sub-feature of the existing analytics package, so it reuses the 076 persistence, entitlement and
audit rather than adding a parallel one.

## Design Decisions

- **D1 — No dashboard query.** The request carries the already-fetched payload; the backend
  re-authorizes and re-validates but never calls the report data/engine path. This is what keeps
  FR-002 and SC-006 true.
- **D2 — Server-controlled scope and version.** `reports.report_context` + `engine.selection`
  revalidate access and the closed period/compare/filter set; `engine.data_version` provides the
  current server version. A `result_version` mismatch is a `409 stale_result`.
- **D3 — Bounded context.** Only the primary `views` array is read; views the declared layout does
  not bind are dropped; priority is KPI → ranking → trend → table; ±8 views, 24 KB, per-view item
  caps; overflow adds a `truncated` caveat. Never `source_views`, `ignore_views`, dialog payload,
  `render_reference` or `freshness` beyond the version.
- **D4 — Closed answer.** `ResultAnalysis` forbids extra keys, caps every list and text, replaces
  the provider's `result_version` with the server one, and refuses observations/recommendations with
  no evidence (FR-006).
- **D5 — Empty results.** No visible value means a server-generated structured answer with a
  limitation; no provider call, still one audited/counted attempt.
- **D6 — Follow-ups.** The same payload, selection and version plus `previous_analysis` are sent;
  the version check binds the answer to the analyzed result.
- **D7 — Reuse 076.** `settings.reason`, `limits`, `audit.start/finish/record`, `add_usage`,
  retention purge and the existing error vocabulary are the whole policy; `query.kind = "analysis"`
  labels the attempt in the review page.
- **D8 — Text only.** No capture, ASR, TTS or command parser is imported or exposed.

## Complexity Tracking

No constitution violations. No complexity justification required.
