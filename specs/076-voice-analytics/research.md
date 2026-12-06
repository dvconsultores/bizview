# Research — 076 voice analytics

**Date**: 2026-12-05 · **Spec**: [spec.md](./spec.md) · **Plan**: [plan.md](./plan.md)

This phase resolves the open technical choices without adding a new provider or a new data path.
The provider facts (DeepSeek ASR/TTS, timeout, 50-concurrent cap, Spanish support) are the ones
verified for Feature 069 in [069 research](../069-voice-commands/research.md); 076 reuses that
provider layer rather than re-verifying it.

## R1 — Reuse the audio path, never the command parser

**Decision**: 076 reuses `app.voice.audio` (size/duration/magic-byte checks) and the ASR side of
`app.voice.provider`. It does not import `app.voice.parser`, `app.voice.schema`, `app.voice.model`,
`app.voice.service` or `app.voice.reply` for interpreting questions.

**Rationale**: 069's parser and schema are deliberately closed around the ten dashboard actions.
An analytics question must never become a command, and a command must never become an analytics
answer. The routing boundary is the UI trigger, not a classifier that guesses.

**Alternatives rejected**:

- Extending 069's intent schema with `analytics` actions. It would widen the command surface and
  make the model fallback ambiguously responsible for two products.
- Sending audio to a second provider adapter. No new provider is needed; the ASR contract is
  identical.

## R2 — Model only structures the question

**Decision**: a deterministic analytics parser runs first. If it cannot identify a supported
question, a new `analytics/model.py` asks the existing `app.ai` completion layer for a closed
`AnalyticsQuery` document. The model receives the question text and a **names-only catalogue**
(report title; metric/dimension ids and labels; allowed period/comparison names; current scope
labels; today/timezone/locale). It never receives figures, rows, dimension values, users or
credentials. The model never writes the answer.

**Rationale**: the broad natural-language surface needs help with paraphrase, but arithmetic and
wording must remain product-controlled. A closed query is testable and cannot invent a metric.
This follows Feature 069's least-trust principle and constitution VIII.

**Alternatives rejected**:

- Model-generated answer prose: violates the “validated answer” requirement and makes numbers
  unverifiable.
- Sending aggregate facts to the model so it can interpret them: unnecessary for the MVP and a
  larger privacy surface.
- Model-first for every question: adds latency and an avoidable failure point to totals and
  rankings.

## R3 — One access door and one selection door

**Decision**: `app.api.reports.report_context(db, user, report_id)` is the only access check, and
`app.engine.report.selection(ctx, pairs, today)` is the only selection parser. The analytics
service also revalidates metric/dimension ids against `ctx.definition`, and repeats the access check
before returning an answer.

**Rationale**: a second access path is how a report leaks. The engine already handles direct
reports, row caps, BI-ready scope, periods, comparisons and filters. 076 adds no SQL text and no
new origin call.

**Alternatives rejected**:

- A separate analytics query language against the origin. Violates constitution II/III and
  duplicates the validator.
- Trusting the browser's selection without engine parsing. Would allow unknown dimensions,
  disallowed periods and forged dates.

## R4 — Explicit calculation semantics

**Decision**:

| Question kind | Calculation |
|---|---|
| total | aggregate of the declared metric over `sel.current` |
| comparison | total/current aggregate + `sel.previous` aggregate + `periods.change` |
| ranking | grouped aggregate by declared dimension, ordered by metric, limit 5, share over the grand total |
| average, dimension named | mean of the per-dimension aggregate values; `method=mean_by_dimension` |
| average, no dimension | mean of the per-bucket aggregate values at the selection grain; `method=mean_by_bucket` |
| trend | bucket aggregates at `sel.grain`; at least 2 buckets; first/last/min/max |
| summary | up to 3 metrics: current, previous, change |
| recommendation | deterministic rule over the computed change or ranking concentration |

Every response carries `method` and `caveats`. A null aggregate is not rendered as zero.

**Rationale**: the declarative engine exposes aggregate metric expressions, not raw rows. Defining
the average explicitly avoids pretending a mean-of-groups is a row-level average.

**Alternatives rejected**:

- Generating SQL `avg(...)` over raw rows. Bypasses the declarative contract and direct-read caps.
- Hiding the method. Makes an “average” unexplainable and untestable.

## R5 — Current dashboard scope only (MVP)

**Decision**: a question uses the report, period, comparison and filters currently selected in the
dashboard. A question that explicitly requests another period/filter gets a clarification/refusal
asking the reader to select it first. The answer echoes the effective scope.

**Rationale**: FR-003 says the answer is grounded in the scope selected at submission. Allowing
hidden overrides would make the answer disagree with the screen and complicate follow-ups.

**Alternatives rejected**:

- Silently override the selection for the answer. The reader could not tell what was measured.
- Mutate the dashboard from a question. Violates FR-007 and the command/analytics separation.

## R6 — Scope and follow-ups without a conversation table

**Decision**: the response includes a bounded `scope` object. A follow-up may send it back; the
server revalidates the report access, definition and selection before using it. There is no
server-side conversation history in the MVP.

**Rationale**: preserves “same scope” without storing another transcript or creating cross-user
conversation state. A forged scope cannot widen access because every field is rechecked.

**Alternatives rejected**:

- A conversation table with message history: extra retention/privacy surface and no MVP need.
- Trusting the client's report id or dates: an access bypass.

## R7 — Separate settings and limits

**Decision**: separate `analytics_settings` (enabled, spoken replies, monthly questions, storage,
retention) and per-user `analytics_enabled` / `analytics_self_disabled` /
`analytics_questions_limit`; separate `analytics_usage` and `analytics_attempt`. 069's voice
settings, grants, usage and command tables are untouched.

**Rationale**: FR-013 requires independent controls. Reusing 069's grant would make “voice commands”
and “analytics questions” inseparable.

**Defaults**: 300 installation questions/month, 100/user/month, 10 questions/5 minutes, 2-minute
cool-down, 5 concurrent, 30 s/1 MiB audio, 30-day question retention, storage on.

## R8 — Retention and audit

**Decision**: every authenticated attempt writes one `analytics_attempt` row and one
`analytics_question` audit event. The audit event carries actor, report, duration, engine, outcome
and bounded scope metadata — never the question, answer facts or raw data. The attempt row stores
the question only when `store_questions` is on. The worker/CLI purges attempts older than the
retention window; the admin can purge now.

**Rationale**: matches 069's operational/audit split and FR-015/FR-016. The audit trail remains
readable after the question text is gone.

## R9 — UI entry point and mobile fit

**Decision**: the analytics trigger is a **report-header** action (“Preguntar”), not another
floating button. It opens a bottom-sheet panel at phone widths. The 069 floating mic remains
unchanged and keeps its 56 px geometry.

**Rationale**: two floating controls would compete for the bottom bar and break the 068 overlap
guarantee. The header is reachable and does not alter the command surface.

**Alternatives rejected**:

- A second floating mic: geometry risk and user confusion about which mic does what.
- A long-press on the 069 mic: poor discoverability and conflates two products.

## R10 — Verification approach

**Decision**:

- pure tests for parser/schema/facts/answer/limits;
- a 60 ES + 40 EN benchmark with expected query and facts;
- API tests with fake ASR/model providers and the existing disposable PostgreSQL;
- a captured-model-request test asserting no figures, rows, identities or credentials;
- frontend unit tests proving the panel never calls the report URL writer;
- Playwright analytics + 069 voice regression at 360/393 px;
- docs parity and repository gates.

**Rationale**: the feature's main risks are wrong scope, invented numbers and a privacy leak; each
gets a direct test rather than only an end-to-end happy path.
