# Data model — 076 voice analytics

All tables live in the product schema. Migration:
`backend/alembic/versions/0065_analytics_questions.py`
(`down_revision = "0064_structure_jobs"`). It does not alter any Feature 069 table.

## `analytics_settings` (singleton)

| Column | Type | Rules |
|---|---|---|
| `id` | smallint PK | `CHECK (id = 1)` |
| `enabled` | boolean not null | default `false` (off by default) |
| `spoken_replies` | boolean not null | default `false` |
| `monthly_questions` | integer not null | default `300`, `CHECK (BETWEEN 1 AND 100000)` |
| `store_questions` | boolean not null | default `true` |
| `retention_days` | integer not null | default `30`, `CHECK (BETWEEN 1 AND 365)` |
| `updated_at` | timestamptz not null | default `now()` |
| `updated_by` | bigint FK `app_user.id` | |

A missing row is read as the defaults, so an installation that never opens the card is off.

## `app_user` (three columns added)

| Column | Type | Rules |
|---|---|---|
| `analytics_enabled` | boolean not null | default `false` — administrator's grant |
| `analytics_self_disabled` | boolean not null | default `false` — user's own switch |
| `analytics_questions_limit` | integer not null | default `100`, `CHECK (BETWEEN 1 AND 100000)` |

Effective availability requires `analytics_enabled AND NOT analytics_self_disabled` plus the
installation toggle, an active account and a configured ASR provider. A configured model provider
extends paraphrases; deterministic questions work without it.
A deactivated account is unavailable without changing the grant.

## `analytics_usage` (per user, per month)

| Column | Type | Rules |
|---|---|---|
| `user_id` | bigint FK `app_user.id` ON DELETE CASCADE | part of PK |
| `month_start` | date not null | first day of the installation month; part of PK |
| `questions` | integer not null | default `0`, `CHECK (questions >= 0)` |
| `prompt_tokens` | integer not null | default `0`, `CHECK (prompt_tokens >= 0)` |
| `completion_tokens` | integer not null | default `0`, `CHECK (completion_tokens >= 0)` |
| `cooldown_until` | timestamptz | set by the 10/5-minute rule |
| `updated_at` | timestamptz not null | default `now()` |

`month_start` follows the installation time zone's calendar month, the same convention as
`voice_usage`. Installation usage is `SUM(questions) WHERE month_start = month`.

## `analytics_attempt` (one row per submitted attempt)

| Column | Type | Rules |
|---|---|---|
| `id` | bigint identity PK | |
| `user_id` | bigint FK `app_user.id` ON DELETE CASCADE | not null |
| `occurred_at` | timestamptz not null | default `now()` |
| `finished_at` | timestamptz | null while in flight; stale after 130 s |
| `report_id` | text | nullable for a status/preflight denial |
| `question` | text | nullable when storage is off; max 2 000 chars |
| `scope` | jsonb not null | validated scope: report, selection, filters, labels, data version |
| `query` | jsonb not null | validated `AnalyticsQuery`, or `{}` for refusal/error |
| `answer` | jsonb not null | bounded answer/evidence, or `{}` for refusal/error |
| `outcome` | text not null | `CHECK IN ('answered','clarification','refused','error')` |
| `engine` | text not null | `CHECK IN ('parser','model','none')` |
| `duration_ms` | integer not null | default `0`, `CHECK (duration_ms >= 0)` |
| `error` | text | stable machine code for `error`/`refused` |
| `choices` | jsonb not null | up to 3 clarification choices, default `'[]'` |

Indexes:

- `(user_id, occurred_at DESC)` — user review and rate limit;
- `(occurred_at)` — retention and concurrency;
- `(report_id, occurred_at DESC)` — super-user review per report.

Lifecycle:

1. insert with `finished_at = NULL` and `outcome = 'error'` at the start of an authenticated
   attempt;
2. update once at the terminal state;
3. a row older than 130 s with `finished_at IS NULL` is stale and ignored by concurrency;
4. retention deletes rows older than `analytics_settings.retention_days`; the audit event remains.

## Audit kinds added to `AUDIT_KINDS`

| Kind | When | Detail (no question, no facts, no values) |
|---|---|---|
| `analytics_settings_updated` | card saved | changed field names |
| `analytics_access_changed` | grant/revoke/bulk/self/limits | target, enabled, limits, count |
| `analytics_question` | every authenticated attempt | report, duration, engine, kind, outcome, scope labels, error code |
| `analytics_questions_purged` | retention or admin purge | count, days |

The migration rebuilds the `audit_event.kind` CHECK from the live constraint plus these four,
following the 0059/0060/0062/0063 rule: it never narrows and historical rows stay readable.

## Answer/state entities

### `AnalyticsQuery` (closed document)

```jsonc
{
  "kind": "total | average | ranking | comparison | trend | summary | recommendation",
  "metric": "declared metric id",
  "dimension": "declared dimension id | null",
  "direction": "top | bottom",
  "limit": 5,
  "period": "preset | custom | null",
  "from": "YYYY-MM-DD | null",
  "to": "YYYY-MM-DD | null",
  "compare": "mode | null",
  "compare_from": "YYYY-MM-DD | null",
  "compare_to": "YYYY-MM-DD | null",
  "filters": [{"dimension": "id", "values": ["..."]}]
}
```

`extra="forbid"`; unknown metric/dimension/period/compare is rejected; the query is a candidate,
not an executable document.

### Attempt states

```text
idle ──ask──▶ recording ──▶ transcribing ──▶ answered
                                      ├──▶ clarification
                                      ├──▶ refused
                                      └──▶ error
idle ──disabled/no-grant/self-off/cap──▶ off (no request; status reason)
```

The server outcome and the UI state are the same closed four values; `off` is a client rendering
decision derived from `GET /api/analytics/status`.

## Relationships

- `analytics_attempt.user_id` → `app_user.id` (cascade; user deletion removes attempts).
- `analytics_usage.user_id` → `app_user.id` (cascade).
- No attempt stores a source connection, credential, row or user identity.
- `scope.report.id` is a reference to the report artifact, not a database FK: report versions are
  immutable and their ids are stable; an answer always carries the report id/title it used.
