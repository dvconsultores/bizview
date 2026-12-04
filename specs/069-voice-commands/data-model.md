# Data model — 069 voice commands

All tables live in the product's own PostgreSQL schema (the default schema; never a hard-coded one).
Migration: `backend/alembic/versions/0063_voice_commands.py` (`down_revision = "0062_installation_logo"`).

## `voice_settings` (singleton)

One row; the installation's voice configuration. The provider key is **not** here (R3).

| Column | Type | Rules |
|---|---|---|
| `id` | smallint PK | `CHECK (id = 1)` |
| `enabled` | boolean not null | default `false` (off by default) |
| `provider` | text not null | default `'deepseek'`, `CHECK IN ('deepseek')` |
| `language` | text not null | default `'auto'`, `CHECK IN ('es','en','auto')` |
| `spoken_replies` | boolean not null | default `false` |
| `monthly_minutes` | integer not null | default `300`, `CHECK (monthly_minutes BETWEEN 1 AND 100000)` |
| `desktop_visible` | boolean not null | default `false` |
| `store_transcripts` | boolean not null | default `true` |
| `updated_at` | timestamptz not null | default `now()` |
| `updated_by` | bigint FK `app_user.id` | |

A missing row is read as the defaults, so an installation that never opened the card behaves as
"voice off".

## `app_user` (four columns added)

| Column | Type | Rules |
|---|---|---|
| `voice_enabled` | boolean not null | default `false` — the administrator's grant |
| `voice_self_disabled` | boolean not null | default `false` — the user's own switch |
| `voice_minutes_limit` | integer not null | default `30`, `CHECK (BETWEEN 1 AND 100000)` |
| `voice_commands_limit` | integer not null | default `300`, `CHECK (BETWEEN 1 AND 100000)` |

Effective availability requires `voice_enabled AND NOT voice_self_disabled` plus the installation
toggle and key. Deactivation (`is_active = false`) hides the mic without changing the grant.

## `voice_usage` (per user, per month)

| Column | Type | Rules |
|---|---|---|
| `user_id` | bigint FK `app_user.id` ON DELETE CASCADE | part of PK |
| `month_start` | date not null | first day of the installation month; part of PK |
| `minutes` | numeric(10,3) not null | default `0`, `CHECK (minutes >= 0)` |
| `commands` | integer not null | default `0`, `CHECK (commands >= 0)` |
| `cooldown_until` | timestamptz | null; set when the 10/5 min limit triggers |
| `updated_at` | timestamptz not null | default `now()` |

`month_start` follows the installation time zone's calendar month (the same `today` the engine
uses). The installation's monthly usage is `SUM(minutes) WHERE month_start = month`.

## `voice_command` (one attempt; also the transcript store)

| Column | Type | Rules |
|---|---|---|
| `id` | bigint identity PK | |
| `user_id` | bigint FK `app_user.id` ON DELETE CASCADE | not null |
| `occurred_at` | timestamptz not null | default `now()` |
| `report_id` | text | the dashboard being read; null from Tableros |
| `duration_ms` | integer not null | default `0`; the audio duration the provider reported |
| `engine` | text not null | `CHECK IN ('parser','model','none')` |
| `intent` | jsonb | the validated intent, or `{}` |
| `outcome` | text not null | `CHECK IN ('applied','ambiguous','refused','error')` |
| `transcript` | text | **null** when `store_transcripts` is off |
| `choices` | jsonb | up to 5 ambiguity choices (`[]` otherwise) |
| `error` | text | the provider/limit code, for `error` |
| `finished_at` | timestamptz | null while in flight (the concurrency check) |

Indexes: `(user_id, occurred_at DESC)` (rate limit, user review), `(occurred_at)` (retention,
concurrency), `(report_id, occurred_at DESC)` (super-user review per dashboard).

Lifecycle: insert with `finished_at = NULL` at the start of a command, update at the end with the
outcome/intent/duration/transcript. A row left open for > 130 s is treated as stale (a crashed
request) and ignored by the concurrency count. Retention deletes rows older than 30 days; the
audit trail is separate and keeps the event (without the transcript).

## Audit kinds (added to `AUDIT_KINDS`)

| Kind | When | Detail (no secrets, no transcript) |
|---|---|---|
| `voice_settings_updated` | the card is saved | changed fields |
| `voice_access_changed` | grant/revoke, bulk by role, self off/on, limits | target, `enabled`, limits |
| `voice_command` | every attempt | dashboard, duration, `parser`/`model`, intent, outcome |
| `voice_transcripts_purged` | the retention job deletes rows | count, days |

The `audit_event.kind` CHECK is rebuilt from what the live database already accepts plus these
four, following the 0059/0060/0062 rule, so it can never narrow and history stays readable.

## Intent (the closed document)

```json
{
  "action": "open|set|filter|unfilter|clear|maximize|close|table|next|previous",
  "dashboard": "<dashboard code or report id, optional>",
  "period": "today|yesterday|last_7_days|mtd|last_month|qtd|ytd|last_12_months|custom",
  "from": "YYYY-MM-DD",
  "to": "YYYY-MM-DD",
  "compare": "none|previous_period|previous_year|same_period_previous_year|custom",
  "compare_from": "YYYY-MM-DD",
  "compare_to": "YYYY-MM-DD",
  "filters": [{"dimension": "<declared dimension id>", "values": ["<spoken phrase>"]}],
  "component": "<component id, optional>"
}
```

Unknown fields are rejected; combinations are constrained in [contracts/intent.md](./contracts/intent.md).
The parser/model produce the raw version; the server returns the *resolved* version (dimension ids
and matched values, component id and title, report path, resolved dates) which is what the browser
applies.

## States of a command (the UI's state machine)

```
idle ──press──▶ listening ──release/20s/silence──▶ transcribing ──200──▶ understood ──6s──▶ idle
                                                        └──4xx/5xx──▶ not_understood ──3s──▶ idle
idle ──disabled──▶ off (no mic: toggle/key/grant/self/desktop/quota/rate/share/widget)
```

The mic is disabled while the report definition is loading and while another command is in flight.
