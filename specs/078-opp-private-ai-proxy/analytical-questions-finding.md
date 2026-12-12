# Finding — "Las preguntas analíticas no están disponibles"

Date: 2026-12-11. Scope: `/r/r2box-finanzas`, project `r2box`, report `r2box-finanzas`.
Read before editing; every path is relative to the repository root.

## 1. Which route renders the report and the analysis

| What | Where |
|---|---|
| `/r/:id` route | `frontend/src/App.tsx:92` → `ReportView` (`frontend/src/pages/ReportView.tsx`) |
| "Analizar resultado" action | `frontend/src/pages/ReportView.tsx:776` (`show: fresh && !!data && !!analyticsSelection`) |
| Analysis panel mount | `frontend/src/pages/ReportView.tsx:1080-1090` (inside a `View` titled `t.analytics.analysis.title`) |
| Panel component | `frontend/src/components/analytics/ResultAnalysisPanel.tsx` |
| Hook | `frontend/src/analytics/useAnalyze.ts` |
| Backend status | `GET /api/analytics/status` → `backend/app/api/analytics.py:45-47` → `backend/app/analytics/settings.py:161` |
| Backend analysis | `POST /api/analytics/analyze` → `backend/app/api/analytics.py:63-69` → `backend/app/analytics/service.py::analyze` |
| Mapping file | `projects/r2box/privacy/mapping.json` (the deployed project); the generated copy reviewed here is `.tmp-r2box/r2box/privacy/mapping.json` |
| Mapping reader (before) | `backend/app/analytics/privacy.py::mapping_for` — applied version tree only |

## 2. Root cause (why the page said unavailable)

The panel rendered the generic message whenever its hook said the surface was not visible:

```ts
// frontend/src/analytics/useAnalyze.ts (before this change)
visible: !!status?.enabled && !!result && !!resultVersion
```

```tsx
// frontend/src/components/analytics/ResultAnalysisPanel.tsx (before)
if (!ask.visible) {
  return <p role="alert">{t.analytics.unavailable}</p>;   // "Las preguntas analíticas…"
}
```

`status.enabled` comes from `backend/app/analytics/settings.py::status` (`"enabled": why is None`)
and `reason()` (`settings.py:136-145`) returns:

- `"disabled"` when the installation row `analytics_settings.enabled` is false, and
- `"no_grant"` when the reader's `app_user.analytics_enabled` is false.

Both are the **feature 076 "Analytics questions"** switch and grant. Their migration defaults are
`false` (`backend/alembic/versions/0065_analytics_questions.py:36` and `:106`). The deployed AI
configuration (`AI_PROVIDER=openai_compatible`, `AI_MODEL=deepseek-flash`,
`AI_BASE_URL=http://opp:8080/v1`) does not, and cannot, turn those on. Therefore a deployment whose
076 switch/grant was never enabled shows the message even though the report, its result and the OPP
route are healthy — and the panel never renders an input.

Two secondary defects made the same page unreachable even after enabling 076:

1. **The deployed project policy was never read.** `mapping_for` only looked at
   `workspace_version.projects.<slug>.tree["privacy/mapping.json"]` (v2 applied versions). For a
   project stored under `PROJECTS_DIR` (the deployed `projects/r2box/privacy/mapping.json`) or a
   legacy v1 workspace, the file was invisible. The analysis then used product defaults — silently.
2. **The generated mapping schema was ignored.** `.tmp-r2box/r2box/privacy/mapping.json` is the
   generated shape (`analysis` / `structure` / `fields` / `dimensions` / `metrics`), not the product
   skeleton (`surfaces.<surface>.slots`). `parse_mapping` read `document.get("surfaces", {})` and
   returned `{}`, so every R2BOX rule (`categoria: mask`, `descripcion: mask`,
   `movimiento_id: drop`, `previous_analysis: mask`) was dropped.

OPP itself was not the cause: the connection test already reached `/v1/chat/completions` through
`AI_BASE_URL=http://opp:8080/v1` (the client posts `/chat/completions` on that base, so there is no
`/v1/v1`). The health probe, however, appended `/health` to the whole base and asked
`http://opp:8080/v1/health`; the deployment answers `/health` at the origin.

## 3. What this change does

- `backend/app/analytics/settings.py::analysis_reason` / `analysis_status`: the analysis surface has
  its own availability (user active, monthly installation/user caps, rate limit, AI enabled, proxy
  configured). The 076 switch and per-user grant no longer hide it; `reason()` for the 076 surface is
  unchanged.
- `backend/app/analytics/privacy.py`: reads the policy from `projects/<slug>/privacy/mapping.json`,
  then the applied version tree, then a legacy workspace root; `policy_for` fails closed when the
  file is missing, unreadable or incomplete. `apply_drops` removes dropped columns before the prompt.
- `backend/app/ai/privacy.py`: `parse_policy` accepts the product skeleton **and** the generated
  mapping shape (`fields`, `dimensions`, `metrics`, `drop` on a slot mapped to `mask`).
- `backend/app/analytics/question_scope.py`: deterministic refusal of SQL, credentials,
  other-project, hidden-data, provider and bulk-export questions before the provider call.
- `backend/app/ai/opp.py`: the health probe tries `/health` then `/healthz` at the origin;
  `Settings.opp_base_url` only accepts loopback/private/service-name hosts, so a public
  `AI_BASE_URL` fails closed instead of sending a masked request straight to DeepSeek.
- `backend/app/analytics/service.py`: analysis errors carry distinct safe codes (`ai_disabled`,
  `opp_unavailable`, `mapping_missing`, `mapping_invalid`, `question_out_of_scope`,
  `context_changed`, `provider_error`), audit keeps only shape metadata (no restored values), and
  `save_question` / `recent_questions` implement "Guardar pregunta" and "Preguntas recientes".
- `frontend/src/analytics/useAnalyze.ts` + `ResultAnalysisPanel.tsx`: the form is rendered whenever
  the report context is present and the analysis surface is available; loading, answer, save,
  recent and each error state are distinct. Spanish and English strings added.
