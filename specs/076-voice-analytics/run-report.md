# Run report — 076 voice analytics

**Date**: 2026-12-06 · **Spec**: [spec.md](./spec.md) · **Plan**: [plan.md](./plan.md)

## Status

MVP implementation on `main`, uncommitted. The separate analytics surface, storage, API, deterministic
query parser, model query fallback, engine facts, answer/evidence templates, admin settings, profile
self-off and report-header panel are in place. Feature 069 remains command-only; no Feature 069
runtime behavior was changed by this feature.

## Implemented

- Migration `0065_analytics_questions`: separate settings/usage/attempt tables, `app_user` grant and
  limit columns, four analytics audit kinds; no 069 table change.
- `backend/app/analytics/`: closed query/result schema, deterministic ES/EN parser, names-only
  catalogue, model query fallback, access-checked facts through `report_context`/`engine.selection`,
  localized answers, deterministic recommendations, limits, settings, audit and orchestration.
- `/api/analytics/*` viewer routes, `/api/me/analytics`, `/api/admin/analytics/*`, and
  `/api/admin/users/{id}/analytics`.
- Report-header “Preguntar” panel, localized scope/facts/caveats rendering, clarification choices,
  copy/replay controls, profile self-off, admin settings/review card, ES/EN strings.
- Help topic `preguntas-analiticas` and INSTALL sections in both languages.
- Tests: analytics schema/parser/benchmark, engine facts, localization, model privacy, limits,
  retention (worker and CLI), migration isolation, API audit/cap/rate/concurrency/refusal and revoked
  access, frontend copy/replay/no-writer and admin/profile controls, and Playwright
  answered/clarified/copied/replay/refused/mobile flows.

## Automated checks run

| Check | Result |
|---|---|
| Analytics + 069 voice + guide suites | **416 passed** |
| Analytics API suite | **27 passed** |
| Analytics benchmark (60 ES + 40 EN) | **101 passed** |
| Analytics facts/answer/model/limits/retention/CLI/migration | **23 passed** |
| Admin matrix | **51 passed** |
| Analytics parser/schema suites | **13 passed** |
| 069 voice regression suites | **260 passed** |
| Frontend `npx vitest run` | **1013 passed**, 1 unrelated pre-existing guide-drift failure (`otros-tipos-de-fuente.md`) |
| Frontend `npm run build` | passed |
| Analytics + voice Playwright (`chromium-393`) | **10 passed** |
| `sh scripts/gates/all.sh` | all gates passed |
| `python3 scripts/check_docs_parity.py` | **97 document pairs checked** |
| `git diff --check` | passed |

The API suites used the disposable PostgreSQL through the private-interface proxy. The analytics and
voice specs ran together with ten passing tests. The final scope-hardening regression rerun passed
after PostgreSQL completed its normal filesystem recovery.

## Not run / pending

- No real-provider smoke test; the automated path uses the fake ASR and, when a paraphrase needs it,
  the fake model provider. Deterministic questions work without an AI provider.
- The full backend suite was not run; the feature, 069, guide and admin-matrix suites are the gates
  used here.
- Forecasts and causal explanations are deliberately refused (deferred).
- SC-006 (reader comprehension) and SC-008 (real-provider latency) have no automated measurement;
  they remain release-validation checks, documented in `spec.md`.

## Task reconciliation

`tasks.md` now distinguishes implemented work from deferred verification. In the 2026-12-06
documentation pass, T013, T017, T036 and T038 were reconciled as completed-by-equivalent (schemas
live in `analytics/schema.py`; schema/limits/migration/retention coverage exists; scope-mismatch and
scope/caveat/clarification coverage exists in the parser, API, answer and Playwright suites). The only
remaining deferred item is T071 (full quickstart transcript). T019, T037, T043, T045, T054 and T061
are covered by the migration, refusal/clarification Playwright, revoked-access, admin retention
controls and 360 px flows. T060 is satisfied by the shared full-page `View` semantics and the panel's
live region; a modal focus trap is not used because this is a page replacement.

Clarification choices carry a closed query and resubmit it through `previous_query`; follow-ups send
the previous `scope`, and the server accepts only a scope previously returned to that reader and
revalidates its days, comparison and filters. The
admin settings card, outcomes, recent-question review/purge, bulk and per-user grants, profile
self-off, README, CHANGELOG, INSTALL and the in-app guide are present. The 100-question benchmark
(60 ES + 40 EN) is in `test_analytics_benchmark.py`.

## Safety notes

- No analytics code imports the 069 command parser/schema/model/service for interpretation.
- The model receives only the question and a names-only catalogue; no figures, rows, dimension
  values, identities or credentials.
- Analytics answers are rendered locally and never call the report URL writer.
- Every authenticated analytics attempt writes one attempt row and one `analytics_question` audit
  event, including unexpected engine/provider failures.
- Follow-up scopes are accepted only when they exactly match a previous scope returned to the same
  reader for the same report.
- Recommendations treat an adverse movement of exactly 5% as `review_decline`; answers and spoken
  replay use the report's currency.
