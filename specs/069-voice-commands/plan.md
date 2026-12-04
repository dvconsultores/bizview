# Implementation Plan: Voice commands — speak to a dashboard

**Branch**: `069-voice-commands` | **Date**: 2026-12-03 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/069-voice-commands/spec.md`, owner brief of
2026-12-03, and the provider verification in [research.md](./research.md).

## Summary

Add an optional push-to-talk command surface to dashboards. The browser records ≤ 20 s (Ogg Opus
when the engine has it, otherwise 16 kHz mono WAV encoded in a worker), uploads the clip to Bizview,
and Bizview calls DeepSeek ASR. The backend parses the transcript deterministically first; only when
the parser is not confident does it make one chat completion with a names-only catalogue. The
resulting intent is validated server-side against a closed schema, the report definition and the
user's access; spoken filter values are matched locally against the warehouse's distinct filter
options. The browser applies the validated intent through the existing report URL state, atomically,
with a toast and **Deshacer**. Voice can only change the *view*: open a dashboard, set period and
comparison, filter/unfilter/clear, maximize/close, open the table, next/previous. Everything else is
refused. It is off by default at the installation, provider-key and per-user levels, with three
minute/command caps, a rate limit, a 50-concurrent provider ceiling, audit and 30-day transcripts.

## Technical Context

**Language/Version**: Python 3.13 / FastAPI / SQLAlchemy / Alembic (backend); TypeScript 5.9 /
React 19 / Vite 8 / Tailwind 3.4 (frontend).

**Primary Dependencies**: `httpx` (already used by the AI provider layer), `pydantic` v2 (closed
intent schema), `MediaRecorder`, Web Audio, a small Worker (no new npm dependency), existing
`reports.filter_values`/`engine.filter_options`, existing `get_provider()` for the model fallback.

**Storage**: PostgreSQL — one singleton settings row, four columns on `app_user`, a monthly usage
row and a command/transcript row. Audio is never stored: the upload lives in memory for the request.

**Testing**: pytest (parser table 60 ES + 40 EN, matcher, schema, reply, limits, fake provider
request capture, API), Vitest (URL application, WAV encoder, visibility rules, toast), Playwright
(recorded sample + fake ASR; mic absent everywhere it must be; 360/393 geometry; axe).

**Target Platform**: mobile web browsers (phones/tablets < 1024 px) and desktop behind the
super user's switch; the provider is reached only from the backend.

**Project Type**: the existing web application (React frontend + FastAPI backend + worker).

**Performance Goals**: command → applied in under 6 s with the real provider (spec SC-001); the ASR
request is ≤ 20 s of audio and ≤ 1 MiB; parser path < 50 ms; the value matcher reuses the report's
filter options and stops at the first dimension that yields a confident match, bounded at 8
dimensions × 200 options.

**Constraints**: off by default; no wake word, no always-on microphone; no audio or transcript
stored outside the DB's 30-day transcript (switchable off); no new URL contract; no authoring; no
downloads/email/theme; Spanish ASR mandatory; TTS numbers spelled in words; key never returned.

**Scale/Scope**: one installation, ≤ 50 concurrent provider requests, 300 min/month installation
default, 30 min/300 commands per user default, 10 commands/5 min per user.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle / gate | Verdict | Evidence |
|---|---|---|
| I. Mobile-First, Always | **Pass** | The mic is designed at 360 px first, 56 px, above the bottom bar, and reuses the 068 no-overlap geometry check; the desktop switch is the enhancement. |
| II. Backend as ETL, Direct Reads by Exception | **Pass** | Voice reads the same optimized models as the dashboard via the existing engine/filter-options path; no origin query and no new data path. |
| III. Source of Truth Is External | **Pass** | No source/schema/credential change; no origin write. |
| IV. Separated Concerns by Folder | **Pass** | Backend in `backend/app/voice/` + `backend/app/api/voice.py`; frontend in `frontend/src/voice/` + `components/voice/`; tests in the existing folders. |
| V. Fixed Technology Stack | **Pass** | FastAPI/SQLAlchemy/Alembic and React/Tailwind/Vitest/Playwright only; no new dependency. |
| VIII. AI Is Optional and Private | **Pass** | Off by default at three levels; keys outside the DB and never returned; the only outbound items are the audio, transcript, names-only catalogue and optional reply sentence; each is documented in the card and INSTALL; no authoring. |
| IX. Spec-Driven Reporting | **Pass** | Nothing is authored; voice selects among declared periods/comparisons/dimensions/components only. |
| Credentials encrypted, write-only | **Pass** | `VOICE_API_KEY` is a `SecretStr` from the environment (the 052 model); the DB holds only toggles and limits. |
| Docs/help bilingual + parity | **Pass planned** | Help topic ES/EN, INSTALL.md + docs/es/INSTALL.md, gates keep parity. |
| License / source link | **Pass** | No new page outside the existing chrome. |

No violations; no Complexity Tracking entry.

## Project Structure

### Documentation (this feature)

```text
specs/069-voice-commands/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── voice-api.md
│   └── intent.md
├── checklists/requirements.md
└── tasks.md
```

### Source Code (repository root)

```text
backend/
├── alembic/versions/0063_voice_commands.py       # tables + app_user columns + audit kinds
├── app/
│   ├── voice/
│   │   ├── __init__.py
│   │   ├── settings.py      # singleton row + per-user grant/limits + usage helpers
│   │   ├── provider.py      # VoiceProvider protocol, DeepSeek ASR/TTS, Fake, errors
│   │   ├── parser.py        # deterministic ES/EN intent parser (pure)
│   │   ├── matcher.py       # accent/token/phonetic value matcher (pure)
│   │   ├── schema.py        # closed intent schema + server validation (pure)
│   │   ├── catalogue.py     # names-only catalogue for the model fallback
│   │   ├── model.py         # one JSON completion through get_provider()
│   │   ├── reply.py         # one-sentence template + number words (pure)
│   │   ├── audio.py         # magic bytes / size / duration checks (pure)
│   │   ├── limits.py        # caps, rate limit and live-concurrency rules (pure)
│   │   ├── audit.py         # the voice_command row + audit event
│   │   └── service.py       # transcribe → parse/model → validate → resolve → audit
│   ├── api/voice.py         # /api/voice/* and /api/admin/voice/*
│   ├── api/admin.py         # user page: grant + limits (PATCH /users/{id}/voice)
│   ├── api/me.py            # self off/on
│   ├── api/reports.py       # public report_context() reused by voice
│   ├── api/schemas.py       # VoiceAccessIn / VoiceSettingsIn / VoiceSelfIn
│   ├── config.py            # VOICE_* settings
│   ├── models.py            # VoiceSettings, VoiceUsage, VoiceCommand + AUDIT_KINDS
│   ├── i18n/{es,en}.py      # voice.* messages
│   └── worker.py / cli.py   # retention job
└── tests/
    ├── test_voice_parser.py        # 60 ES + 40 EN table
    ├── test_voice_matcher.py
    ├── test_voice_schema.py
    ├── test_voice_reply.py
    ├── test_voice_limits.py
    ├── test_voice_api.py           # settings/grant/quota/limits/audit/retention
    └── test_voice_model_fallback.py# fake provider, captured request, refusals

frontend/
├── src/
│   ├── api/voice.ts
│   ├── voice/
│   │   ├── types.ts
│   │   ├── applyIntent.ts        # validated intent → ReportSelection + URL keys
│   │   ├── recorder.ts           # Ogg MediaRecorder / WAV Web Audio path
│   │   ├── wav.worker.ts         # 16 kHz mono 16-bit WAV encoder
│   │   ├── summary.ts            # toast sentence + undo state
│   │   └── useVoice.ts           # status, states, capture, upload, apply
│   ├── components/voice/
│   │   ├── VoiceButton.tsx       # 56 px floating mic + level meter
│   │   ├── VoiceChip.tsx         # transcript / understood / not-understood chip
│   │   └── VoiceChoices.tsx      # «¿Cuál?» chips
│   ├── components/Toast.tsx      # optional action («Deshacer»)
│   ├── pages/ReportView.tsx      # mount + apply/undo through the existing state
│   ├── pages/Dashboards.tsx      # mic that only opens a dashboard
│   ├── pages/Profile.tsx         # self off/on
│   ├── pages/admin/AI.tsx        # «Comandos de voz» card
│   ├── pages/admin/UserDetail.tsx# grant + per-user limits + minutes
│   └── i18n/{es,en}.ts
└── tests/
    ├── unit/voice-apply.test.ts
    ├── unit/voice-wav.test.ts
    ├── unit/voice-visibility.test.tsx
    └── e2e/voice.spec.ts

backend/app/guide/{index.yaml,es/comandos-de-voz.md,en/comandos-de-voz.md}
docs/INSTALL.md, docs/es/INSTALL.md
.env.example, README.md, README.es.md, CHANGELOG.md
```

**Structure Decision**: keep the existing web-application layout. The backend gains one package and
one router; the frontend one folder + one component folder, both mirroring existing conventions
(`components/report/`, `lib/`). The intent/URL application is a pure module so it is unit-testable
without a browser.

## Phase 0 — Research (complete)

See [research.md](./research.md): R1 ASR verified (Spanish/English + real sample), R2 TTS verified
(official list omits Spanish; real sample works; digits must be words), R3 key placement, R4 URL
state, R5 parser/model split, R6 local matching, R7 persistence/limits, R8 capture, R9 replies,
R10 tests, R11 data boundary.

## Phase 1 — Design

- [data-model.md](./data-model.md): tables, columns, constraints, lifecycle.
- [contracts/intent.md](./contracts/intent.md): the closed intent schema, catalogue and validation
  rules.
- [contracts/voice-api.md](./contracts/voice-api.md): `/api/voice/*`, `/api/admin/voice/*`,
  `/api/me/voice`, request/response shapes and error codes.
- [quickstart.md](./quickstart.md): run the feature locally with a real key and with the fake
  provider.

## Phase 2 — Tasks

See [tasks.md](./tasks.md), ordered by the six user stories with the tests first.

## Complexity Tracking

No constitution violations. No entry.
