# Contract — analytics HTTP API

All routes are same-origin JSON with the normal session and the CSRF header
`X-Requested-With: fetch`. Errors use the standard `{"error": {code, message, fields?, ...}}`
envelope. No route returns a provider key or a raw report row.

## `GET /api/analytics/status`

Signed-in user. The UI uses this to decide whether to render the “Preguntar” action.

```json
{
  "installed": true,
  "granted": true,
  "self_disabled": false,
  "enabled": true,
  "asr_configured": true,
  "model_configured": true,
  "spoken_replies": false,
  "store_questions": true,
  "language": "auto",
  "questions": {"used": 12, "limit": 100, "left": 88},
  "installation": {"questions_used": 40, "questions_limit": 300},
  "reason": null,
  "retry_after_seconds": null,
  "limits": {"max_seconds": 30, "max_bytes": 1048576, "per_window": 10,
             "window_seconds": 300, "cooldown_seconds": 120, "max_ranking": 10},
  "kinds": ["total", "average", "ranking", "comparison", "trend", "summary", "recommendation"]
}
```

`reason` ∈ `null | "disabled" | "no_grant" | "self_disabled" | "inactive" | "no_asr_key" |
"installation_cap" | "user_cap" | "rate_limited" | "busy"`. `model_configured` may be false while
the deterministic path still answers; the model fallback is then unavailable.

## `POST /api/analytics/ask` (JSON)

Used by tests, clarification choices and a future typed input. Authenticated and granted.

```json
{
  "question": "¿Cuál fue el total de ventas este mes?",
  "report_id": "ventas-marca",
  "selection": {
    "period": "mtd", "from": null, "to": null,
    "compare": "previous_period", "compare_from": null, "compare_to": null,
    "filters": {"marca": ["REVEEX"]}
  },
  "previous_scope": null,
  "previous_query": null,
  "choice_id": null,
  "locale": "es"
}
```

- `question` is 1..2 000 characters; it is free text but is never treated as a command.
- `selection` is the current browser state; it is parsed by `engine.selection`, never trusted.
- `previous_scope` is optional and is revalidated; it cannot widen access.
- `choice_id` is only valid after a clarification and is validated against the original catalogue.
- `previous_query` is the closed candidate carried by a clarification choice. The server validates
  it and recomputes the answer; it is not trusted as data.
- `locale` is `es` or `en`; default follows the account.

Response 200 for `answered`, `clarification`, `refused` and `error`; the envelope is the
`AnalyticsResult` in [analytics-query.md](./analytics-query.md).

## `POST /api/analytics/ask/audio` (raw audio)

Body is the clip itself. Headers:

| Header | Rules |
|---|---|
| `Content-Type` | `audio/wav` or `audio/ogg` |
| `X-Analytics-Duration-Ms` | measured duration, ≤ 30 000 |
| `X-Analytics-Report` | report id |
| `X-Analytics-Selection` | bounded JSON object, same shape as the JSON `selection` |
| `X-Analytics-Locale` | `es` or `en` |
| `X-Analytics-Previous-Scope` | optional bounded JSON |

The server checks size (≤ 1 MiB), magic bytes and declared duration before calling ASR. The audio is
held in memory and discarded; it is never stored. The transcript is used as `question`; it is
stored only when `store_questions` is on.

## `POST /api/analytics/speak`

Only when `spoken_replies` and analytics are on. Body is a closed headline fact:

```json
{
  "metric": "Ventas", "value": 243700, "previous": 164600, "change_pct": 48.1,
  "format": "currency", "currency": "USD", "period": "este mes",
  "compare": "el período anterior", "locale": "es"
}
```

The server builds one sentence from the same validated answer facts and returns
`audio/wav` bytes. It accepts no free text, no rows and no model prose. `403` when replies are off.

## `PATCH /api/me/analytics`

`{"enabled": false}` toggles the user's own analytics access; it does not change the grant or the
limits. Returns `{"enabled": true|false}`.

## Admin

### `GET /api/admin/analytics` (superuser)

Settings, `asr_configured`, `model_configured`, provider availability, this month's usage, grants
and outcome counts.

### `PATCH /api/admin/analytics` (superuser)

`{enabled?, spoken_replies?, monthly_questions?, store_questions?, retention_days?}`; audit
`analytics_settings_updated`. Keys are never part of this body.

### `GET /api/admin/analytics/users?q=` (superuser)

`{items: [{id, email, full_name, role, analytics_enabled, analytics_self_disabled, usage,
limits}], total}`.

### `PATCH /api/admin/users/{user_id}/analytics` (admin with `users.can_manage`)

`{enabled?, questions_limit?}`; audit `analytics_access_changed`; refuses managing a superuser.

### `POST /api/admin/analytics/grant` (superuser)

`{role: "user"|"admin", enabled: true|false}`; one bulk audited action with the count.

### `GET /api/admin/analytics/questions?limit=100` (superuser)

Recent attempts with user, report, question (if stored), scope labels, engine, outcome, duration and
error. No answer facts beyond the bounded scope; no rows.

### `DELETE /api/admin/analytics/questions` (superuser)

Deletes stored questions (keeps attempt metadata with `question = NULL`) and audits
`analytics_questions_purged`.

## Status codes

| Code | Meaning |
|---|---|
| `401` | unauthenticated |
| `403` | disabled / no grant / self-off / installation or user cap |
| `413` | audio too large |
| `422` | invalid/missing audio, selection or question |
| `429` | rate limited or busy; includes `retry_after_seconds` |
| `502` | ASR/TTS provider failure |
| `503` | model/query-structuring provider unavailable |
| `200` | answered, clarification, refusal or bounded error |

Every authenticated attempt writes exactly one attempt row and one `analytics_question` audit event,
including refusals and preflight limit errors. Unauthenticated `401` requests have no actor and no
audit event, as with the existing API.

## Test hooks

Reuse the existing `BIZVIEW_TEST_HOOKS=1` fake ASR and fake AI provider; no new production hook.
The analytics tests set `VOICE_PROVIDER=fake` and `AI_PROVIDER=fake`, and a deterministic model
response. No test hook is included in a release image.
