# Contract — voice HTTP API

All routes are same-origin JSON (CSRF header `X-Requested-With: fetch`), the session is the normal
auth, and errors use the standard `{"error": {code, message, fields?, ...}}` envelope.

## `GET /api/voice/status`

Signed-in user. Answers whether this browser should render a mic and why not.

```json
{
  "installed": true,
  "key_configured": true,
  "granted": true,
  "self_disabled": false,
  "enabled": true,
  "desktop_visible": false,
  "language": "auto",
  "spoken_replies": false,
  "store_transcripts": true,
  "minutes": {"used": 3.4, "limit": 300, "left": 296.6},
  "commands": {"used": 12, "limit": 300, "left": 288},
  "reason": null,
  "retry_after_seconds": null,
  "limits": {"max_seconds": 20, "max_bytes": 1048576, "per_window": 10,
             "window_seconds": 300, "cooldown_seconds": 120}
}
```

`reason` ∈ `null | "disabled" | "no_key" | "not_granted" | "self_disabled" | "inactive" |
"installation_cap" | "user_cap" | "rate_limited"`. `enabled` is the single answer the UI uses; the
viewer still applies the viewport rule (< 1024 px or `desktop_visible`).

## `POST /api/voice/command` (raw audio body)

The body is the clip itself (no multipart: no new dependency, and the size ceiling is visible from
`Content-Length`). Small headers carry the rest:

| Header | Rules |
|---|---|
| `Content-Type` | `audio/wav` or `audio/ogg` |
| `X-Voice-Duration-Ms` | the recorder's measured duration; ≤ 20 000 |
| `X-Voice-Report` | optional; `ventas-marca` on `/r/…` |
| `X-Voice-Context` | optional JSON `{maximized, table, selection}` of the current view |
| `X-Voice-Locale` | `es`/`en` (reply/parser hints) |

The clip is Ogg Opus or 16-bit PCM WAV, ≤ 1 MiB, declared duration ≤ 20 000 ms.

Response 200 (even for a refusal/ambiguity; the UI needs the sentence):

```json
{
  "status": "applied",
  "reason": null,
  "transcript": "filtra por reveex y calbos",
  "engine": "parser",
  "intent": {"action": "filter", "filters": [{"dimension": "marca", "values": ["REVEEX", "CALBOS"]}]},
  "resolved": {
    "dashboard": {"code": "ventas-marca", "report_id": "ventas-marca", "path": "/r/ventas-marca"},
    "period": null,
    "compare": null,
    "filters": [{"dimension": "marca", "label": "Marca", "values": ["REVEEX", "CALBOS"]}],
    "unfilter": null,
    "component": null
  },
  "choices": [],
  "message": null,
  "reply": null,
  "duration_ms": 3120,
  "remaining": {"minutes": 296.6, "commands": 288}
}
```

Statuses: `applied`, `ambiguous`, `refused`, `error`. For `ambiguous`, `choices` holds up to 5
`{dimension, label, value}` and `resolved` is null. For `refused`, `message` is the localized
sentence («Eso no lo puedo hacer por voz», «No encontré …»). For `error`, `message` is the provider or
limit message and nothing is applied.

Errors: `401` unauthenticated; `403` not granted / self-off / voice disabled (`code` matches the
status reason); `413` clip too large; `422` unsupported audio/duration; `429` rate limited with
`retry_after_seconds`; `502` provider failure; `503` AI/model fallback unavailable. In all of them
no URL change happens and one audit event records the outcome.

## `POST /api/voice/speak`

Only when `spoken_replies` is on. Body: the structured facts of the first KPI.

```json
{
  "metric": "ventas netas", "value": 243700, "previous": 164600, "change_pct": 48.1,
  "format": "currency", "currency": "USD", "period": "diciembre", "compare": "noviembre",
  "locale": "es"
}
```

Response: `audio/wav` bytes (not cached, not stored). Closed fields, bounded lengths, no free text;
the server builds the sentence and spells numbers in words. `403` when replies are off.

## `PATCH /api/me/voice`

`{"enabled": false}` — the granted user's own switch. Sets `voice_self_disabled = not enabled`;
does not touch the grant or the limits. Returns `{"enabled": true|false}`.

## Admin

### `GET /api/admin/voice` (superuser)

Settings + `key_configured` + provider list + this month's installation usage + granted count.

### `PATCH /api/admin/voice` (superuser)

`{enabled?, language?, spoken_replies?, monthly_minutes?, desktop_visible?, store_transcripts?,
provider?}`; audit `voice_settings_updated`. The key is never part of it.

### `GET /api/admin/voice/users?q=` (superuser)

`{items: [{id, email, full_name, role, voice_enabled, voice_self_disabled, months: {minutes, commands},
limits: {minutes, commands}}]}` — the super user's view of who has it and their minutes.

### `PATCH /api/admin/users/{user_id}/voice` (admin, subject to `users.can_manage`)

`{enabled?, minutes_limit?, commands_limit?}`; audit `voice_access_changed`; refuses managing a
superuser (the existing rule).

### `POST /api/admin/voice/grant` (superuser)

`{role: "user"|"admin", enabled: true|false}` — one bulk action for every active account of the
role; audit one event with the count.

### `GET /api/admin/voice/transcripts?limit=100` (superuser)

Recent command rows with user, date, dashboard, transcript, engine, outcome, duration. No figures,
no rows. Returns `{"items": […], "store_transcripts": true|false}`.

### `DELETE /api/admin/voice/transcripts` (superuser)

Deletes every stored transcript now (keeps the command rows with `transcript = NULL`); audit
`voice_transcripts_purged`.

## Test hooks (only with `BIZVIEW_TEST_HOOKS=1`, never in an image)

- `POST /api/test/voice/asr` `{"text": "…"}` — the fake provider's next transcript.
- `POST /api/test/voice/reset` — back to the default fake transcript.
