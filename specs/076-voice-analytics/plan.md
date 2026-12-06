# Implementation Plan: Voice analytics questions

**Branch**: `076-voice-analytics` | **Date**: 2026-12-05 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/076-voice-analytics/spec.md`, the Feature 069
contracts and run report, and the repository constitution.

## Summary

Add a **separate, opt-in analytics surface** to a report: the reader holds a “Preguntar” control,
speaks a question, and receives a compact answer grounded in the report, period, comparison,
filters and access the reader already has. Analytics never changes the dashboard URL or any report
control.

The pipeline is deliberately different from Feature 069:

1. reuse 069's audio capture, audio validation and ASR provider;
2. **do not** call the Feature 069 command parser, command schema or command model fallback;
3. interpret the question with a new deterministic analytics parser first and a **new** model
   fallback only to produce a closed `AnalyticsQuery` document (names and question text only);
4. validate that query against the access-checked report definition and the current selection;
5. compute every number with the existing report engine;
6. build the answer sentence, facts, scope and evidence with server-side Spanish/English templates;
7. audit exactly one attempt and never mutate the dashboard.

The MVP is deterministic where it matters: the model may choose **which** declared metric,
dimension or question kind the reader meant, but it never sees warehouse values and never writes
the answer. Totals, averages, rankings, comparisons, trends, summaries and bounded recommendations
are calculated by Bizview. Forecasts and causal explanations are explicitly refused in the MVP
and remain a later phase.

## Technical Context

**Language/Version**: Python 3.13 / FastAPI / SQLAlchemy / Alembic (backend); TypeScript 5.9 /
React 19 / Vite 8 / Tailwind 3.4 (frontend). No new stack component.

**Primary Dependencies**: existing `pydantic` v2, existing report engine
(`app.engine.report`, `app.engine.periods`), existing access check
(`app.api.reports.report_context`), existing voice audio/provider layer
(`app.voice.provider`, `app.voice.audio`), existing AI provider layer
(`app.ai.get_provider`) for structured query extraction, existing React report data hook and
Toast/Sheet patterns. No new npm or Python dependency.

**Storage**: PostgreSQL product schema. New `analytics_settings` (singleton),
`analytics_usage` (user × month) and `analytics_attempt` (one row per attempt, also the retention
store). New columns on `app_user` for the grant/self-off/limits. New audit kinds. No change to
069's `voice_settings`, `voice_usage` or `voice_command` tables or to the 069 intent schema.

**Testing**: pytest (pure query parser/schema, engine facts, access, limits, audit, model fallback
request capture, API, migration), Vitest (panel state, no URL mutation, scope/evidence rendering,
clarification choices), Playwright (ask a question, answer, scope, no URL change, mobile layout,
069 command regression), docs parity and repository gates.

**Target Platform**: mobile web first (360/393 px), then desktop. The analytics trigger lives in
the report header, not as another floating element, so the 069 mic geometry remains untouched.

**Performance Goals**: deterministic path for common questions under 2 s excluding ASR; end-to-end
answer or clarification under 5 s for at least 95% of the benchmark when the fake provider is used;
model fallback bounded to 5 s and always degradable to a clarification/refusal. No answer may block
the report from rendering.

**Constraints**: off by default; separate installation toggle, per-user grant and self-off; the
provider key is never returned; no raw rows, values, identities or credentials reach a model; no
dashboard URL mutation; no arbitrary SQL; no authoring; no downloads/email/settings actions;
answers only from the selected report's declared metrics and dimensions; no free-form model prose.

**Scale/Scope**: one installation; 300 questions/month installation default, 100 questions/month
per user default, 10 questions/5 minutes with a 2-minute cool-down; 30 s/1 MiB voice questions;
maximum ranking size 5 (hard maximum 10); one report at a time.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle / gate | Verdict | Evidence |
|---|---|---|
| I. Mobile-First, Always | **Pass** | The entry point is a report-header button; the answer panel is a mobile bottom sheet at 360/393 px and reuses the existing dialog/sheet conventions. It adds no floating element competing with the 069 mic. |
| II. Backend as ETL, Direct Reads by Exception | **Pass** | All facts come from the existing engine over the same optimized/direct report path and the same access check; no new origin query, no arbitrary SQL. |
| III. Source of Truth Is External | **Pass** | No source, schema, credential or origin write is introduced. |
| IV. Separated Concerns by Folder | **Pass** | New backend package `backend/app/analytics/` and router `backend/app/api/analytics.py`; new frontend `frontend/src/analytics/` and `components/analytics/`; tests in their existing folders. |
| V. Fixed Technology Stack | **Pass** | FastAPI/SQLAlchemy/Alembic and React/Tailwind/Vitest/Playwright only; no new dependency. |
| VIII. AI Is Optional and Private | **Pass** | Analytics is off by default; the model receives only the question text and a names-only catalogue; it never receives metric figures, rows, dimension values, identities or credentials. Numbers and prose are product-generated. A local AI provider remains usable through the existing layer. |
| IX. Spec-Driven Reporting | **Pass** | Analytics answers from the already-imported report definition; it authors nothing and cannot create/change reports. |
| Credentials encrypted, write-only | **Pass** | Reuses the environment-held AI/voice keys; no key enters an API response or the database. |
| Bilingual + docs parity | **Pass planned** | New ES/EN strings, guide topic and INSTALL section; `check_docs_parity.py` remains a gate. |
| Audit and limits | **Pass planned** | One attempt row and one audit event; separate caps, rate limit and retention. |
| License / source link | **Pass** | No new external page; existing chrome retains the source link. |

No violations. No Complexity Tracking entry.

## Specification audit and decisions

The specification is usable but leaves several material choices to planning. These are the
decision points; the **recommended** answer is shown here and is the basis of the plan. They must be
approved before implementation, because each changes scope or user experience.

| # | Spec gap / ambiguity | Recommended decision | Impact if changed |
|---|---|---|---|
| D1 | Typed vs voice questions is not specified. | **Voice-only UI in MVP.** The service also accepts a typed question over JSON for tests, clarification clicks and a future accessible input; no typed input is shown in the MVP. | Adding a typed box is a small frontend/API change but expands the surface. |
| D2 | Whether a question may request a different period/comparison/filter from the current dashboard. | **Use the current dashboard scope only.** A question that explicitly names a different period/comparison/filter receives a clarification/refusal telling the reader to select it first. The answer scope always echoes what was used. A question that names a filter value is refused as `scope_mismatch` unless it matches the current filter, because the MVP does not parse new filter values. | Allowing overrides is more useful but makes “grounded in the selected state” ambiguous and complicates filters. |
| D3 | Forecasts and causal explanations are mentioned in the input/edge cases but are not in FR-002's minimum list. | **Defer forecasts and causes.** They return a bounded `not_supported` refusal with a clear message. | Adding them requires history sufficiency rules, backtesting and much stronger evidence UI. |
| D4 | “Averages” have no defined calculation method. | Define three explicit methods: a declared metric's aggregate; mean of per-dimension aggregate values (when a dimension is named); mean of time-bucket values (when no dimension is named). The answer states the method. | A row-level SQL average would be a different number and is not exposed by the declarative engine. |
| D5 | Ranking size and trend history are deferred. | Ranking limit **5** (hard max 10); trends need at least **2 buckets** and use the report selection's grain. Forecasts are deferred. | Larger rankings may disclose more and cost more; history rules affect forecast scope. |
| D6 | Limits and audio ceiling are not fixed. | **300 installation questions/month, 100/user/month, 10/5 min with 2-min cool-down, 5 concurrent, 30 s/1 MiB audio.** | Limits are product policy; defaults can be changed before release. |
| D7 | “External reasoning or speech provider” does not define what may leave. | The model receives the **question text + names-only catalogue**; it receives no aggregates, figures, rows, dimension values or identities. ASR receives the audio; TTS receives one server-generated sentence. | Sending aggregates to a model would require a new privacy review and a different contract. |
| D8 | Follow-up scope is required but no retention mechanism is specified. | The response carries a validated `scope` object. A follow-up may send it back; the server accepts it only when it exactly matches a previous attempt's scope for the same reader and report, then re-validates report access and scope. No separate conversation store is added; the attempt row is the record. | A stored conversation would add retention and cross-user risk; reusing the attempt's own scope keeps the follow-up bound to what was answered. |
| D9 | “Exactly one audit event” versus preflight denials. | Every authenticated submitted attempt, including disabled/no-grant/cap/audio errors, gets **one attempt row and one audit event**. Unauthenticated 401s have no actor and follow the existing API convention. | Changing this changes the audit contract and tests. |
| D10 | SC-008's 5-second target versus an external model call. | Measure the deterministic common path for SC-008; model fallback has a hard 5 s timeout and degrades to a clarification/refusal. The model is not on the path for the benchmark's common questions. | A model-first design cannot honestly promise 5 s at the provider's tail. |
| D11 | “Identity” and “raw values” need a concrete boundary. | Analytics may return aggregate figures and dimension labels already visible in the report (for example a seller name in a ranking), but never user identities, credentials, exact source rows, hidden fields or inaccessible report data. | Stricter rules would exclude rankings by customer/seller. |
| D12 | “Bounded recommendations” has no rule. | Recommendations are deterministic “next check” suggestions. A **5%** adverse change produces `review_decline`; otherwise, when a dimension is named, a leading-group share of at least **50%** produces `review_concentration`; otherwise `no_action`. No generative advice. Thresholds are fixed in the contract and covered by tests. | Generative recommendations would violate the no-model-prose rule. |

## Architecture and data flow

```text
Report header “Preguntar”
        │  voice (reuse 069 recorder)                 ┌──────────────────────────────┐
        ▼                                             │ JSON ask (internal/tests,    │
POST /api/analytics/ask/audio                         │ clarification choice)         │
        │                                             └──────────────┬───────────────┘
        ├─ auth, analytics status, grant, caps, rate, concurrency     │
        ├─ audio validation (reuse 069 audio rules)                  │
        ├─ ASR (reuse 069 provider) ── transcript ───────────────────┤
        ▼                                                             ▼
POST/JSON question + report_id + current selection ──► analytics/service.py
                                                             │
                      ┌──────────────────────────────────────┼──────────────────────────┐
                      ▼                                      ▼                          ▼
             analytics/parser.py                    analytics/model.py           report_context()
             deterministic, report vocabulary       closed query extraction     access + definition
                      │                                      │                          │
                      └──────────────► AnalyticsQuery ◄───────┘                          │
                                             │                                          │
                                             ▼                                          ▼
                                  validate metric/dimension/period/compare ◄──── engine.selection()
                                             │
                                             ▼
                                  analytics/facts.py (engine.aggregate/view helpers)
                                             │
                                             ▼
                                  analytics/answer.py (templates, scope, evidence)
                                             │
                                             ▼
                                  analytics/audit.py (attempt + audit, usage, retention)
                                             │
                                             ▼
                                  JSON answer / clarification / refusal / error
```

**No arrow writes the dashboard URL.** The frontend only renders the answer in local panel state;
it does not import `applyVoiceIntent`, `setParams` or any report-state writer for analytics.

### Routing boundary with Feature 069

- 069's `/api/voice/command` remains command-only. An analytics phrase there is refused by the
  existing analytics guard; that code is not changed.
- 076 has its own `/api/analytics/*` routes, its own trigger and its own state machine.
- 076 never imports `app.voice.parser`, `app.voice.schema`, `app.voice.model`, `app.voice.service`
  or `app.voice.reply` for question interpretation. It may reuse the generic audio checks, ASR/TTS
  provider, and text normalization/formatting helpers.
- A mixed “analytics + command” question in 076 is refused as a whole; it is not executed as a
  command. A command spoken into 076 is unsupported.

## Contracts and schemas

### Closed `AnalyticsQuery`

The parser and model produce a candidate only; the server validates it with `extra="forbid"` and
re-checks every field against the report definition.

```jsonc
{
  "kind": "total | average | ranking | comparison | trend | summary | recommendation",
  "metric": "declared metric id",            // required for total/average/ranking/comparison/trend
  "dimension": "declared dimension id",      // required for ranking, optional for average
  "direction": "top | bottom",               // ranking only; default top
  "limit": 5,                                // ranking only; 1..10
  "period": "mtd | last_month | ... | custom", // optional; validated against the report
  "from": "YYYY-MM-DD", "to": "YYYY-MM-DD",  // only with period=custom
  "compare": "none | previous_period | previous_year | custom", // optional
  "compare_from": "YYYY-MM-DD", "compare_to": "YYYY-MM-DD",
  "filters": [{"dimension": "declared dimension id", "values": ["..."]}]
}
```

Rules:

1. `kind` is closed. No `forecast`, `cause`, `download`, `email`, `authorize` or arbitrary action.
2. `metric` and `dimension` are ids from the **current report definition**, never free text.
3. `period`/`compare`/`filters` must match the current dashboard scope in the MVP (D2); they are
   present so the model cannot silently change scope and so future overrides remain possible.
4. A ranking needs a dimension; an average may have one; a total/comparison/trend does not.
5. `limit` is capped at 10, with a default of 5.
6. Filters are bounded like 069: ≤ 8 dimensions, ≤ 50 values each, ≤ 200 characters per value.
7. Unknown fields, unknown ids and invalid combinations are rejected. The model's candidate is
   never trusted.

### `AnalyticsResult` (HTTP response)

```jsonc
{
  "status": "answered | clarification | refused | error",
  "question": "…",                         // retained only when storage is on
  "engine": "parser | model | none",
  "kind": "total | average | ranking | comparison | trend | summary | recommendation",
  "scope": {
    "report": {"id": "ventas-marca", "title": "Ventas por marca"},
    "selection": {"period": "mtd", "current": {"from": "…", "to": "…"},
                  "compare": "previous_period", "previous": {"from": "…", "to": "…"},
                  "partial": true, "grain": "day"},
    "filters": [{"dimension": "marca", "label": "Marca", "values": ["REVEEX"]}],
    "metric": {"id": "ventas", "label": "Ventas", "format": "currency", "better": "higher"},
    "dimension": {"id": "vendedor", "label": "Vendedor"} | null,
    "data_version": "…", "updated_at": "…"
  },
  "headline": "Ventas de este mes: 243,7 mil USD.",
  "facts": [{
    "metric": "ventas", "label": "Ventas", "format": "currency", "better": "higher",
    "value": 243700, "previous": 164600, "change_pct": 48.1, "change_new": false,
    "dimension": null, "key": null, "share": null
  }],
  "method": "aggregate | mean_by_dimension | mean_by_bucket",
  "recommendation": {
    "code": "review_decline | review_concentration | no_action",
    "label": "Revisa la caída de Ventas",
    "evidence": {"change_pct": -8.2, "top_key": "…", "top_share": 61.4}
  } | null,
  "caveats": ["partial_period", "no_comparison", "truncated", "small_group_count"],
  "choices": [{"id": "metric:ventas", "kind": "metric", "label": "Ventas", "value": "ventas"}],
  "message": "…",                          // localized refusal/clarification/error
  "data_version": "…",
  "duration_ms": 842,
  "remaining": {"questions": 299, "month": "2026-12-01"}
}
```

- `headline`, `label`, `message` and `choices` are localized by the server in `es`/`en`; the
  frontend never composes answer prose.
- `facts` are aggregates only. A ranking may include the dimension key/label (a value already
  visible in the report); no exact row, raw record or user identity is returned.
- `status` is the closed four-state UI contract; `refused` and `clarification` never carry fabricated
  facts. `error` never carries a partial answer.
- `scope` is sufficient for the reader to see what was used and for the frontend to send a
  follow-up. It is re-validated server-side and is not a bearer token.

### Endpoints

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/analytics/status` | signed-in | availability, grant, self-off, provider configuration, limits, reason, retention |
| `POST` | `/api/analytics/ask` | granted | JSON question + `report_id` + current `selection` + optional previous `scope`; used by tests, clarification choices and the future typed input |
| `POST` | `/api/analytics/ask/audio` | granted | raw audio + `X-Analytics-Report`, `X-Analytics-Selection`, `X-Analytics-Locale`, `X-Analytics-Duration-Ms`; ASR then the same service |
| `POST` | `/api/analytics/speak` | granted + replies on | structured headline facts → one server sentence → WAV; no free text |
| `PATCH` | `/api/me/analytics` | granted user | own off/on switch |
| `GET`/`PATCH` | `/api/admin/analytics` | superuser | settings, provider status, usage, grants, outcomes |
| `GET` | `/api/admin/analytics/users` | superuser | per-user grant/usage |
| `PATCH` | `/api/admin/users/{id}/analytics` | admin with `users.can_manage` | grant and limits |
| `POST` | `/api/admin/analytics/grant` | superuser | bulk by role |
| `GET`/`DELETE` | `/api/admin/analytics/questions` | superuser | review/purge stored questions |

Status codes follow 069: `401` unauthenticated, `403` disabled/no grant/self-off/cap, `413` audio
too large, `422` invalid audio/selection, `429` rate limited with `retry_after_seconds`, `502`
provider failure, `503` model unavailable. Every authenticated attempt writes one row and one audit
event, including refusals and preflight limit errors.

### Status reasons

`disabled | no_grant | self_disabled | inactive | no_asr_key | installation_cap | user_cap |
rate_limited | busy | null`. `model_configured` may be false while the deterministic path still
answers; the model fallback is then unavailable.

## Project Structure

### Documentation (this feature)

```text
specs/076-voice-analytics/
├── spec.md
├── plan.md                 # this file
├── research.md             # Phase 0: provider, model, calculation and privacy decisions
├── data-model.md           # Phase 1: tables, states and audit kinds
├── quickstart.md           # Phase 1: runnable validation guide
├── contracts/
│   ├── analytics-api.md    # HTTP endpoints and errors
│   └── analytics-query.md  # closed query, result and validation rules
└── checklists/requirements.md
```

`tasks.md` is the current implementation task ledger and is already present alongside this plan; it
is produced by the Spec Kit task step and now records implemented versus deferred work.

### Source code (repository root)

```text
backend/
├── alembic/versions/0065_analytics_questions.py
├── app/
│   ├── analytics/
│   │   ├── __init__.py
│   │   ├── schema.py       # AnalyticsQuery, scope/facts/answer dataclasses + validation
│   │   ├── parser.py       # deterministic ES/EN question parser (no 069 parser import)
│   │   ├── model.py        # closed query extraction through app.ai; names-only catalogue
│   │   ├── catalogue.py    # report names, metric/dimension/period catalogue; no values
│   │   ├── facts.py        # access-checked engine queries and fact building
│   │   ├── answer.py       # templates, scope, evidence, caveats, recommendations
│   │   ├── settings.py     # singleton settings, grants, usage, status
│   │   ├── limits.py       # caps, rate, concurrency (pure)
│   │   ├── audit.py        # attempt row, audit event, retention
│   │   └── service.py      # orchestration: ASR/question → query → facts → answer → audit
│   ├── api/analytics.py    # viewer/admin routes
│   ├── config.py           # optional ANALYTICS_* settings if approved
│   ├── models.py           # new tables/columns + audit kinds
│   ├── i18n/{es,en}.py     # analytics.* strings
│   ├── worker.py           # retention purge
│   └── cli.py              # retention purge in maintenance
├── app/guide/{es,en}/preguntas-analiticas.md
└── tests/
    ├── test_analytics_parser.py
    ├── test_analytics_schema.py
    ├── test_analytics_facts.py
    ├── test_analytics_answer.py
    ├── test_analytics_model.py
    ├── test_analytics_limits.py
    ├── test_analytics_api.py
    ├── test_analytics_benchmark.py
    ├── test_analytics_migration.py
    ├── test_analytics_retention.py
    └── test_analytics_cli.py

frontend/
├── src/
│   ├── api/analytics.ts
│   ├── analytics/
│   │   ├── types.ts
│   │   └── useAsk.ts
│   ├── components/analytics/
│   │   ├── AnalyticsAsk.tsx
│   │   ├── AnswerPanel.tsx
│   │   ├── ScopeChip.tsx
│   │   ├── ClarifyChoices.tsx
│   │   ├── AnalyticsAdminCard.tsx
│   │   └── AnalyticsProfileCard.tsx
│   ├── pages/ReportView.tsx   # mount header button + panel; no URL writes
│   ├── pages/Profile.tsx      # self-off
│   ├── pages/admin/AI.tsx     # settings card
│   ├── pages/admin/UserDetail.tsx
│   ├── components/Toast.tsx   # no new toast action required
│   └── i18n/{es,en}.ts
└── tests/
    ├── unit/analytics-admin.test.tsx
    ├── unit/analytics-answer.test.tsx
    ├── unit/analytics-no-writer.test.ts
    └── e2e/analytics.spec.ts

docs/INSTALL.md, docs/es/INSTALL.md
.env.example
README.md, README.es.md, CHANGELOG.md
```

**Structure Decision**: mirror the existing feature folders. `backend/app/analytics/` owns the
analytics contract and orchestration; `backend/app/api/analytics.py` only handles HTTP and
translation. `frontend/src/analytics/` owns the state machine and `components/analytics/` the
presentation. Feature 069 runtime files stay untouched. Shared integration points are limited to
`models.py`, the new migration, `main.py`, i18n/config/maintenance wiring, and the report-page
mount point; each must preserve the existing 069 behavior.

## Phase 0 — Research (to write)

`research.md` resolves:

- ASR reuse: same audio rules/provider/timeout as 069; question length and silence behavior.
- Model choice: existing `app.ai` provider/structured output; prompt-injection resistance; no
  aggregate/values in the prompt.
- Calculation semantics: aggregate, mean-by-dimension, mean-by-bucket, ranking share/ties,
  comparison change and partial periods.
- Access: exact `report_context` and `engine.selection` reuse; direct-report row caps.
- Retention and audit: one attempt/event, 30 days, storage toggle, purge path.
- Benchmark: 60 ES + 40 EN questions, expected query/facts, refusals and clarifications.

## Phase 1 — Design artifacts

- `data-model.md`: tables, columns, constraints, lifecycle, audit kinds.
- `contracts/analytics-query.md`: closed query/result schema and validation rules.
- `contracts/analytics-api.md`: routes, headers, statuses and errors.
- `quickstart.md`: fake-provider and real-provider walkthrough.

## Phase 2 — Persistence and settings

1. Migration `0065_analytics_questions`:
   - `analytics_settings` singleton: `enabled=false`, `spoken_replies=false`,
     `monthly_questions=300`, `store_questions=true`, `retention_days=30`;
   - `app_user`: `analytics_enabled=false`, `analytics_self_disabled=false`,
     `analytics_questions_limit=100`;
   - `analytics_usage`: user/month, questions, prompt/completion tokens, cooldown;
   - `analytics_attempt`: one row per attempt; report, scope/query/answer JSONB, outcome, engine,
     duration, error, question text (nullable), timestamps;
   - indexes for user/month and retention;
   - extend the audit CHECK from the live definition with `analytics_settings_updated`,
     `analytics_access_changed`, `analytics_question`, `analytics_questions_purged`.
   - No changes to 069 tables; `voice_*` rows and constraints remain valid.
2. `models.py`: new models/columns and `AUDIT_KINDS` additions.
3. `settings.py`: singleton defaults, status, grant/self-off/limits; provider availability from
   `VOICE_PROVIDER`/`AI_PROVIDER` without exposing keys.
4. `limits.py`: pure caps/rate/concurrency.
5. `audit.py`: start/finish/record/purge; exactly one event per attempt.
6. `worker.py` and `cli.py`: 30-day retention, idempotent.

## Phase 3 — Query parser and schema

1. `schema.py`: `AnalyticsQuery` with `extra="forbid"`, closed kinds, bounded fields and
   cross-field validation; candidate → validated query; never accept unknown metric/dimension.
2. `parser.py`: deterministic ES/EN patterns for the benchmark:
   - total: “total de …”, “cuánto …”, “how much …”, “what was the total …”;
   - average: “promedio …”, “media …”, “average …”, “mean …”;
   - ranking: “top …”, “mejores …”, “peores …”, “quién vendió más …”, “best/worst …”;
   - comparison: “comparado con …”, “vs …”, “compared with …”;
   - trend: “tendencia …”, “evolución …”, “trend …”;
   - summary: “resumen …”, “summary …”;
   - recommendation: “qué debería …”, “recomienda …”, “what should …”, “recommend …”.
   Resolve metric/dimension labels from the current report vocabulary with accent/case folding;
   return clarification on multiple candidates; return `None` when unanchored.
3. `catalogue.py`: names-only catalogue (report title; metric ids/labels/formats/better;
   dimension ids/labels; allowed periods/comparisons; current scope labels; today/timezone/locale).
   No values, figures, rows, users or credentials.

## Phase 4 — Facts and answers

1. `facts.py`:
   - `report_context(db, user, report_id)` and `engine.selection(ctx, pairs, today)` are the only
     access/selection doors;
   - reject a query whose metric/dimension/period/compare is not declared/allowed;
   - use `engine.aggregate` for totals and grouped rankings; add a public, parameterised helper in
     the engine only if the existing private `_dim`/`_metric` composition is needed; never accept
     SQL text from the caller;
   - average: declared metric aggregate / mean of grouped values, with `method` in the answer;
   - ranking: deterministic sort by value then key, limit 5, share over the grand total, previous
     values when comparison is present;
   - trend: bucket aggregates at the selection grain, at least 2 buckets, min/max/first/last;
   - summary: up to 3 metrics with current/previous/change;
   - comparison: requires `sel.previous`; if the dashboard has no comparison, return a clarification
     or `no_comparison` refusal asking the reader to select a comparison (never answer against an
     absent previous range);
   - no data → `answered` with `no_data` caveat, not a fabricated zero; distinguish zero from null;
   - partial period → `partial_period` caveat;
   - direct report row cap/truncation → `truncated` caveat.
2. `answer.py`:
   - localized templates for headline, fact labels, scope, caveats, refusals and clarification;
   - deterministic recommendation rules: decline/surge vs `better` direction (threshold 5%);
     ranking concentration (top share >= 50%) → “review concentration”; otherwise `no_action`;
   - never put model text in the answer.
3. Spoken replay reuses the validated structured answer through the existing closed `ReplyFacts`
   contract; only the server-generated sentence reaches TTS.

## Phase 5 — Model fallback

1. Only after deterministic parsing returns `None`.
2. One `app.ai.get_provider(settings).complete()` call, closed JSON envelope:
   `{"classification":"analytics_question","query":{...}}` or
   `{"classification":"unsupported"}`.
3. Prompt includes the question, names-only catalogue and current scope labels; no values.
4. Strictly parse/validate the candidate; unknown fields/ids, malformed JSON or a prompt that
   contains tool/code instructions are rejected as `refused`/`error`.
5. Hard 5 s timeout; provider failure → `502`/`503` with no answer and one audit event.
6. The deterministic path works without an AI provider; the model fallback is skipped and an
   unrecognised question gets a bounded `unsupported` refusal. `model_configured` remains visible in
   status/settings. (D1/D7; deterministic questions stay available.)

## Phase 6 — API

1. `api/analytics.py` with the routes in the contract.
2. `api/analytics.py` owns HTTP request/response translation; canonical analytics Pydantic models
   remain in `analytics/schema.py`; `main.py` includes the router.
3. Audio route enforces size/duration/magic bytes before provider; selection header is parsed with a
   bounded JSON parser.
4. Status, self-off, admin settings/grants/users/questions; audit each admin change.
5. Tests for one audit event per attempt and no answer on cap/error.

## Phase 7 — Frontend

1. `api/analytics.ts` transport.
2. `useAsk.ts`: idle → listening → transcribing → answered/clarification/refused/error; single-flight;
   no provider code loaded until first press; reuse the 069 recorder module without importing the
   069 command hook.
3. `AnalyticsAsk.tsx` in the report header; `AnswerPanel.tsx` mobile panel with:
   question, scope chips, headline, facts, method, recommendation, caveats, evidence, copy/replay.
4. Clarification choices send a closed choice id + previous scope; no dashboard apply.
5. Spoken replies: opt-in, call `/api/analytics/speak`, play WAV; never auto-play without setting.
6. `ReportView.tsx` mounts the button/panel; **do not** call `applyVoiceIntent` or `setParams` from
   analytics. Add a test that the URL is unchanged.
7. `Profile.tsx` self-off; admin AI card + user grant/limits; i18n ES/EN.
8. Mobile geometry: header trigger, panel inside the viewport; no new floating element; 360/393
   e2e checks.

## Phase 8 — Documentation and rollout

- Guide topic `preguntas-analiticas` (ES/EN), with supported questions, refusals, scope, privacy.
- `docs/INSTALL.md` + `docs/es/INSTALL.md`: separate toggle/grant, provider requirements, limits,
  what leaves, retention.
- `.env.example`: only new variables if D7/config requires them; otherwise document reuse.
- README/CHANGELOG entries; docs parity.
- Feature flag: DB `analytics_settings.enabled` default false + per-user grant. No env flag needed.
- Rollback: disable setting, revoke grants; tables remain dormant.

## Requirements coverage

| Requirement | Plan coverage |
|---|---|
| FR-001 separate interaction | Separate UI trigger, `/api/analytics/*`, separate package/contract; no 069 import for interpretation. |
| FR-002 totals/averages/rankings/comparisons/trends/summaries/recommendations | Phases 3–4; forecasts/causes explicitly deferred (D3), recommendations deterministic (D12). |
| FR-003 grounded scope | `report_context` + `engine.selection`; current scope only (D2); scope echoed. |
| FR-004 classification | Closed statuses `answered/clarification/refused/error`; deterministic first, model candidate only. |
| FR-005 clarification | Max 3 metric/dimension choices; no facts before choice. |
| FR-006 out-of-scope refusal | Validation against definition/access; mixed requests refused. |
| FR-007 no dashboard mutation | Frontend render-only; e2e URL assertion. |
| FR-008 scope visible | `scope` block + UI chips. |
| FR-009 facts vs interpretation | `method`, `recommendation`, `caveats`; no model prose. |
| FR-010 no invented values | Engine-only facts; no data → caveat/refusal, never synthetic. |
| FR-011 access boundaries | Same `report_context`; no cross-report; direct row caps. |
| FR-012 external minimization | Names-only catalogue; no values/rows/identities/credentials. |
| FR-013 independent controls | Separate settings/grant/self-off/replies. |
| FR-014 limits | 300/100/10-per-5-min/5-concurrent/30 s/1 MiB. |
| FR-015 audit | One attempt + one event per authenticated attempt. |
| FR-016 retention | `store_questions`, 30 days, purge/clear endpoints. |
| FR-017 ES/EN | Server templates and frontend strings. |
| FR-018 preserve 069 | No 069 code/contract edits; regression suite. |
| FR-019 status distinction | Four statuses + localized messages. |
| FR-020 opt-in TTS | Separate `spoken_replies`, structured headline only. |

### Success criteria mapping

- SC-001: 60 ES + 40 EN benchmark, expected query/facts; 95% pass.
- SC-002: refusal/clarification matrix for inaccessible/unavailable/mixed requests; 100%.
- SC-003: frontend/e2e URL unchanged; 100%.
- SC-004: API/audit tests count exactly one row/event; 100%.
- SC-005: captured model/ASR/TTS requests assert no forbidden material; 0 occurrences.
- SC-006: manual scope-comprehension check with readers; ≥ 90% (release validation).
- SC-007: full 069 voice suites unchanged; 100% pass.
- SC-008: deterministic benchmark p95 < 5 s with fake provider; model timeout 5 s.

## Risks and mitigations

| Risk | Mitigation |
|---|---|
| Model misreads the question | Deterministic parser first; closed query; server revalidates metric/dimension/period; clarification instead of guessing. |
| Model prompt injection | No tools; system contract; `extra="forbid"`; treat output as data; reject unknown ids; no model prose. |
| Aggregate data leaks | Names-only prompt; facts never sent to the model; access check before query; no raw rows. |
| Scope drift / follow-up | Current scope only; client returns validated `scope`; server rechecks access and definition. |
| Wrong averages | Explicit method in contract/answer; tests for each method; no row-level SQL. |
| Stale/partial data | `data_version`, `updated_at`, `partial_period` caveat; engine freshness. |
| Direct report row caps | Pass through engine/direct limits; surface `truncated`; never bypass. |
| Latency | Deterministic fast path; 5 s model timeout; UI remains usable; no blocking report render. |
| Cost/abuse | Separate monthly/rate/concurrency caps; usage accounting; no provider call before caps. |
| UI collision with 069 | Header trigger, not another floating button; mobile e2e; 069 mic untouched. |
| Accessibility | Dialog semantics, focus trap, aria-live answer, keyboard choices, reduced motion. |
| Retention/privacy | 30-day default, storage toggle, purge/clear, no transcripts in audit events. |

## Exact files likely to change

**New backend**

- `backend/app/analytics/{__init__,schema,parser,model,catalogue,facts,answer,reply,settings,limits,audit,service}.py`
- `backend/app/api/analytics.py`
- `backend/alembic/versions/0065_analytics_questions.py`
- `backend/tests/test_analytics_{parser,schema,facts,answer,model,limits,api}.py`
- `backend/app/guide/es/preguntas-analiticas.md`, `backend/app/guide/en/preguntas-analiticas.md`

**Edited backend**

- `backend/app/models.py` (new models/columns/audit kinds)
- `backend/app/main.py`
- `backend/app/config.py` only if new `ANALYTICS_*` variables are approved
- `backend/app/i18n/es.py`, `backend/app/i18n/en.py`
- `backend/app/worker.py`, `backend/app/cli.py`
- `backend/app/guide/index.yaml`

**New frontend**

- `frontend/src/api/analytics.ts`
- `frontend/src/analytics/{types,useAsk,scope,summary}.ts`
- `frontend/src/components/analytics/{AskButton,AnswerPanel,ScopeChip,ClarifyChoices}.tsx`
- `frontend/tests/unit/analytics-{panel,scope}.test.tsx`
- `frontend/tests/e2e/analytics.spec.ts`

**Edited frontend**

- `frontend/src/pages/ReportView.tsx`
- `frontend/src/pages/Profile.tsx`
- `frontend/src/pages/admin/AI.tsx`
- `frontend/src/pages/admin/UserDetail.tsx`
- `frontend/src/i18n/es.ts`, `frontend/src/i18n/en.ts`

**Docs/config**

- `docs/INSTALL.md`, `docs/es/INSTALL.md`
- `.env.example` (only approved variables)
- `README.md`, `README.es.md`, `CHANGELOG.md`

**Planning artifacts**

- `specs/076-voice-analytics/research.md`
- `specs/076-voice-analytics/data-model.md`
- `specs/076-voice-analytics/contracts/analytics-api.md`
- `specs/076-voice-analytics/contracts/analytics-query.md`
- `specs/076-voice-analytics/quickstart.md`

## Exact files that must not change

- `backend/app/voice/parser.py`, `schema.py`, `model.py`, `service.py`, `reply.py`, `audio.py`,
  `catalogue.py`, `limits.py`, `settings.py`, `audit.py`, `provider.py`
- `backend/app/api/voice.py`
- `specs/069-voice-commands/contracts/*`, `spec.md`, `plan.md`, `data-model.md`
- `specs/069-voice-commands/run-report.md` (only the existing 069 run report, not 076)
- `specs/075-view-table-donut-error/`
- `frontend/src/voice/*` and `frontend/src/components/voice/*`
- `frontend/src/voice/applyIntent.ts`, `useVoice.ts`, `summary.ts`
- Any unrelated feature spec or untracked 069 prompt/audit files
- `frontend/src/pages/ReportView.tsx` may change only at the analytics mount point; its command
  path and URL behavior must remain byte-for-byte equivalent in tests.
- `backend/app/models.py` may change only to add the 076 models/columns and append audit kinds;
  existing 069 columns, constraints and constants must remain compatible.

The 076 implementation may add new analytics audit kinds to the shared audit vocabulary and a new
migration may extend the audit CHECK; it must not remove or narrow any existing 069 audit kind or
change the 069 tables.

## Verification commands

```bash
cd /home/andres/vsCodeProjects/bizview

# backend pure + API analytics
backend/.venv/bin/python -m pytest backend/tests/test_analytics_*.py -q

# 069 regression and shared models/migrations
backend/.venv/bin/python -m pytest \
  backend/tests/test_voice_parser.py \
  backend/tests/test_voice_broad.py \
  backend/tests/test_voice_schema.py \
  backend/tests/test_voice_model_fallback.py \
  backend/tests/test_voice_limits.py \
  backend/tests/test_voice_reply.py \
  backend/tests/test_voice_api.py -q

backend/.venv/bin/python -m ruff check backend/app/analytics backend/app/api/analytics.py \
  backend/tests/test_analytics_*.py

# frontend
cd frontend
npx vitest run
npm run build
npx playwright test tests/e2e/analytics.spec.ts tests/e2e/voice.spec.ts --project=chromium-393
cd ..

# repository gates
sh scripts/gates/all.sh
python3 scripts/check_docs_parity.py
git diff --check
```

The API and migration suites need the disposable PostgreSQL and the existing private-interface
proxy; Playwright needs the local `uv` shim described in the 069 run report.

## Complexity Tracking

No constitution violations. No entry.

## Owner decisions required before implementation

1. **D1 input mode**: approve voice-only MVP (recommended) or add a typed question box.
2. **D2 scope policy**: approve current dashboard scope only (recommended) or allow question-level
   period/comparison/filter overrides.
3. **D3 capability boundary**: approve deferral of forecasts/causes (recommended) while keeping
   deterministic recommendations.
4. **D5/D6 defaults**: approve ranking 5 (max 10), 300/100 questions per month, 10/5 minutes,
   5 concurrent, 30 s/1 MiB.
5. **D7 model boundary**: approve the model seeing only the question + names catalogue, never
   aggregates; deterministic questions remain available without an AI provider.
6. **D11 identity boundary**: approve returning dimension labels already visible in the report
   (rankings) while excluding user identities and raw rows.
7. **D12 recommendation thresholds**: approve 5% change and 50% concentration rules, or defer
   recommendations to a smaller “observations only” MVP.
8. **D8 storage**: approve 30-day question retention, storage toggle and admin review/purge
   (recommended).
