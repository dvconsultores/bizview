# Feature Specification: Internal OPP Privacy Proxy for AI

**Feature Branch**: `078-opp-private-ai-proxy`

**Created**: 2026-12-09

**Status**: Implemented

**Input**: User description: "Integrate dvconsultores/opp into BizView as an always-on internal
privacy-masking proxy for every AI request, with complete Spec Kit planning and implementation
coverage. Replace the direct provider transport; keep the proxy internal-only; make each project's
privacy skeleton travel with the authoring package."

## User Scenarios & Testing

### User Story 1 - Send Masked AI Requests (Priority: P1)

An authorized BizView operation that uses AI sends its request through the internal privacy proxy.
Sensitive project, package, customer, user, contact, identifier and secret values are replaced
before leaving the private application network and restored only in the response returned to
BizView.

**Why this priority**: Preventing sensitive data from reaching a public AI endpoint is the core
security outcome.

**Independent Test**: Submit a representative analysis, a query-fallback and a structure-generation
request with sensitive values and verify that the captured upstream body contains placeholders
instead of the values, while BizView receives a usable restored response.

**Acceptance Scenarios**:

1. **Given** an AI request contains values covered by a project's mapping skeleton, **When**
   BizView sends the request, **Then** the proxy receives the declared entities and the upstream
   receives no original sensitive value.
2. **Given** the upstream response contains placeholders, **When** the proxy returns the response,
   **Then** BizView receives the corresponding original values restored in the correct fields.
3. **Given** a request contains an unmapped marker or a missing mapping policy, **When** the AI
   operation starts, **Then** BizView refuses the request before contacting any provider.

### User Story 2 - Run the Proxy Internally and Automatically (Priority: P1)

A BizView installation starts the privacy proxy with the rest of the application. The proxy is
reachable by the backend and the worker but is not publicly exposed through the host or the Caddy
edge.

**Why this priority**: The proxy has no authentication of its own, so network isolation is the
security boundary.

**Independent Test**: Start the installation and verify that backend and worker resolve the proxy,
while Caddy and the host cannot.

**Acceptance Scenarios**:

1. **Given** the BizView stack starts, **When** services become ready, **Then** the proxy is
   running automatically and the backend reports its health from `/healthz`.
2. **Given** an external client requests a proxy path through Caddy, **When** the request reaches
   the edge, **Then** the edge answers 404 and does not forward it.
3. **Given** the proxy container restarts, **When** the stack is running, **Then** the restart
   policy brings it back without publishing a host port.

### User Story 3 - Use One Privacy Policy Across AI Surfaces (Priority: P1)

BizView applies the same mapping rules to result analysis, the analytics query fallback, structure
generation and the connection test. Every authoring package carries the project's privacy skeleton,
and every request instantiates it with the values actually present in the payload.

**Why this priority**: A single unprotected AI surface would undermine the privacy guarantee.

**Independent Test**: Exercise every enabled AI surface and verify each declares its values and
sends through the proxy, and that a project file can only relax a slot to `keep`, never turn a
default mask off silently.

**Acceptance Scenarios**:

1. **Given** a project has an applied `privacy/mapping.json`, **When** its report is analyzed,
   **Then** the declared slots decide what is masked and the rest keeps the product defaults.
2. **Given** a project has no mapping file (a version applied before this feature), **When** any
   surface runs, **Then** deterministic defaults apply: no migration and no re-apply are needed.
3. **Given** a mapping file is malformed, **When** the analysis starts, **Then** it is refused
   before the provider call.
4. **Given** an authoring package is rendered, **When** it is downloaded, **Then** it contains
   `privacy/mapping.json` with the project's field-level skeleton and the surface defaults.

### User Story 4 - Preserve Structured and Streaming AI Responses (Priority: P2)

Users receive valid structured analyses and byte-identical streaming responses after masking and
restoration, including JSON evidence and tool-call arguments where supported.

**Why this priority**: Privacy protection must not make existing AI features unusable or corrupt
their output.

**Independent Test**: Send non-streaming structured JSON and streaming responses containing split
placeholders, escaped characters, Unicode and nested data, then verify valid restored output.

**Acceptance Scenarios**:

1. **Given** an analysis response contains restored values inside JSON strings, **When** restoration
   completes, **Then** the response remains valid and the values are the originals.
2. **Given** a streamed placeholder is split across events, **When** the relay forwards it, **Then**
   the bytes arrive once, in order, unmodified (the proxy restores before answering).
3. **Given** the proxy restarts during an active request, **When** restoration state is gone,
   **Then** BizView reports a controlled AI failure and does not retry with unmasked data.

### User Story 5 - Operate Safely When Providers or Proxy Fail (Priority: P2)

BizView gives a clear controlled failure when the privacy proxy or upstream provider is
unavailable. It never falls back to sending the original request directly to a public provider.

**Why this priority**: A privacy feature that fails open is unsafe.

**Independent Test**: Stop the proxy, exercise each surface, and verify that no direct provider
request is made and the existing user-facing error and audit behavior is preserved.

**Acceptance Scenarios**:

1. **Given** the proxy is unavailable, **When** an AI operation is requested, **Then** BizView
   returns the existing controlled unavailable error and keeps its audit record.
2. **Given** the upstream times out or rejects a request, **When** the proxy reports it, **Then**
   BizView does not bypass the proxy or expose credentials.
3. **Given** the installation has no proxy configured, **When** AI is enabled, **Then** every
   surface fails closed with `not_configured`.

### Edge Cases

- The proxy is unavailable during startup or mid-request.
- A project/package has no mapping file.
- A sensitive value is repeated, overlaps another value, differs only by case, or contains Unicode,
  quotes, backslashes or newlines.
- A value looks like a proxy placeholder (`[PERSON_1]`).
- A declared value appears inside a JSON property name of the request (the proxy would refuse it).
- A data block contains fields marked `mask`, `keep` and `drop`.
- A marker appears in a data-block cell (the proxy does not scan cell text).
- A placeholder is split across streaming events or UTF-8 chunks.
- A response exceeds the proxy's request or upstream-response limit.
- The upstream requires authentication and the caller's Authorization is forwarded.
- A caller attempts to override the configured upstream URL.
- Caddy or an external host attempts to reach the proxy path.
- The Anthropic Messages API (not OpenAI-compatible, not proxied).
- Audio transcription: no BizView surface sends audio today.

## Requirements

### Functional Requirements

- **FR-001**: BizView MUST send every enabled outbound AI request through the internal proxy.
- **FR-002**: The client MUST build the exact root-level `x-opp` object: `entities` of
  `{type, value}` and `data` blocks of `fields` (`mask`/`keep`/`drop`) and flat `rows`.
- **FR-003**: BizView MUST declare every sensitive value it can identify before the request, so the
  proxy replaces it before the upstream sees it.
- **FR-004**: BizView MUST validate entities, block fields, actions, markers, size and JSON
  property-name collisions before any network call.
- **FR-005**: BizView MUST keep only explicitly approved fields and values (`keep`) unmasked.
- **FR-006**: BizView MUST refuse an AI request when the mapping is missing, invalid, incomplete or
  carries an unmapped marker.
- **FR-007**: BizView MUST NOT send original sensitive values directly to an upstream provider when
  the proxy is unavailable or rejects a mapping.
- **FR-008**: BizView MUST apply the mapping to result analysis, the analytics query fallback,
  structure generation and the connection test; every other AI surface (there are none today) would
  use the same client.
- **FR-009**: BizView MUST keep the proxy reachable only through a private application network and
  MUST publish no proxy host port.
- **FR-010**: Caddy MUST NOT expose or reverse-proxy the proxy; its paths answer 404 at the edge.
- **FR-011**: The stack MUST start the proxy automatically and restart it according to the
  installation's service policy.
- **FR-012**: The backend MUST use the proxy's chat endpoint (`POST /v1/chat/completions`) and
  preserve existing request/response semantics (`model`, `messages`, `max_tokens`, usage, finish
  reason).
- **FR-013**: The integration MUST preserve valid structured JSON after masking and restoration.
- **FR-014**: The integration MUST relay streaming responses verbatim (the proxy restores before
  answering), including placeholders split across events and UTF-8 chunks.
- **FR-015**: BizView MUST return a controlled error when restoration state is lost, without
  retrying through an unprotected path.
- **FR-016**: BizView MUST preserve existing entitlement, rate-limit, quota, audit, retention and
  user-facing provider-error policies.
- **FR-017**: The integration MUST NOT log original sensitive values, mappings, full prompts, full
  responses, provider keys or Authorization headers.
- **FR-018**: The upstream destination MUST be installation-controlled (proxy environment) and MUST
  NOT be overrideable by a user request.
- **FR-019**: The integration MUST validate the request ceiling before sending (default 1 MiB).
- **FR-020**: Voice/transcription data MUST use the proxy's transcription contract or stay
  disabled; BizView has no audio surface since 076, so it stays disabled and MUST NOT bypass.
- **FR-021**: The integration MUST preserve existing dashboard behavior, report fetching, filters,
  layouts and non-AI project behavior.
- **FR-022**: The integration MUST NOT add a database migration or persistent proxy state; the
  privacy skeleton is project data that travels with the applied workspace version.
- **FR-023**: AI remains optional and the product MUST continue to work when AI or the proxy is
  disabled.
- **FR-024**: Every authoring package MUST carry `privacy/mapping.json` describing the project's
  fields and the surface slots; a project imported without it keeps the deterministic defaults.

### Key Entities

- **AI Surface**: result analysis (077), analytics query fallback (076), structure generation
  (052/071), connection test (035).
- **Privacy Skeleton**: `privacy/mapping.json`, a project file with `version`, `surfaces.slots`
  and `fields[]` (table, field, action, optional type).
- **Mapping Plan**: one request's declaration: surface, scope (project/source id), typed entities
  and optional data blocks.
- **Sensitive Entity**: `{type, value}` with OPP's type grammar.
- **Data Block**: a named flat table with per-field `mask`/`keep`/`drop` and scalar rows.
- **Privacy Proxy**: the OPP container on `ai_private`, no host port, no key, no state.

## Success Criteria

### Measurable Outcomes

- **SC-001**: 100% of enabled BizView AI surfaces route through the proxy in automated tests.
- **SC-002**: 100% of tested sensitive values declared by the plan are absent from the captured
  request after the masking simulation.
- **SC-003**: 100% of tested missing/invalid mappings are rejected before any provider request.
- **SC-004**: 100% of tested external requests to proxy paths are answered by the edge without
  reaching the proxy.
- **SC-005**: 100% of valid structured analyses parse after restoration (077 tests unchanged).
- **SC-006**: 100% of tested streams relay byte-for-byte, including split placeholders and UTF-8.
- **SC-007**: 100% of proxy outages produce a controlled error and zero direct-provider requests.
- **SC-008**: No tested log line contains a sensitive value, mapping value, key or Authorization.
- **SC-009**: The proxy starts with the stack and the backend resolves it on the private network.
- **SC-010**: An AI-disabled installation starts and operates without the proxy upstream.

## Assumptions

- OPP's published contract on branch `main` is authoritative. Its health endpoint is `/healthz`
  (the earlier draft said `/health`; corrected here and in the contracts).
- The chat upstream is OpenAI-compatible. The Anthropic Messages API is not proxied and is refused.
- BizView keeps its own provider key and forwards it as `Authorization`; OPP holds no key.
- The proxy has no persistent state; an interrupted request may fail and is never retried unmasked.
- Result analysis context (077) is already bounded and privacy-filtered; this feature adds the
  masking of the values it still carries.
- Free text typed by a reader (`question`) or produced by an earlier answer
  (`previous_analysis`) can contain values nobody declared; OPP cannot detect them. Both slots are
  `keep` by default and can be masked per project; this is a documented residual risk.
- The transcription relay exists in OPP and is documented for completeness, but no BizView surface
  sends audio since 076; it stays disabled.
- OPP masks a declared value everywhere in the request, including the static policy text of the
  prompt when the same word occurs there. BizView refuses a value that collides with a JSON property
  name of the payload (it would corrupt the JSON the model reads), but a declared value that merely
  appears in the prose of the policy is replaced there too; the model still sees a consistent
  placeholder and the answer is restored. This is a quality edge, not a leak.

## Amendment 2026-12-11 — project-scoped analytical questions

The report page (`/r/<report>`, `frontend/src/App.tsx:92`) must show a usable question form under
"Análisis del resultado". The original panel hid itself behind `analytics_status.enabled`, which is
the feature-076 switch and grant (both default `false` in
`backend/alembic/versions/0065_analytics_questions.py:36`/`:106`). The analysis surface now has its
own availability (`settings.analysis_reason` / `analysis_status`): user active, monthly caps, rate
limit, AI enabled and an internal proxy address. The 076 surface keeps its own switch.

- **Question flow**: report result → bounded context (`result_context.build_context`) → project
  policy (`projects/<slug>/privacy/mapping.json`, then the applied version tree, then a legacy
  workspace root) → `analysis_plan` → OPP → provider → restored answer.
- **Policy shapes**: the product skeleton (`surfaces.<surface>.slots`) and the generated mapping
  (`analysis`/`structure`/`fields`/`dimensions`/`metrics`, as in the R2BOX file). Missing,
  unreadable or incomplete policy fails closed (`mapping_missing` / `mapping_invalid`); `drop`
  columns are removed before the prompt.
- **Scope guard**: SQL, credentials, other-project, hidden-data, provider and bulk-export questions
  are refused with `question_out_of_scope` before any provider call.
- **Safe metadata**: the audit stores the question (when enabled), the selection and shape counts;
  it never stores the restored answer, its summary or filter values.
- **Saved/recent**: `POST /api/analytics/questions` and `GET /api/analytics/recent`; both obey
  `store_questions` and the existing retention purge.
- **Proxy address**: `AI_BASE_URL` doubles as the proxy address only when its host is loopback,
  private, or a single-label service name (`opp`); a public base fails closed. The client posts
  `/chat/completions` on a base ending in `/v1` (never `/v1/v1`), and the health probe tries
  `/health` then `/healthz` at the proxy origin.

- **Package rule**: FR-024 stands for every newly rendered package, which carries a parseable
  `privacy/mapping.json`. A project imported before this feature (no policy) is refused for result
  analysis with `mapping_missing`; the deterministic defaults remain only for the surfaces whose
  plan does not require the project file.
- **Question retention**: the typed question is not persisted by analyzing it. It is stored only
  when the reader explicitly saves it ("Guardar pregunta"), and the audit trail stores the report,
  dates and filter dimensions — never filter values, answer text or the restored figures.
