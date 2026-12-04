# Tasks — 069 voice commands

**Input**: [plan.md](./plan.md) · [spec.md](./spec.md) · [research.md](./research.md) ·
[data-model.md](./data-model.md) · [contracts/](./contracts/)

**Format**: `- [X] [ID] [P?] [Story] Description with exact path`

Tests are requested by the brief, so each story's parser/matcher/API tests come before the UI that
depends on them.

## Phase 1 — Setup

- [X] T001 Record the feature pointer and the requirements checklist (`specs/069-voice-commands/`,
      `.specify/feature.json`)
- [X] T002 Record the provider verification (ASR/TTS URLs, limits, languages, real samples) in
      `specs/069-voice-commands/research.md` R1–R2
- [X] T003 Add `VOICE_*` settings and the effective-key/available properties to
      `backend/app/config.py`; `fake` only with `BIZVIEW_TEST_HOOKS=1`

## Phase 2 — Foundational (backend)

- [X] T004 [P] Add `VoiceSettings`, `VoiceUsage`, `VoiceCommand` and the four `app_user` columns to
      `backend/app/models.py`; add the four audit kinds to `AUDIT_KINDS`
- [X] T005 Add `backend/alembic/versions/0063_voice_commands.py` (tables, columns, CHECKs, indexes,
      audit-kind constraint rebuilt from the live one)
- [X] T006 [P] `backend/app/voice/schema.py`: closed intent model (`extra="forbid"`), combination
      rules, `ResolvedIntent`/`Choice` dataclasses
- [X] T007 [P] `backend/app/voice/audio.py`: Ogg/RIFF magic bytes, ≤ 1 MiB, declared ≤ 20 s
- [X] T008 [P] `backend/app/voice/limits.py`: monthly caps, 10/5 min + 2 min cool-down, live
      concurrency (50)
- [X] T009 [P] `backend/app/voice/provider.py`: `VoiceProvider` protocol, DeepSeek ASR/TTS over
      `httpx`, fake provider, error mapping
- [X] T010 [P] `backend/app/voice/settings.py`: singleton read/defaults/write, per-user grant,
      usage read/update, month key in the installation time zone
- [X] T011 [P] `backend/app/voice/audit.py`: one `voice_command` row + one audit event per attempt
- [X] T012 Add `voice.*` messages to `backend/app/i18n/{es,en}.py`
- [X] T013 Expose `report_context()` from `backend/app/api/reports.py` for the voice service

## Phase 3 — US1 (P1): a manager changes the reading with their voice

**Goal**: push-to-talk on a dashboard changes period/comparison atomically, with chip, toast and
Deshacer.

### Tests

- [X] T014 [P] [US1] `backend/tests/test_voice_parser.py`: the 60 Spanish phrases (fixed today
      2026-12-03, `America/Bogota`) → expected intents
- [X] T015 [P] [US1] `backend/tests/test_voice_parser.py`: the 40 English phrases → expected intents
- [X] T016 [P] [US1] `frontend/tests/unit/voice-apply.test.ts`: intent → `ReportSelection` + URL keys
      (`period`, `from`, `to`, `compare`, `compare_from`, `compare_to`)

### Implementation

- [X] T017 [US1] `backend/app/voice/parser.py`: date/period/comparison/verb lexicons (ES/EN), month
      ranges, "del 1 al 15 de noviembre", confidence and forbidden-verb refusal
- [X] T018 [US1] `backend/app/voice/catalogue.py` + `model.py`: names-only catalogue and one JSON
      completion through `get_provider()`
- [X] T019 [US1] `backend/app/voice/service.py`: audio → provider ASR → parser/model → schema →
      validation → resolved intent → audit; quota and rate-limit checks before ASR
- [X] T020 [US1] `backend/app/api/voice.py`: `GET /api/voice/status`, `POST /api/voice/command`;
      register the router in `backend/app/main.py`
- [X] T021 [US1] `frontend/src/api/voice.ts` + `frontend/src/voice/types.ts`: status/command types
- [X] T022 [US1] `frontend/src/voice/recorder.ts` + `wav.worker.ts`: Ogg Opus `MediaRecorder` or
      16 kHz mono WAV through Web Audio; 20 s, 2 s silence, RMS level
- [X] T023 [US1] `frontend/src/voice/applyIntent.ts` + `summary.ts`: atomic URL application,
      toast summary, undo snapshot
- [X] T024 [US1] `frontend/src/voice/useVoice.ts`: status, permission, states, upload, apply
- [X] T025 [US1] `frontend/src/components/voice/VoiceButton.tsx` + `VoiceChip.tsx`: 56 px floating
      mic, level meter, states, transcript chip 6 s
- [X] T026 [US1] `frontend/src/components/Toast.tsx`: optional action («Deshacer») with its callback
- [X] T027 [US1] `frontend/src/pages/ReportView.tsx`: mount the mic for granted users, apply the
      resolved intent through `params`, undo restores the snapshot
- [X] T028 [US1] `frontend/src/i18n/{es,en}.ts`: `voice` catalogue (states, chips, toast, errors)

## Phase 4 — US2 (P1): filters, cards and the table by voice

**Goal**: the eight example phrases plus refusals.

### Tests

- [X] T029 [P] [US2] `backend/tests/test_voice_matcher.py`: reveex/rebex/«biológicos forte»/ambiguous
- [X] T030 [P] [US2] `backend/tests/test_voice_schema.py`: unknown field/action/dimension/dashboard
      rejected; forbidden action refused
- [X] T031 [P] [US2] `frontend/tests/unit/voice-apply.test.ts`: filter/unfilter/clear/maximize/
      table/next/previous/close URL state

### Implementation

- [X] T032 [US2] `backend/app/voice/matcher.py`: folding, token containment, SequenceMatcher +
      phonetic key, confidence, choices
- [X] T033 [US2] `backend/app/voice/service.py`: dimension/label/component resolution against the
      definition, value matching against `engine.filter_options`, refusal messages
- [X] T034 [US2] `frontend/src/components/voice/VoiceChoices.tsx`: «¿Cuál?» chips (≤ 5), apply on
      choice
- [X] T035 [US2] `frontend/src/pages/ReportView.tsx`: maximize/close/table/next/previous through the
      existing `?ampliar=`/`?tabla=` setters; multi-part atomic apply

## Phase 5 — US3 (P1): grant, self-off and the caps

- [X] T036 [P] [US3] `frontend/tests/unit/voice-visibility.test.tsx`: visibility by toggle/key/grant/
      self/desktop/share/widget/loading
- [X] T037 [P] [US3] `backend/tests/test_voice_limits.py`: installation cap, user caps, 10/5 min,
      cooldown, 50 concurrent, oversize/20 s
- [X] T038 [US3] `backend/tests/test_voice_api.py`: grant, bulk role, self-off, limits, status,
      share-link absence, audit, retention
- [X] T039 [US3] `backend/app/api/admin.py` user page: `voice` in `GET /users/{id}`,
      `PATCH /users/{id}/voice`
- [X] T040 [US3] `backend/app/api/voice.py`: admin settings/users/grant/transcripts endpoints;
      `PATCH /api/me/voice`
- [X] T041 [US3] `frontend/src/pages/admin/AI.tsx`: «Comandos de voz» card (toggle, provider, key
      status, language, replies, minutes, desktop, transcripts; data-boundary note)
- [X] T042 [US3] `frontend/src/pages/admin/UserDetail.tsx`: grant switch, minute/command limits,
      this month's usage for the super user
- [X] T043 [US3] `frontend/src/pages/Profile.tsx`: the user's own off/on switch
- [X] T044 [US3] `backend/app/worker.py` + `backend/app/cli.py`: 30-day transcript retention job
- [X] T045 [US3] `frontend/src/pages/Dashboards.tsx`: mic that only opens a dashboard by name
- [X] T046 [US3] `frontend/src/voice/useVoice.ts`: viewport rule (< 1024 px or desktop switch), no
      mic on `/s/` and `/w/`

## Phase 6 — US4 (P2): privacy, model fallback and audit

- [X] T047 [P] [US4] `backend/tests/test_voice_model_fallback.py`: fake provider schema/refusals;
      captured request contains no dimension value/row
- [X] T048 [P] [US4] `backend/tests/test_voice_reply.py`: one-sentence template, number words,
      no TTS when replies off
- [X] T049 [US4] `backend/app/voice/reply.py` + `POST /api/voice/speak`
- [X] T050 [US4] `backend/app/voice/service.py`: audit every outcome, transcript storage switch,
      transcript deletion endpoint
- [X] T051 [US4] `frontend/src/voice/useVoice.ts`: after a successful applied command with replies
      on, post the first KPI facts and play the returned WAV

## Phase 7 — US5 (P3): help and installation docs

- [X] T052 [US5] `backend/app/guide/index.yaml` + `es/comandos-de-voz.md` +
      `en/comandos-de-voz.md`
- [X] T053 [US5] `docs/INSTALL.md` + `docs/es/INSTALL.md`: settings, env, caps, data boundary
- [X] T054 [US5] `.env.example`, `README.md`, `README.es.md`, `CHANGELOG.md` (Unreleased)

## Phase 8 — Polish and gates

- [X] T055 [P] `frontend/tests/e2e/voice.spec.ts`: recorded sample + fake ASR; hold → chip → URL →
      toast → Deshacer; mic absent states; quota/refusal/audit; 360/393 overlap + axe
- [X] T056 Run `backend/.venv/bin/python -m pytest` (voice suites), `npx vitest run`,
      `npm run build`, docs parity, and fix failures
- [X] T057 Update `specs/069-voice-commands/run-report.md` with what was run and what was not
