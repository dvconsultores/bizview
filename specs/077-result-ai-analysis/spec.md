# Feature Specification: Result-Based AI Analysis

**Feature Branch**: `077-result-ai-analysis`
**Created**: 2026-12-06
**Status**: Draft
**Input**: User description: "Generate a new spec for AI ideas that analyze results already fetched from the dashboard, and provide a prompt for DeepSeek to execute."

## User Scenarios & Testing

### User Story 1 - Analyze the Current Dashboard Result (Priority: P1)

A dashboard user can request an AI analysis of the report currently visible, without asking the system to fetch data again. The analysis explains the most important results, changes, and visible patterns in plain language.

**Why this priority**: It delivers immediate value from data already loaded and avoids introducing another data-querying workflow.

**Independent Test**: Open a dashboard with a populated result, choose “Analyze this dashboard,” and verify that the response is grounded in the displayed result and provides a concise summary.

**Acceptance Scenarios**:

1. **Given** a user can view a populated dashboard result, **When** they request an analysis, **Then** the system returns a plain-language summary of the visible KPIs, charts, comparisons, filters, and period.
2. **Given** the result contains multiple views, **When** analysis is requested, **Then** the response identifies the most relevant findings rather than repeating every value indiscriminately.
3. **Given** the result is filtered, **When** analysis is requested, **Then** the response explicitly reflects the active period and filters.

---

### User Story 2 - Explain Changes and Drivers (Priority: P1)

A user can understand why the current result changed by receiving observations about increases, decreases, trends, concentration, and the largest visible contributors.

**Why this priority**: Explanation and driver identification turn raw dashboard values into actionable understanding.

**Independent Test**: Provide a result with comparison data and ranked dimensions, request analysis, and verify that the response references the direction and magnitude of visible changes and identifies supported contributors.

**Acceptance Scenarios**:

1. **Given** a result includes a previous-period comparison, **When** analysis is requested, **Then** the response describes the largest material increases and decreases.
2. **Given** a result includes ranked products, customers, sellers, or brands, **When** analysis is requested, **Then** the response identifies leading contributors only when the result supports that conclusion.
3. **Given** a result has no comparison or ranking data, **When** analysis is requested, **Then** the response states that the unavailable analysis cannot be determined rather than inventing an explanation.

---

### User Story 3 - Identify Risks, Opportunities, and Recommendations (Priority: P2)

A user can receive evidence-based opportunities, risks, and suggested follow-up actions based only on the current result.

**Why this priority**: Recommendations are useful after the system establishes what happened and why, while remaining bounded by visible evidence.

**Independent Test**: Analyze results containing declining and growing segments, then verify that each recommendation cites supporting evidence and is clearly distinguished from factual observations.

**Acceptance Scenarios**:

1. **Given** a visible segment has a meaningful decline, **When** analysis is requested, **Then** the response may identify it as a risk and cite the relevant visible change.
2. **Given** a visible segment has meaningful growth, **When** analysis is requested, **Then** the response may identify it as an opportunity and cite the relevant visible change.
3. **Given** no actionable pattern is supported, **When** analysis is requested, **Then** the response says that no clear recommendation can be supported by the available result.

---

### User Story 4 - Ask Follow-Up Questions About the Same Result (Priority: P2)

A user can ask follow-up questions about an analysis while preserving the original dashboard scope and result context.

**Why this priority**: Follow-up questions make the feature conversational without allowing the AI to silently change the data scope.

**Independent Test**: Request an analysis, ask “why did it fall?” or “which customer contributed most?”, and verify that the response uses the same result context unless the user explicitly changes the dashboard.

**Acceptance Scenarios**:

1. **Given** an analysis has been generated, **When** the user asks a follow-up question, **Then** the response answers using the same fetched result and active scope.
2. **Given** a follow-up asks for data not present in the result, **When** it is submitted, **Then** the system explains that the requested evidence is unavailable and does not fetch hidden data implicitly.

---

### User Story 5 - Share or Reuse an Executive Summary (Priority: P3)

A user can copy or reuse the generated summary and findings in a meeting, email, or report.

**Why this priority**: Reusable output extends the value of the analysis beyond the dashboard session.

**Independent Test**: Generate an analysis and verify that the user can copy a readable summary containing the scope and evidence-backed findings.

**Acceptance Scenarios**:

1. **Given** an analysis exists, **When** the user chooses copy or export, **Then** the output includes the summary, active scope, observations, and recommendations in a readable format.
2. **Given** the result contains no data, **When** the user requests an analysis, **Then** the output clearly says that there is insufficient visible data to analyze.

### Edge Cases

- The fetched result has no rows, empty charts, null KPI values, or only error views.
- The result contains only one KPI and no comparison, ranking, or time series.
- A comparison exists but the previous value is zero or unavailable, making percentage change undefined.
- The result is truncated or marked as partial, and the analysis must disclose that limitation.
- The result contains conflicting view states or mixed currencies; the analysis must preserve each view’s labels and currency context.
- The result is too large for analysis; the system must produce a bounded, prioritized context rather than silently exceeding limits.
- The AI provider is unavailable, times out, or returns malformed output.
- The user asks for a conclusion requiring rows, hidden filters, credentials, or data not included in the fetched result.
- The dashboard changes while an analysis is in progress; the response must be associated with the result version it analyzed.

### Defined edge-case behavior

- **Units**: a metric's unit is its declared display `format` (`currency`, `integer`, `number`, `percent`, `text`) plus the report `currency`; there is no separate unit field. A value with no declared format is a plain number, and no unit is invented. An unsupported or unknown unit stays plain and, when it is needed to interpret a value, the analysis discloses the limitation. Values are shown as written and never converted.
- **Mixed currencies**: each view keeps the currency it declares; values are never converted, summed, compared or ranked across currencies. When a conclusion would require combining them, the analysis states that it cannot be determined instead of normalising the amounts.
- **Zero or unavailable previous value**: the current and previous values stay visible; when the previous value is zero, null or unavailable, the analysis does not invent a percentage change and says the change cannot be determined, in the active language.
- **Provider timeout**: one provider call bounded by the installation's AI timeout (default 30 seconds), with no automatic retry. A timeout is reported as the analysis being unavailable through the same error the rest of the analytics surface uses, the attempt is audited once, and the user can retry manually.

## Requirements

### Functional Requirements

- **FR-001**: The system MUST allow an authorized dashboard viewer to request an AI analysis of the currently fetched dashboard result.
- **FR-002**: The analysis request MUST use the already fetched result and its declared scope as the source context; it MUST NOT trigger a new dashboard data query implicitly.
- **FR-003**: The context provided for analysis MUST include the active report identity, period, comparison, filters, visible KPI values, visible chart/table values, labels, units (as defined below), currencies, caveats, and errors needed to interpret the result.
- **FR-004**: The system MUST exclude credentials, hidden rows, non-visible values, unrelated reports, and data outside the active result scope from the AI context.
- **FR-005**: The AI response MUST distinguish facts directly supported by the result from interpretations, risks, opportunities, and recommendations.
- **FR-006**: Every factual observation and recommendation MUST include or be traceable to supporting evidence from the result.
- **FR-007**: The system MUST instruct the AI not to invent values, causes, rankings, entities, or recommendations unsupported by the result.
- **FR-008**: The analysis MUST reflect the active filters, period, comparison, and report currency or unit context.
- **FR-009**: The system MUST disclose when a requested conclusion cannot be determined from the fetched result.
- **FR-010**: The system MUST support at least summary, observations, changes, risks, opportunities, recommendations, and follow-up question output categories.
- **FR-011**: The system MUST return a structured analysis that can be rendered consistently in the dashboard and copied as readable text.
- **FR-012**: The system MUST support follow-up questions that remain bound to the same fetched result and scope unless the user explicitly loads a new result.
- **FR-013**: The system MUST associate each analysis with the result version or checksum that was analyzed so stale analysis can be detected.
- **FR-014**: The system MUST handle empty, partial, invalid, or unavailable result data with a clear user-facing explanation.
- **FR-015**: The system MUST apply the existing analytics entitlement, rate limits, audit, retention, and error-handling policies unless a later approved requirement changes them.
- **FR-016**: The system MUST provide a bounded context policy for large results that prioritizes KPIs, material changes, top contributors, caveats, and active scope.
- **FR-017**: The system MUST preserve the dashboard’s existing filters, layout, and result-fetch behavior.
- **FR-018**: The system MUST keep audio and voice features out of scope; this feature is text-only.

### Key Entities

- **Fetched Dashboard Result**: The visible report payload, including views, values, labels, period, comparison, filters, units, currency, caveats, and result version.
- **Analysis Request**: A user request to summarize or interpret one fetched dashboard result, optionally containing a follow-up question.
- **Analysis Context**: The bounded, privacy-safe representation of the fetched result made available for interpretation.
- **Analysis Response**: Structured summary, observations, changes, risks, opportunities, recommendations, evidence, limitations, and optional follow-up suggestions.
- **Evidence Reference**: A pointer to a visible KPI, chart, table item, comparison, filter, or caveat supporting a claim.

## Success Criteria

### Measurable Outcomes

- **SC-001**: At least 90% of analysis responses accurately reflect the active report, period, comparison, filters, and visible values in evaluation scenarios.
- **SC-002**: At least 95% of factual claims in evaluation responses are traceable to visible evidence in the analyzed result.
- **SC-003**: At least 90% of unsupported questions receive an explicit limitation instead of an invented answer.
- **SC-004**: Users receive the first analysis response within 10 seconds in at least 95% of normal provider-available requests.
- **SC-005**: At least 80% of evaluators can identify the main result, the most important change, and one supporting contributor from the generated analysis.
- **SC-006**: 100% of tested analysis requests preserve the dashboard’s existing filters and result-fetch behavior.
- **SC-007**: The feature introduces no audio capture, transcription, synthesis, or voice controls.

## Assumptions

- Users already have permission to view the dashboard result being analyzed.
- Existing dashboard result payloads contain enough labels and values to support grounded analysis.
- The existing analytics entitlement and audit policies are reused for text analysis.
- The initial release analyzes one current result at a time; cross-report and cross-dashboard analysis are out of scope.
- The initial release does not allow AI-generated writes, filter changes, or dashboard mutations.
- Recommendations are advisory and do not constitute operational decisions.
- Existing database history is preserved; no destructive migration is required.
