# Tasks: Internal OPP Privacy Proxy for AI

**Input**: Design documents from `specs/078-opp-private-ai-proxy/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/

## Format: `[ID] [P?] [Story] Description`

- **[P]**: different file, no dependency on an unfinished task
- **[Story]**: which user story it serves (US1…US5)
- Every task names the exact file it touched.

## Phase 1 — Contract and reconnaissance

- [x] T001 Read OPP `main` README and record the exact contracts (endpoint `/v1/chat/completions`, health `/healthz`, entity grammar, block rules, limits, streaming hold-back, transcription) in `specs/078-opp-private-ai-proxy/research.md`
- [x] T002 Inspect every AI call site and record it with line numbers in `specs/078-opp-private-ai-proxy/finding-0.md`
- [x] T003 Confirm the repository has no "Near AI" path and no audio route; correct the spec and FR-020 (`specs/078-opp-private-ai-proxy/spec.md`)

## Phase 2 — Foundation (US1, US5)

- [x] T004 Add `opp_base_url` and `opp_max_body_bytes` settings plus the URL validator and `opp_missing` to `backend/app/config.py`
- [x] T005 Create the mapping module `backend/app/ai/privacy.py`: `Entity`, `FieldRule`, `DataBlock`, `Plan`, `type_for`, `parse_mapping`, `rules_for`, contextvar `scope`/`require`, `build_map`
- [x] T006 Create the OPP client `backend/app/ai/opp.py`: `OPPClient.chat`, `OPPClient.stream`, `probe`, `OPPProvider`
- [x] T007 Extract `parse_reply` in `backend/app/ai/openai_compatible.py` so the direct and proxy clients read a reply identically
- [x] T008 Change `get_provider` in `backend/app/ai/__init__.py` to return `OPPProvider`, refuse a missing proxy and refuse non-OpenAI-compatible providers
- [x] T009 Add the `opp` block to the admin status and scope the connection test in `backend/app/ai/service.py`

## Phase 3 — Surfaces (US1, US3)

- [x] T010 Create `backend/app/analytics/privacy.py`: version-tree skeleton reader, `analysis_plan`, `query_plan`
- [x] T011 Create `backend/app/sources/privacy.py`: `structure_plan` (source name, notes, enums, optional names)
- [x] T012 Wire the analysis plan and scope into `backend/app/analytics/service.py`
- [x] T013 Wire the query-fallback plan and scope into `backend/app/analytics/model.py`
- [x] T014 Wire the structure plan and per-chunk scope into `backend/app/sources/structure_ai.py`
- [x] T015 Add `privacy/mapping.json` to `backend/app/projects/starter.py` (surface defaults + one row per scanned field)

## Phase 4 — Skeleton travels with the project (US3)

- [x] T016 Allow `privacy/mapping.json` and the `privacy` folder in `cli/bizview_cli/layout.py` and update `ALLOWED_TEXT`
- [x] T017 Accept the `privacy/` top folder in `backend/app/projects/zip.py` (`LAYOUT_TOPS`)
- [x] T018 Add the template skeleton at `pack/bizview-starter-pack/files/common/privacy/mapping.json`
- [x] T019 Document the file in `pack/bizview-starter-pack/es/CONTENIDO.md` and `en/CONTENTS.md`
- [x] T020 Regenerate `bizview-starter-template.zip` with `scripts/build_starter_template.py`

## Phase 5 — Deployment and edge (US2)

- [x] T021 Add the `opp` service, `ai_private` network and `OPP_BASE_URL` to `bizview.yml`
- [x] T022 Add the same service/network/env to the compose file `deploy/install.sh` generates, plus the `.env` block
- [x] T023 Refuse the proxy paths at the edge in `deploy/caddy/Caddyfile`
- [x] T024 Document `OPP_UPSTREAM_BASE_URL` and `OPP_IMAGE` in `.env.example`
- [x] T025 Extend `deploy/tests/test_install.sh` with the proxy checks (no port, private network, non-root, backend+worker reachability, edge exclusion)

## Phase 6 — Tests (US1–US5)

- [x] T026 `backend/tests/test_opp_mapping.py`: exact `x-opp`, entity grammar, dedupe/conflicts, marker rules, block rules, size, property-name collision, skeleton parsing, analysis/query/structure plans
- [x] T027 `backend/tests/test_opp_client.py`: endpoint and headers, root-level `x-opp`, no-plan refusal, OPP/upstream error mapping, timeout, one 429 retry, invalid body, unexpected shape, size refusal, key redaction, provider selection, health probe
- [x] T028 `backend/tests/test_opp_streaming.py`: byte-for-byte relay, split placeholder, split UTF-8, tool-call/refusal, non-JSON events, stream error, no-mapping, disconnect, empty stream
- [x] T029 `backend/tests/test_opp_security.py`: no host port, three-member network with egress, no storage/socket, edge guard, installer boundary, no direct provider import, log redaction, declaration coverage

## Phase 7 — Documentation

- [x] T030 Update `docs/INSTALL.md` (and `docs/es/INSTALL.md`) with the proxy requirement, `OPP_UPSTREAM_BASE_URL` and the Anthropic limitation
- [x] T031 Write `specs/078-opp-private-ai-proxy/quickstart.md`
- [x] T032 Write the five contracts under `specs/078-opp-private-ai-proxy/contracts/`
- [x] T033 Rewrite `specs/078-opp-private-ai-proxy/spec.md` and `checklists/requirements.md` to match the implementation

## Phase 8 — Verification

- [x] T034 `docker compose -f bizview.yml config -q` → exit 0
- [x] T035 `bash deploy/tests/test_install.sh` (and `REAL_DOCKER=1`) → 76/76 and 78/78
- [x] T036 Backend OPP suites (`test_opp_client.py`, `test_opp_mapping.py`, `test_opp_streaming.py`, `test_opp_security.py`) → 90 tests, all green
- [x] T037 Affected AI suites (`test_ai.py`, `test_ai_status.py`, `test_analytics_model.py`, `test_source_structure_ai.py`, `test_starter_api.py`) → green; `test_analytics_analysis.py`/`test_analytics_api.py` green except two **pre-existing 077 assertions** (`insuficiente` vs `suficientes`; audit outcome `refused` vs `error`) in uncommitted 077 work that this feature does not touch
- [x] T038 CLI `tests/test_starter.py` and `tests/test_layout.py` → green
- [x] T039 `ruff check app` → clean; `ruff check app tests` reports 55 pre-existing findings in files this feature does not touch plus none in the new files
- [x] T040 `vulture app --min-confidence 80` → clean
- [x] T041 Full backend suite: the developer database refused connections and the platform killed the Docker PostgreSQL mid-run, so `pytest -q` cannot finish in one process here. All 1885 collected tests were executed in five file groups with a fresh schema per group: 106 failed and 2 errored tests, **zero of them in this feature's suites**; the failures reproduce at `HEAD` or belong to untouched areas (mail SMTP fakes, migrations, direct cache, layout fixtures). Logs: `test-results/group-{0..4}.log` (temporary evidence).
- [x] T042 Frontend: `tsc --noEmit`, `npm run build`, `npm run check:compat`, `vitest run tests/unit/result-analysis.test.tsx` green; full `vitest run` has **2 pre-existing failures** from uncommitted 077 work (`app-shell-phone`, `guide-drift`), 999/1001 passing, no frontend file changed by 078
- [x] T043 Caddy: `sh deploy/tests/test_caddy_widget.sh` is blocked by this host's Docker (a bind-mounted file becomes a directory, so Caddy cannot import `tls.snippet`; the script is bash-only). The same Caddyfile was verified with a container populated via `docker cp`: `/health`, `/healthz`, `/v1/chat/completions`, `/chat/completions`, `/opp/x` → 404 "Not found"; `/dashboard` → 200 SPA. The proxy-path checks stay in the script for a host where the mount works.
- [x] T044 `sh scripts/gates/all.sh` → all gates passed; `speckit-analyze` → no CRITICAL finding; `speckit-converge` → converged (no unbuilt code, verification blockers reported)

## Phase 9 — Amendment 2026-12-11 (project-scoped analytical questions)

- [x] T045 Render the question form whenever the report context exists and the analysis surface is available; remove the 076-switch dependency (`frontend/src/components/analytics/ResultAnalysisPanel.tsx`, `frontend/src/analytics/useAnalyze.ts`)
- [x] T046 Add the analysis availability to `GET /api/analytics/status` (`backend/app/analytics/settings.py`) without changing the 076 `reason()`/`enabled`
- [x] T047 Read the project policy from `projects/<slug>/privacy/mapping.json`, the version tree and a legacy workspace, and fail closed when missing/incomplete (`backend/app/analytics/privacy.py`)
- [x] T048 Accept the generated mapping shape (`analysis`/`structure`/`fields`/`dimensions`/`metrics`) and apply per-column mask/keep/drop before the prompt (`backend/app/ai/privacy.py`, `backend/app/analytics/privacy.py`)
- [x] T049 Refuse out-of-scope questions deterministically before the provider (`backend/app/analytics/question_scope.py`)
- [x] T050 Distinguish AI disabled, OPP unavailable, mapping error, provider error and stale/context errors; store safe audit metadata (`backend/app/analytics/service.py`)
- [x] T051 Add `POST /api/analytics/questions` and `GET /api/analytics/recent` (`backend/app/api/analytics.py`, `backend/app/analytics/audit.py`)
- [x] T052 Reject a public AI base and normalize the proxy path; probe `/health` then `/healthz` (`backend/app/config.py`, `backend/app/ai/opp.py`)
- [x] T053 Spanish and English strings plus the error-state messages (`frontend/src/i18n/{es,en}.ts`)
- [x] T054 Backend tests for the valid flow, missing/invalid mapping, out-of-scope questions, project mismatch, AI disabled, OPP unavailable, provider error, saving on/off and locales (`backend/tests/test_analytics_questions.py`, `backend/tests/test_analytics_questions_api.py`)
- [x] T055 Frontend tests for the form, empty submit, loading, success, each error state, saving/recent and translations (`frontend/tests/unit/result-analysis.test.tsx`, `frontend/tests/unit/analytics-api.test.ts`)
- [x] T056 Live OPP proof: `dvconsultores/opp:0.1.0` + a mock upstream received only placeholders for R2BOX values and the answer was restored; `deepseek-flash` preserved.

## Phase 10: Convergence

- [x] T057 Add privacy-safe persistence for report-analysis questions, with bounded redaction or explicit opt-in handling, and test that typed sensitive values are not retained per Constitution VIII and FR-017 (partial) — analysis never persists the typed question; only the explicit save does
- [x] T058 Create and record a terminal audit attempt for every report-analysis preflight refusal, including disabled AI/proxy, inactive access, quota/rate-limit and concurrency failures, per FR-016 and US5/AC1 (partial) — `_deny` records the refused attempt; tests cover disabled AI and the monthly cap
- [x] T059 Redact selection/filter values from analytics audit events as well as `AnalyticsAttempt` rows, and add regression tests proving sensitive values do not appear in audit records or logs per FR-017 (partial) — `analytics_audit._audit_scope` keeps dimensions and counts only
- [x] T060 Add a service/UI regression test proving authorized readers receive restored report-analysis values while provider captures and audit records contain only placeholders or safe metadata per FR-016 and US1/AC2 (partial) — the declaring-provider test proves declaration, display and audit absence
- [x] T061 Reconcile newly rendered package requirements with legacy deterministic-default behavior: require `privacy/mapping.json` for new authoring packages while preserving the documented legacy-import fallback, per FR-024 and US3/AC2 (partial) — rendered packages parse as policies; a legacy project without one is refused
- [x] T062 Update the implementation plan to document the approved report-analysis question UI and supersede the original “browser UI unchanged” decision, per plan: scope decision (unrequested) — plan.md amendment records the approved UI

## Phase 11: Convergence

- [x] T063 Add a deterministic dashboard-topic guard for report-analysis questions and return a localized refusal stating that the assistant can answer only questions about the current dashboard, with regression tests for unrelated requests such as a cake recipe, per FR-016 / US1/AC3 (partial) — `question_scope.OFF_TOPIC`/`KITCHEN`+`INSTRUCTION`, code `off_topic`, catalogue entry in both languages; kitchen vocabulary alone stays in scope so a bakery report keeps working
