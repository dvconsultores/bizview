# Implementation Plan: Internal OPP Privacy Proxy for AI

**Branch**: `078-opp-private-ai-proxy` | **Date**: 2026-12-09 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/078-opp-private-ai-proxy/spec.md`

## Summary

Every outbound AI request in BizView now leaves through the internal OPP container. The product
builds a **mapping plan** per request (`backend/app/ai/privacy.py`): the surface, the owner, the
typed entities and, when used, data blocks. The plan is validated (entity grammar, block actions,
markers, size, JSON property-name collisions) before any network call, and the request is posted to
`http://opp:8080/v1/chat/completions` with a root-level `x-opp`. The previous direct provider
transport (`OpenAICompatibleProvider`, `AnthropicProvider`) is no longer reachable from product
code: `get_provider()` returns `OPPProvider` and refuses an installation without the proxy.

The privacy skeleton (`privacy/mapping.json`) is a **project file**, rendered into every authoring
package and stored in the applied workspace version's project tree. No database migration: the
version's `projects.<slug>.tree` already carries the project files (`workspace/service.py:328`),
and a version applied before this feature simply keeps the deterministic defaults.

OPP is added to both compose files (`bizview.yml` and the one the installer generates) on a private
network shared only by backend, worker and proxy. It publishes no host port, gets no Caddy route
(the edge answers 404 on its paths), has no volume, no Docker socket, runs non-root with a read-only
root filesystem, and is not managed by watchtower.

## Technical Context

**Language/Version**: Python 3.12 (backend), Rust binary + distroless image (OPP, consumed as a
container image).

**Primary Dependencies**: FastAPI/SQLAlchemy/httpx (backend); OPP `main`; Caddy; Docker Compose v2.

**Storage**: PostgreSQL for the product; the privacy skeleton lives in project files and in the
applied version's `projects.*.tree` JSONB. No Alembic revision.

**Testing**: pytest (`backend/tests/test_opp_*.py` plus existing AI/analytics suites), shell tests
for the installer, `docker compose config`, Caddy widget test.

**Target Platform**: Linux server (Docker); browser UI unchanged.

**Constraints**: OPP is internal-only, unauthenticated and stateless; it forwards only
`Authorization`, `Content-Type` and `Accept`; upstream is OpenAI-compatible; request ceiling 1 MiB;
upstream reply ceiling 8 MiB; upstream timeout 120 s; stream hold-back 128 bytes.

**Scale/Scope**: four AI surfaces; one new client; one new mapping module per surface family; one
compose service. The original scope said "no UI change"; the 2026-12-11 amendment below adds the
report-analysis question interface, so that phrase is superseded.

## Constitution Check

- **VII (AI is optional and bounded)** — AI still turns off (`AI_PROVIDER=none`); when it is on,
  every request is bounded by the plan and the proxy. *Pass.*
- **VIII (no customer data leaves)** — the scan already carries no row value; 077 already bounds
  the analysis context; 078 adds masking of names, keys and enum values, and the upstream never
  receives them. A failure refuses the request. *Pass.*
- **II (one implementation of each contract)** — one client (`app/ai/opp.py`), one validator
  (`app/ai/privacy.py`), one skeleton schema, one place that scopes a request. *Pass.*
- **IX (no dead switches)** — `AI_PROVIDER=none` and AI-disabled behavior preserved; the old direct
  transport modules stay only as the 003/035 contract tests read them, never called by product code
  (the security test asserts no module outside `app/ai` imports them). *Pass.*

## Design decisions

1. **Plan + contextvar instead of changing every provider signature.** `provider.complete(prompt,
   system, max_tokens, effort)` is untouched, so existing call sites and their fakes keep working;
   the call site opens `privacy.scope(plan)` around the call and `OPPProvider.complete` requires a
   plan (`privacy.require()`), which fails closed if a future surface forgets it.
2. **Entities, not data blocks, for the current payloads.** The surfaces send JSON as *string*
   content; OPP masks declared values everywhere in the body, so a value declared once covers the
   context, the question and the previous analysis. Data-block support exists in the client and is
   validated/tested (`mask`/`keep`/`drop`), ready for a future surface that sends a table.
3. **The skeleton is data.** A project file is applied with the workspace version and read through
   `version.projects.<slug>.tree`, so the policy cannot drift from the version being analyzed, and
   an old version works with the defaults. The download renders the same content, so the external
   author sees exactly what BizView will mask.
4. **Default slots are the safe ones.** Report title, ranking keys, dimension cells and filter
   values mask; authored labels keep. A skeleton may only relax to `keep`; `drop` is a data-block
   action and is refused in a slot (no silent behavior change).
5. **No fallback of any kind.** `get_provider` refuses when OPP is missing or the provider is not
   OpenAI-compatible; a transport error becomes `provider_down`; a mapping error becomes
   `provider_error` with a code-only detail. There is no direct client to fall back to.

## Project structure

```text
backend/app/ai/privacy.py          # plan, entity grammar, skeleton parsing, x-opp builder
backend/app/ai/opp.py              # OPP client: chat, stream, probe, OPPProvider
backend/app/ai/__init__.py         # get_provider -> OPPProvider; refuse unsupported provider
backend/app/ai/service.py          # status.opp + connection-test plan
backend/app/analytics/privacy.py   # 077 analysis plan + 076 query plan (reads the version tree)
backend/app/sources/privacy.py     # 052/071 structure plan (source name, notes, enums)
backend/app/analytics/service.py   # plan + scope around provider.complete
backend/app/analytics/model.py     # plan + scope around the fallback call
backend/app/sources/structure_ai.py# plan + scope per chunk
backend/app/projects/starter.py    # render privacy/mapping.json into every package
cli/bizview_cli/layout.py          # allow privacy/mapping.json (project file)
backend/app/projects/zip.py        # accept the privacy/ top folder on import
bizview.yml                        # opp service + ai_private network
deploy/install.sh                  # same, in the generated installation
deploy/caddy/Caddyfile             # 404 for /health, /healthz, /v1/chat/completions, /opp/*
.env.example                       # OPP upstream and image pin
backend/tests/test_opp_*.py        # mapping, client, streaming, security
```

## Phases

1. **Foundation** — settings (`opp_base_url`, `opp_max_body_bytes`), client, mapping module.
2. **Surfaces** — wire the four call sites with plans and scopes.
3. **Skeleton** — layout allow rule, starter render, version-tree reader, docs rows.
4. **Deployment** — compose both files, edge guard, installer env, tests.
5. **Verification** — ruff, vulture, targeted suites, full suite, frontend, gates, compose config.

## Complexity tracking

No constitution violation to justify. The contextvar is the only unusual construct; it is the
smallest way to keep the provider signature stable while making an unscoped call impossible.

## Amendment 2026-12-11 — project-scoped analytical questions (supersedes "no UI change")

The owner asked for a working question interface inside the report result ("Analizar resultado")
that asks through OPP with the project policy. The amendment, recorded in `spec.md` and
`tasks.md` (Phase 9), adds:

- `frontend/src/components/analytics/ResultAnalysisPanel.tsx` and `useAnalyze.ts`: a question form,
  loading, answer, save/recent and distinct error states, in Spanish and English.
- `backend/app/analytics/settings.py`: an analysis availability independent of the 076 switch.
- `backend/app/analytics/privacy.py`, `app/ai/privacy.py`: the deployed project policy
  (`projects/<slug>/privacy/mapping.json`) and the generated mapping shape, with fail-closed
  behavior when the policy is missing or incomplete.
- `backend/app/analytics/question_scope.py`: deterministic refusal of out-of-scope questions.
- `POST /api/analytics/questions` and `GET /api/analytics/recent`.

The four surface boundaries, the OPP-only transport and the deployment topology of the plan are
unchanged.
