# Finding 0 — what the code does today (feature 078)

Inspected before editing, on 2026-12-09. OPP contracts were read from
`dvconsultores/opp` branch **`main`** (not `develop`): `README.md` is identical on both branches
for the sections this feature uses, and `main` is authoritative for this work.

## AI surfaces and call sites

| Surface | Entry point | Provider call | Notes |
|---|---|---|---|
| Result analysis (077) | `POST /api/analytics/analyze` → `backend/app/analytics/service.py` | `service.py:523` `get_provider(...)`, `:527` `provider.complete(...)` | builds a bounded, privacy-safe context in `backend/app/analytics/result_context.py:254`; ships ranking keys, filter values and table dimension cells |
| Analytics query fallback (076) | `backend/app/analytics/service.py:292` → `backend/app/analytics/model.py` | `model.py:63` `get_provider(...)`, `:67` `complete(...)` | names-only catalogue `backend/app/analytics/catalogue.py:67` |
| Structure generation (052/071) | worker → `backend/app/sources/structure_jobs.py` → `backend/app/sources/structure_ai.py` | `structure_ai.py:181` `complete(...)`, `enrich()` at `:204` calls `get_provider` at `:206` | sends the scan (`backend/app/sources/structure_scan.py`): names, types, formats, enum values, notes — never a row value |
| Admin connection test (035) | `POST /api/admin/ai/test` → `backend/app/ai/service.py` | `service.py:67` `complete(...)` | one short prompt |

Every one of them funnels through `backend/app/ai/__init__.py:70` `get_provider`, which today
returns `OpenAICompatibleProvider` (`backend/app/ai/openai_compatible.py:79` posts to
`/chat/completions`) or `AnthropicProvider` (`backend/app/ai/anthropic_provider.py`). There is no
streaming path, no tool-calling path and no retry other than one 429 retry.

## What the prompt assumed but the repository does not contain

- **No "Near AI private" code path.** `grep -rni "near ai|nearai|private_ai"` over the tree finds
  only the feature-078 spec itself. The thing to replace is the direct provider transport above.
- **No audio/transcription route.** `backend/app/api/analytics.py:3` says so explicitly; 069/076
  removed the surface on 2026-12-06 (`specs/076-voice-analytics/spec.md:179`). Config still carries
  `voice_provider`/`voice_base_url` (`backend/app/config.py:89-93`) and i18n strings, but nothing
  calls them. Therefore FR-020 is satisfied by "stays disabled, never bypasses the proxy".
- **"Help/chat" is not a chat product**: the only question path is the analytics fallback above.

## Privacy seeds already present

- The structure pack carries a per-field `personal` flag and `semantic` value
  (`cli/bizview_cli/schemas/structure.schema.json:155-174`), produced by the heuristic in
  `cli/bizview_cli/structure.py:55` (`personal_kind`) with super-user overrides.
- `backend/app/projects/personal.py` is the same heuristic for project validation; it classifies
  `email`, `phone`, `document_id`, `name`, `payment`, `birth_date`, `payload`.
- The applied workspace version stores every project file's text
  (`backend/app/workspace/service.py:328` `_projects_meta`), and each report artifact knows its
  project (`artifacts["reports"][id]["project"]`, `backend/app/workspace/service.py:320`). This is
  where a `privacy/mapping.json` can live with **no database migration** and travel with the
  version that was applied.
- The authoring zip is rendered on demand (`backend/app/api/projects.py:100` →
  `backend/app/projects/starter.py:41`), so "existing packages" have no persisted form to migrate:
  the next download of an old source already carries anything the renderer adds.

## Deployment surface

- Compose: `bizview.yml` (backend, worker, caddy, watchtower; no custom networks).
- Installer generates its own compose + `.env`: `deploy/install.sh` (compose heredoc starts at
  `:337`, AI settings at `:304-312`), asserted by `deploy/tests/test_install.sh`.
- Edge: `deploy/caddy/Caddyfile` proxies `/api/*` to `backend:8000`, `/w/*` through `forward_auth`,
  and serves the SPA for everything else. There is no route to any proxy host and Caddy only joins
  the default network.
- Configuration: `backend/app/config.py:75-84` (AI block), `.env.example:60-70`.

## Blast radius of the change

`backend/app/ai/__init__.py` (provider factory), four call sites, `backend/app/config.py`,
`cli/bizview_cli/layout.py` + `backend/app/projects/zip.py` (allow `privacy/mapping.json`),
`backend/app/projects/starter.py` (render the skeleton), `bizview.yml`, `deploy/install.sh`,
`deploy/caddy/Caddyfile`, `.env.example`, tests and docs. No Alembic revision: the skeleton is
project data.
