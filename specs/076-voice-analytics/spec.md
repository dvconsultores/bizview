# Feature Specification: Voice analytics questions

**Feature Branch**: `076-voice-analytics`

**Created**: 2026-12-05

**Status**: Text analytics implemented; voice/audio surface removed 2026-12-06

**Input**: Product decision following Feature 069: create a separate, bounded voice analytics
surface for dashboard readers who want answers to questions such as totals, averages, rankings,
growth, trends, forecasts, summaries, causes and recommendations. Feature 069 remains command-only;
this feature must not broaden its command parser or silently turn commands into an analytics agent.

**Builds on**: 069 (voice capture, permissions, audit and privacy boundary), existing dashboard
filters and periods, and the report data already visible to the requesting reader.

## User Scenarios & Testing *(mandatory)*

### User Story 1 — Ask a permitted dashboard question (Priority: P1)

A permitted reader asks a natural-language question about the currently visible dashboard, such as
"¿Cuál fue el total de ventas este mes?" or "What was the average by brand?" The reader receives a
concise answer grounded only in the selected report, period, comparison and accessible data.

**Why this priority**: Answering a useful, bounded question is the core value of the feature.

**Independent Test**: Use a deterministic report fixture with known totals and averages; submit
Spanish and English questions and verify the answer matches the fixture for the active dashboard
state.

**Acceptance Scenarios**:

1. **Given** a permitted reader viewing a report and period, **When** they ask for a supported
   measure, **Then** the answer reflects only that report and period.
2. **Given** the same question in Spanish or English, **When** it is submitted, **Then** the answer
   uses the same data and is expressed in the selected interface language.
3. **Given** a question asking for a ranking or comparison, **When** the requested dimensions and
   measures are available, **Then** the answer identifies the requested result and states its scope.

---

### User Story 2 — Understand scope, evidence and uncertainty (Priority: P1)

A reader receives an answer that clearly states the report, period, filters and measure used. When a
question is ambiguous, unsupported, or cannot be answered from the selected report, the reader is
asked to clarify or receives a bounded refusal instead of an invented result.

**Why this priority**: Trust and interpretability are essential for business decisions.

**Independent Test**: Submit ambiguous, unsupported and out-of-scope questions against fixtures with
known available fields and verify no answer is produced until the ambiguity is resolved.

**Acceptance Scenarios**:

1. **Given** a question with multiple possible measures or dimensions, **When** it is submitted,
   **Then** the system asks a clarification question and applies nothing to the dashboard state.
2. **Given** a question requiring data not available in the selected report, **When** it is submitted,
   **Then** the system explains that the answer is unavailable from this report.
3. **Given** a request for an unrelated action such as sending email, downloading, changing settings,
   or authoring, **When** it is submitted, **Then** the request is refused and no action occurs.
4. **Given** a failed or incomplete data request, **When** the answer is returned, **Then** it does
   not contain fabricated values, unsupported certainty, or uncited conclusions.

---

### User Story 3 — Keep analytics private, bounded and auditable (Priority: P1)

A permitted reader can use analytics without exposing credentials, identities, raw warehouse values,
or data outside their report access. Administrators can see usage and refusals, while readers retain
control over whether voice audio and spoken answers are enabled.

**Why this priority**: Analytics questions can expose more information than a simple dashboard
command, so access and privacy boundaries must be explicit before release.

**Independent Test**: Exercise permitted, denied, over-limit and provider-error cases with captured
requests and audit records; verify only approved context leaves the installation and no result is
shown outside access scope.

**Acceptance Scenarios**:

1. **Given** a reader without access to a report or field, **When** they ask about it, **Then** no
   value, row or identity from that scope is disclosed.
2. **Given** a question submitted to an external reasoning or speech provider, **When** the request
   is sent, **Then** it contains only the minimum approved catalogue and aggregate context required
   for the answer, never credentials or raw unapproved records.
3. **Given** a usage cap, disabled installation, disabled user setting, or provider failure, **When**
   the reader submits a question, **Then** no answer is applied or spoken and the refusal/error is
   recorded.
4. **Given** any analytics attempt, **When** it completes, **Then** exactly one `analytics_attempt`
   row and one `analytics_question` audit event records actor, report, duration, processing path,
   outcome and the bounded request/result metadata.

---

### User Story 4 — Review the answer without changing dashboard state (Priority: P2)

A reader can inspect an analytics answer alongside the current dashboard, copy or replay it, and
optionally ask a follow-up question. Analytics answers do not silently change filters, periods,
comparisons, tables, maximized cards or the URL.

**Why this priority**: Separating answers from commands prevents accidental state changes and keeps
Feature 069's command contract stable.

**Independent Test**: Ask analytics questions before and after changing the dashboard manually;
verify the answer uses the selected state at submission time and that the URL and dashboard controls
remain unchanged.

**Acceptance Scenarios**:

1. **Given** an active dashboard state, **When** an analytics question is answered, **Then** the URL
   and dashboard selections remain unchanged.
2. **Given** a previous analytics answer, **When** the reader asks a follow-up referencing its scope,
   **Then** the follow-up preserves that scope unless the reader explicitly changes it.
3. **Given** a refusal or clarification, **When** the reader submits a new valid question, **Then**
   the new request is evaluated independently.

### Edge Cases

- The report has no rows or no non-null values for the requested measure.
- A requested dimension has fewer values than the requested ranking size.
- Filters eliminate all matching data.
- A question mixes analytics with a Feature 069 command or an unrelated action; the request is not
  partially executed.
- A question contains an ambiguous metric, dimension, period, comparison or language.
- The reader asks for an exact row, personal identity, credential, secret, or inaccessible data.
- A forecast or causal explanation lacks sufficient historical data or evidence.
- The report changes or access is revoked while a question is being processed.
- The external provider times out, returns malformed output, exceeds context limits, or refuses the
  selected language.
- Repeated questions would exceed installation, user, time or concurrency limits.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The system MUST expose analytics as a separate interaction from Feature 069 dashboard
  commands.
- **FR-002**: The system MUST support, at minimum, totals, averages, rankings, period comparisons,
  growth or trend descriptions, summaries and bounded recommendations when the required data and
  evidence are available.
- **FR-003**: The system MUST ground every answer in the report, period, comparison, filters and
  accessible dimensions selected at submission time.
- **FR-004**: The system MUST distinguish supported analytics questions, clarification requests,
  unsupported questions and unrelated actions before producing an answer.
- **FR-005**: The system MUST ask for clarification when more than one valid interpretation remains
  for a requested measure, dimension, period, comparison or ranking scope.
- **FR-006**: The system MUST refuse requests that require data, actions or permissions outside the
  selected report and the reader's access.
- **FR-007**: The system MUST NOT change the dashboard URL, filters, periods, comparisons, table,
  maximized card or open dashboard as a side effect of answering an analytics question.
- **FR-008**: The system MUST provide the answer scope, including the report and time context, in a
  reader-visible form.
- **FR-009**: The system MUST distinguish calculated facts from interpretation, forecast or
  recommendation, and MUST identify when evidence is insufficient for the latter.
- **FR-010**: The system MUST never invent values, rows, identities, causes, forecasts or
  recommendations when the underlying data or evidence is unavailable.
- **FR-011**: The system MUST enforce the same report and row/field access boundaries for analytics
  as for ordinary dashboard reading.
- **FR-012**: The system MUST keep credentials, provider keys, raw unauthorized values, raw rows and
  unrelated user identities out of any external request.
- **FR-013**: The system MUST allow installation and per-user controls to disable analytics and
  spoken replies independently.
- **FR-014**: The system MUST enforce installation, per-user, time, concurrency and request limits,
  with no answer or side effect after a limit is reached.
- **FR-015**: The system MUST record exactly one audit event per analytics attempt, i.e. one
  `analytics_attempt` row and one `analytics_question` audit event, including actor, report,
  duration, processing path, outcome, scope and refusal or error reason when applicable.
- **FR-016**: The system MUST retain or delete analytics transcripts and answer metadata according to
  the installation's configured privacy and retention settings.
- **FR-017**: The system MUST support Spanish and English reader interactions and return a bounded
  response in the selected language when supported.
- **FR-018**: The system MUST preserve all Feature 069 command behavior, including refusal of mixed
  analytics-plus-command requests within the command surface.
- **FR-019**: The system MUST provide a clear user-visible distinction between an analytics answer,
  a clarification, a refusal and a provider/system error.
- **FR-020**: The system MUST make spoken analytics replies opt-in and generate them only from the
  same validated answer shown to the reader.

### Removal 2026-12-06 — audio surface

The product owner removed the audio/voice surface after live testing: the map, backend voice
package, `/api/voice` routes, recording UI, voice grants/settings and spoken replies are no longer
part of the product. Text analytics questions and the names-only dashboard map remain. Existing
voice tables and history are kept (no destructive migration).

The amendment below describes the voice bridge as it existed before this removal and is retained
for history.

### Amendment 2026-12-06 — Dashboard capability map and voice bridge

The product owner asked that the voice control answer questions about **whatever the dashboard on
screen offers**, with the same data an authorized reader can see, instead of refusing with
"analytics are disabled". This amendment supersedes the separation assumptions of FR-001, FR-007
and FR-018 for the voice surface only.

**Decisions**

- **A map per dashboard, at command time.** Every report produces a names-only capability map from
  its real definition: metrics (with format, unit and everyday aliases), dimensions (with
  `filterable`, `groupable` and aliases), allowed periods and comparisons, default period and
  comparison, capabilities and currency. It is built in
  `backend/app/analytics/catalogue.py` and attached to the voice model catalogue in
  `backend/app/voice/catalogue.py` for the report currently on screen.
- **The map travels with the voice command.** `voice.command` builds the map from
  `reports_api.report_context(...)` for the active report and includes it in the model prompt, so
  each generated dashboard is interpreted with its own vocabulary, not a global list.
- **Values remain server-side.** The map never contains dimension values or figures. When a
  question names a person, brand, customer, product or seller, the resolver reads the allowed
  values through `engine.filter_options(...)`, matching accents and partial names locally.
- **Voice authorization.** A voice question is authorized by the voice grant that the microphone
  already passed. The separate text-analytics installation switch and per-user grant remain in
  force for the text panel, not for speech.
- **A voice answer may apply its scope.** Unlike the text panel, a spoken entity/period is applied
  to the dashboard so the reader sees the same data the answer used; a scope already on screen is
  not re-applied.
- **Natural wording.** The deterministic parser accepts totals, units, amounts, rankings, `por/by`
  dimensions, years and months, and common aliases (`monto`, `amount`, `units`, `customer`,
  `seller`, `brand`, `product`) before any model call.
- **Model classification is closed.** The voice model may return only `dashboard_command`,
  `analytics_question` or `unsupported`. `analytics_question` is answered by the report engine and
  never enters the dashboard intent schema.

**Added requirements**

- **FR-021**: The system MUST build a names-only capability map from the actual report definition
  for every dashboard, at the time the voice command is processed.
- **FR-022**: The map MUST include metrics with format/unit/aliases, dimensions with
  filterable/groupable/aliases, allowed periods and comparisons, defaults, capabilities and
  currency.
- **FR-023**: The map MUST NOT contain dimension values, figures, rows, identities or credentials.
- **FR-024**: Dimension values used to resolve a spoken entity MUST be read server-side through the
  access-checked engine; the resolver MUST support accent-insensitive and partial matches.
- **FR-025**: The voice surface MUST answer an analytics question when the voice grant is valid,
  independently of the text-analytics installation switch and per-user grant.
- **FR-026**: The voice model prompt MUST include the current dashboard's capability map; the model
  may return `analytics_question` only as a routing signal.
- **FR-027**: A voice analytics answer MAY apply the resolved period and filters to the dashboard;
  an already matching scope MUST NOT be re-applied.
- **FR-028**: The system MUST support, without a model call, `total`, `units`, `amount`, `ranking`,
  `por/by <dimension>`, explicit years/months and common Spanish/English aliases for the report's
  actual metric and dimension names.
- **FR-029**: The map MUST carry `map_version`, the active workspace version checksum, so an
  operator can compare what two API servers are using.
- **FR-030**: With a shared product database and shared `PROJECTS_DIR`, applying a project on one
  server MUST make the new map available on the other server without a restart or manual cache
  purge; in-memory report contexts are keyed by version id + checksum.

**Acceptance evidence**

- `backend/tests/test_voice_unit.py` covers map contents, metric/dimension aliases, metric-total
  routing, period-shaped questions, history value union, partial names, the voice grant and the
  full `voice.command` analytics branch.
- `backend/tests/test_analytics_model.py` continues to prove the prompt carries names but no
  figures.

### MVP recommendation rule

Recommendations are deterministic and never model-generated. The MVP applies two rules in order:
an adverse change of at least **5%** in the metric's declared `better` direction produces
`review_decline`; otherwise, when the question names a dimension, a leading group whose aggregate
share is at least **50%** produces `review_concentration`; otherwise the answer carries
`no_action`. Without a comparison or sufficient evidence the rule returns `no_action`; it never
invents a cause or forecast.

### Key Entities

- **Analytics Question**: A reader-submitted natural-language request with language, report scope,
  selected dashboard state and processing outcome.
- **Analytics Answer**: A bounded response containing facts or explicitly qualified interpretation,
  the scope used, confidence/evidence notes and optional spoken-reply content.
- **Analytics Scope**: The report, period, comparison, filters, dimensions and access constraints
  used to answer a question.
- **Analytics Attempt**: The auditable lifecycle of one submitted question, including refusal,
  clarification, success, error, duration and usage accounting.
- **Evidence Set**: The approved aggregate facts and metadata from which an answer may be produced.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: At least 95% of benchmark questions with an unambiguous supported answer return the
  correct result and scope in the selected language.
- **SC-002**: 100% of benchmark questions requiring inaccessible, unrelated or unavailable data are
  refused or clarified without exposing the requested data.
- **SC-003**: 100% of analytics benchmark questions leave the dashboard URL and selected controls
  unchanged.
- **SC-004**: 100% of analytics attempts produce exactly one audit record with a terminal outcome.
- **SC-005**: 0 captured external requests contain credentials, provider keys, raw unauthorized rows,
  or unrelated user identities.
- **SC-006**: At least 90% of test readers correctly identify the report and period used by an answer.
- **SC-007**: At least 95% of valid Feature 069 command regression tests continue to pass after the
  analytics surface is introduced.
- **SC-008**: For supported questions under normal service conditions, 95% of readers receive an
  answer or a clear clarification within 5 seconds of submission.

### Validation notes

- SC-001, SC-002, SC-003 and SC-004 are covered by the parser benchmark, refusal/scope tests and
  API audit tests in `backend/tests/`.
- SC-005 is covered by the captured-model-request test in `backend/tests/test_analytics_model.py`.
- SC-006 is pending and has no automated reader-comprehension study. Release validation must record,
  in `run-report.md`, at least five representative readers, the question and rendered scope shown,
  and the number who correctly identified the report and period (target ≥ 90%). The automated
  evidence covers that the scope is always present.
- SC-008 is pending and has no real-provider latency measurement. Release validation must record, in
  `run-report.md`, the configured provider, sample size and the 95th-percentile (or better)
  end-to-end latency; the target is an answer or clarification within 5 seconds for 95% of supported
  questions. The deterministic parser path and the fake provider are covered by tests; the 5-second
  target remains a release check under the configured provider, not a claim made by this report.

## Assumptions

- Analytics is a separate product surface and is not added to the closed Feature 069 command schema.
- Version one answers only questions that can be computed or justified from the currently selected
  report and accessible data; cross-report questions are out of scope.
- Exact row retrieval, credential discovery, personal profiling, arbitrary SQL, authoring and actions
  such as download, email or settings changes are out of scope.
- Deterministic recommendations are supported in the MVP under the fixed 5%/50% rules. Forecasts and
  causal explanations are deferred in the MVP and return a bounded refusal.
- Existing authentication, report access rules, privacy controls, usage accounting and audit policy
  remain the governing controls.
- The default privacy posture is no external request for analytics unless the installation has
  explicitly enabled the required provider and the user has permission.
- The initial release supports Spanish and English only, with a bounded refusal for other languages.
- Ranking sizes, trend minimum history and the quantitative limit defaults are fixed in plan.md
  decisions D4–D6 and the recommendation thresholds in D12.
