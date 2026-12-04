# Feature Specification: Voice commands — speak to a dashboard

**Feature Branch**: `069-voice-commands`

**Created**: 2026-12-03

**Status**: Ready for planning — no [NEEDS CLARIFICATION] left (owner brief is explicit; the
remaining choices are recorded under *Decisiones tomadas*)

**Input**: Owner brief of 2026-12-03: managers read Bizview on the phone, and saying «ventas por
marca de diciembre comparado con el mes anterior» is faster than opening Parámetros and Filtros.
The speech provider now offers transcription through its API, so a **push-to-talk command** is
feasible. This is a *viewer command*, not an authoring agent: it only selects among things the
dashboard already offers.

**Builds on**: 045 (the in-app authoring chat is gone and does not come back), 052 (optional AI
key, audit and the "leaves the installation" rule), 053 (one sheet for period/comparison/filters
and the report URL state), 063 (cross-filters are ordinary URL filters), 064 («Ver como tabla» is
`?tabla=<component>`), 056/064 (`?ampliar=<component>`), 068 (the mobile floating-element overlap
check), 059 (mobile first).

**Provider facts verified before coding** (full evidence in [research.md](./research.md)):

- DeepSeek speech to text: `POST https://api.deepseek.com/v1/tools/asr`, one complete file per
  request, no streaming, ≤ 8 MiB and ≤ 120 s, 16-bit PCM WAV or Ogg Opus, response
  `{request_id, text, duration_ms}`, 50 concurrent requests per account, 429 beyond that. Spanish
  (**es**) and English (**en**) are in the documented language list, and both were transcribed
  correctly from a real sample.
- DeepSeek text to speech: `POST https://api.deepseek.com/v1/tools/tts` (REST) and
  `wss://api.deepseek.com/v1/tools/tts` (WebSocket). The documented language list does **not**
  include Spanish; a real Spanish sample was spoken intelligibly anyway, and a round trip through
  ASR returned Spanish words (digits read wrong). Spoken replies therefore use words, not digits,
  and the settings card says the provider does not officially list Spanish for speech synthesis.

**Constitution**: no amendment. Principle VIII is respected (AI off by default, only what the
brief lists leaves the installation, keys never returned), principle II is untouched (voice reads
the same optimized models the dashboard reads), principle I drives the phone-first placement.

---

## Why

The reader already has the dashboard on screen; the friction is the sheet. A short spoken command
sets exactly the same URL state a person would set by hand, so it stays shareable, undoable with
Back, and feeds PDF/CSV without a second path. Voice is a faster hand, never a new door: it cannot
author, download, send, configure or ask free questions.

## Scope (hard limits)

A command may only:

1. open a dashboard the user can already open (by name);
2. set its period (presets and custom ranges) and comparison;
3. add, remove and clear filters / cross-filters (several values, several dimensions);
4. maximize a card and close it;
5. open and close «Ver como tabla»;
6. go to the next / previous card while maximized.

Everything else answers «Eso no lo puedo hacer por voz» and does nothing: downloads, emails,
share links, theme/palette/text size, navigation to administration, project/report/integration/
user/source/settings changes, free questions, authoring.

---

## User Scenarios & Testing *(mandatory)*

### User Story 1 — A manager changes the reading with their voice (Priority: P1)

A granted manager opens `/r/ventas-marca` on a phone. They hold the floating mic and say «ventas
por marca de diciembre comparado con el mes pasado». The mic shows *escuchando* (with a level
meter), then *transcribiendo*, then *entendido*; the transcript chip reads
«“ventas por marca de diciembre comparado con el mes pasado”». The URL becomes
`?period=custom&from=2026-12-01&to=2026-12-31&compare=previous_period`, every card reloads, and a
toast summarises `Diciembre 2026 · vs período anterior` with **Deshacer**. Pressing Deshacer (or
Back) restores the previous reading.

**Why this priority**: it is the whole feature and the reported use case.

**Independent Test**: with a recorded Spanish sample and a fake ASR returning that sentence, hold
the mic on the `ventas-marca` fixture; assert chip, URL, reload and Deshacer.

**Acceptance Scenarios**:

1. **Given** a granted user on a phone, **When** the dashboard loads, **Then** the mic is visible at
   56 px above the bottom bar and does not overlap any card (the 068 geometry check).
2. **Given** the mic, **When** the reader holds it, **Then** recording starts; releasing stops it;
   a tap starts and a second tap stops; 20 s stops it; 2 s of silence stops it.
3. **Given** a finished recording, **Then** the browser uploads it to Bizview only (never the
   provider), the states advance, and the transcript chip stays 6 s.
4. **Given** the transcript of US1, **Then** the intent is built server-side and the URL changes
   atomically (period + comparison), the toast summarises it and Deshacer restores the old URL.
5. **Given** the same command twice, **Then** nothing changes the second time (the selection is
   already applied) and the toast still explains the state.

---

### User Story 2 — Filters, cards and the table by voice (Priority: P1)

The reader says «filtra por reveex y calbos», «solo el vendedor Jesús Castellano», «quita el filtro
de marca», «limpia todo», «amplía clientes por monto», «muéstrame la tabla de productos»,
«siguiente», «cierra». Filters become ordinary URL filters (one value or several per dimension),
the maximized card and table use the existing `?ampliar=` / `?tabla=` state, and every change is
one atomic URL write with a toast and Deshacer.

**Why this priority**: filters and cards are what readers change most; without them voice only sets
dates.

**Independent Test**: for each phrase assert the URL, the chip row and the toast on the fixture;
assert a download/email/theme/authoring phrase is refused and audited.

**Acceptance Scenarios**:

1. **Given** `filtra por reveex y calbos`, **When** both values match `marca` confidently, **Then**
   the URL carries `filter.marca=REVEEX&filter.marca=CALBOS`, one chip and one toast.
2. **Given** `solo el vendedor Jesús Castellano`, **Then** the dimension is resolved from the
   spoken label and the value from the warehouse options of that dimension.
3. **Given** an ambiguous value, **Then** the UI asks «¿Cuál?» with at most 5 chips; choosing one
   applies that value; nothing is applied before choosing.
4. **Given** «quita el filtro de marca», **Then** only that dimension's filter is removed; «limpia
   todo» removes every filter and leaves period and comparison.
5. **Given** «amplía clientes por monto», **Then** the matching component is maximized; «siguiente»
   and «anterior» move between cards of the same layout; «cierra» closes the card/table.
6. **Given** «muéstrame la tabla de productos», **Then** `?tabla=` opens that card's table.
7. **Given** «descarga el PDF», «envíalo por correo», «cambia a tema oscuro» or «crea un tablero»,
   **Then** nothing changes, the reply is «Eso no lo puedo hacer por voz» and the audit event says
   `refused`.

---

### User Story 3 — An administrator grants voice, and it stays bounded (Priority: P1)

Voice is off for the whole installation until the super user enables it in **Administración → IA →
Comandos de voz** and provides the provider key; it is off for every user until an administrator
grants it in that user's page (or a role in bulk). The super user sees who has it and each user's
minutes this month. A granted user may switch it off in Perfil. Three caps apply: installation
minutes per month (default 300), per-user minutes (default 30) and per-user commands (default 300),
plus 10 commands / 5 minutes with a 2-minute cool-down.

**Why this priority**: abuse and privacy; without the grant and caps the feature cannot ship.

**Independent Test**: as superuser enable + grant; as user use commands; assert the mic disappears
when the toggle is off, no key, no grant, self-off, share link, desktop without the desktop switch,
and when either cap is reached; assert 429/cap messages apply nothing.

**Acceptance Scenarios**:

1. **Given** the installation toggle off or no key, **Then** no mic renders anywhere and no audio
   code is loaded.
2. **Given** the toggle and key on but no per-user grant, **Then** no mic renders; the super user
   grants it and the mic appears on the next load.
3. **Given** a role bulk grant, **Then** every active user of that role is granted in one audited
   action.
4. **Given** a granted user, **Then** Perfil shows the switch and switching it off hides the mic
   until they switch it on again (the grant is unchanged).
5. **Given** the per-user minute or command cap, **Then** the mic is disabled with «Alcanzaste tu
   límite de voz de este mes» and no audio is uploaded.
6. **Given** 10 commands in 5 minutes, **Then** the next command is refused with a 2-minute
   cool-down and nothing is applied.
7. **Given** a clip over 20 s or 1 MiB, **Then** it is refused before upload with a clear message.
8. **Given** a provider 429/timeout, **Then** the state is *no entendido*, the message says what
   happened, and nothing is applied.
9. **Given** a share link (`/s/…`), an embedded widget (`/w/…`) or a user without the grant, **Then**
   no mic exists in the DOM.

---

### User Story 4 — What leaves the installation is auditable and small (Priority: P2)

The settings card states exactly what leaves: the audio clip, the transcript, the names catalogue
(only when the parser is not confident) and — only with spoken replies on — the reply sentence.
Never credentials, dimension values, rows or user identities. Every command writes an audit event
(user, dashboard, duration, parser/model, intent, outcome). Transcripts stay 30 days for the super
user to review misrecognitions, then are deleted; storing them can be switched off.

**Why this priority**: constitution VIII; a feature that sends audio and text out must explain
itself.

**Independent Test**: capture the fake provider request and assert no dimension value/row is in it;
assert one audit row per outcome; run the retention purge with an old row.

**Acceptance Scenarios**:

1. **Given** any command, **Then** exactly one audit event records actor, dashboard, duration,
   `parser`/`model`, the validated intent and the outcome.
2. **Given** the model fallback, **Then** the request carries names only (dashboards, presets,
   comparison options, dimension ids/labels, component ids/titles) and the captured body contains
   no warehouse value.
3. **Given** spoken replies off, **Then** no TTS request is made; on, only Bizview's own one-sentence
   template is sent, and the settings card says so.
4. **Given** transcripts stored, **Then** the super user can read the last commands without numbers
   or user identities beyond the account; **Given** storage off, **Then** no transcript is stored.
5. **Given** a transcript older than 30 days, **Then** the retention job deletes it.

---

### User Story 5 — The help and the installation docs explain the feature (Priority: P3)

Ayuda has **Comandos de voz** (ES/EN) with the phrase list and what is refused. `docs/INSTALL.md`
and `docs/es/INSTALL.md` have the settings block, the env variables and what leaves the
installation. `.env.example` lists `VOICE_*`, README names the feature and CHANGELOG has the entry
under Unreleased.

**Why this priority**: an invisible, privacy-relevant feature is worse than no feature.

**Independent Test**: open Ayuda → Comandos de voz in both languages; run the docs parity check;
read the INSTALL block.

**Acceptance Scenarios**:

1. **Given** the help page, **Then** the topic lists opening, period/comparison, filters, cards,
   table, next/previous/close and the refusal sentence.
2. **Given** both INSTALL files, **Then** they document `VOICE_PROVIDER`, `VOICE_API_KEY`,
   `VOICE_BASE_URL`, the card settings, the caps and the data boundary; the parity check passes.

---

### Edge Cases

- Silence or an empty transcript: *no entendido*, nothing applied, 400 ms cost counted? (no: an
  empty ASR answer does not consume quota minutes; the attempt is audited as `error`).
- A command when the report has not loaded yet: the mic is disabled until the definition is
  available.
- A custom range over 3 years is refused (the Parámetros limit).
- A month name in the future resolves to the most recent occurrence not after today.
- «diciembre» on 3 December resolves to the whole month (future days simply have no data), not to
  the three days elapsed.
- A report that does not allow `custom` cannot take a month-name period; the reply explains the
  allowed presets.
- Filter values with accents or case (`rebex` → `REVEEX`, `biologicos forte` → `BIOLÓGICOS FORTE`).
- More than 50 values for one dimension is refused as the sheet does.
- A command that mixes an allowed part with a forbidden one (e.g. «filtra y descarga») is refused as
  a whole: voice never applies half a command.
- The provider returns 429 (50 concurrent / too many requests) or times out: *no entendido*.
- Two commands overlap: the recorder is single-flight; the second press is ignored while busy.
- The installation cap is reached mid-month: every user's mic is disabled, including the super
  user's; the settings card shows the month's total.
- Desktop hidden by default; the super user enables «Mostrar también en escritorio».
- A user rename/role change keeps the grant; a deactivated user has no mic.
- Back after a voice command restores the previous URL because every apply uses `replace: true`
  history semantics like the sheet, and the toast's Deshacer writes the previous state.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Voice MUST be off by default at three levels: installation (`enabled` false), no
  provider key, and per-user grant false. With any level missing, no mic MUST render and no audio
  code or capture MUST be requested.
- **FR-002**: The super user MUST configure it in **Administración → IA → Comandos de voz**:
  toggle, provider (DeepSeek first, through a small adapter interface), key status (key held outside
  the database like the 052 key, never returned), language (`es`/`en`/`auto`), spoken replies
  (default off), monthly installation minutes (default 300) and «Mostrar también en escritorio»
  (default off). Every change MUST be audited.
- **FR-003**: An administrator MUST grant voice per user in **Administración → Usuarios** (and by
  role in bulk), and the super user MUST see each granted user and their minutes/commands this
  month. A granted user MUST be able to switch voice off for themselves in **Perfil**.
- **FR-004**: Per-user limits MUST default to 30 minutes and 300 commands per month, be editable
  per user, and disable that user's mic until the next month with «Alcanzaste tu límite de voz de
  este mes».
- **FR-005**: The mic MUST show on `/r/<id>` and Tableros for granted users on viewports below
  1024 px, and on desktop only when the super user enables it. It MUST be 56 px, bottom-right,
  above the bottom bar, and pass the 068 no-overlap geometry check.
- **FR-006**: Push-to-talk MUST support hold, tap-to-start/tap-to-stop, a 20 s maximum and a 2 s
  silence auto-stop; browser permission MUST be requested on first use only, and a denial MUST show
  a clear state without retrying blindly.
- **FR-007**: Recording MUST prefer Ogg Opus via `MediaRecorder` and fall back to 16 kHz mono
  16-bit PCM WAV encoded in a worker. Audio MUST go browser → Bizview → provider, never browser →
  provider; it MUST be held in memory for the request and discarded, never stored.
- **FR-008**: The UI MUST show *escuchando* (level meter), *transcribiendo*, *entendido* and *no
  entendido*, and the transcript chip for 6 s.
- **FR-009**: The backend MUST normalize the transcript (accents/case, safe command-word variants,
  polite filler) and parse it deterministically first (ES/EN): period words, years, comparison words,
  verbs, dimension names and multiple dimension/value pairs. It MUST call a model only when the
  transcript is anchored in a dashboard control and the parser is not confident.
- **FR-010**: The model fallback MUST be one chat completion with a strict JSON envelope that
  classifies the phrase as `dashboard_command` or `unsupported`, and a catalogue of **names only**
  (dashboard ids/titles, period presets, comparison options, dimension ids/labels, component
  ids/titles). No dimension values, figures or rows may be sent. Arbitrary or mixed speech MUST be
  `unsupported`.
- **FR-011**: The server MUST validate the intent against a closed schema (unknown fields
  rejected) and re-check every field against the report definition, the user's access and the
  action allow-list before answering. The model's output MUST never be trusted.
- **FR-012**: Filter values MUST be matched locally against the distinct values of the report's
  dimensions, scoped to the user's access, accent/case-insensitively with token and phonetic
  similarity. Exact values beat longer prefixes. One confident match applies; several return up to
  5 choices («¿Cuál?»); none returns «No encontré “…” en marcas, productos, clientes ni vendedores»
  (the actual dimension labels). The distinct-option search MUST stay access-scoped and bounded.
- **FR-013**: Applying an intent MUST use the report URL state of 053/063/064 (`period`, `from`,
  `to`, `compare`, `compare_from`, `compare_to`, `filter.<dim>`, `ampliar`, `tabla`), atomically,
  with a toast that summarises the change and a **Deshacer** action restoring the previous URL.
- **FR-014**: The action allow-list MUST be exactly: open, set period/comparison, filter, unfilter,
  clear filters, maximize, close, table, next, previous. Anything else —cooking, jokes, weather,
  downloads, email, authoring, administration, free questions— MUST be refused with «Eso no lo puedo
  hacer por voz» and apply nothing. A command mixing an allowed action with a forbidden request MUST
  be refused as a whole; the model MUST NOT convert an unanchored phrase into an action.
- **FR-015**: Spoken replies MUST be off by default, built by a Bizview template from structured
  facts the dashboard already has (no model), limited to one sentence, and only that sentence may
  be sent to TTS. The settings card MUST say the sentence is sent.
- **FR-016**: Limits MUST be: 10 commands per user per 5 minutes then a 2-minute cool-down; 50
  concurrent commands per installation (provider cap); clips over 20 s or 1 MiB refused before
  upload. Installation and per-user monthly minute caps and the per-user command cap MUST disable
  the mic with distinct messages.
- **FR-017**: Every command MUST write one audit event: user, dashboard, duration, parser or model,
  resulting intent and outcome (`applied`/`ambiguous`/`refused`/`error`). Transcripts MUST be kept
  30 days for the super user and then deleted; storage MUST be switchable off.
- **FR-018**: Share links and embedded widgets MUST have no mic.
- **FR-019**: Help topic **Comandos de voz** (ES/EN) MUST list the phrases and refusals;
  `docs/INSTALL.md` + `docs/es/INSTALL.md` MUST document the settings and what leaves the
  installation; `.env.example` MUST list `VOICE_*`; README and CHANGELOG MUST be updated.
- **FR-020**: The feature MUST work in Spanish and English; language `auto` follows the account's
  locale for replies and accepts both spoken languages. Spanish MUST remain supported even though
  the provider's TTS list omits it: replies fall back to words, and if a provider ever refuses it,
  the reply is skipped while the command still applies.

### Key Entities

- **Voice settings**: singleton installation toggle, provider id, language, spoken replies,
  installation monthly minutes, desktop visibility, transcript storage.
- **Voice grant**: per-user `voice_enabled`, self-off flag, per-user minute/command limits.
- **Voice usage**: per user per month, minutes and commands; the installation total is their sum.
- **Voice command**: one attempt — actor, dashboard, duration, parser/model, intent, outcome,
  optional transcript (30 days), optional choices, error code.
- **Intent**: the closed JSON document `{action, dashboard?, period?, from?, to?, compare?,
  compare_from?, compare_to?, filters?: [{dimension, values[]}], component?}`.
- **Catalogue**: the names-only document sent to the model on the fallback path.
- **Resolved intent**: what the server validated and the frontend can apply (report path, preset or
  range, comparison, dimension ids + matched values, component id + title).

## Success Criteria *(mandatory)*

- **SC-001**: On the fixture, a 5-second Spanish command returns a validated intent and changes the
  dashboard in under 6 seconds end to end (fake ASR excluded: under 3 seconds).
- **SC-002**: At least 55 of the 60 Spanish and 38 of the 40 English test phrases produce the exact
  expected intent without the model.
- **SC-003**: A spoken value that differs by one letter or by accents from a warehouse value
  resolves to it in at least 95 % of the test table; an ambiguous value never applies silently.
- **SC-004**: No captured provider request contains a warehouse value, a row, a credential or a
  user identity; the transcript is the only free text in the parser path.
- **SC-005**: At 360 and 393 px the mic passes the 068 overlap check against cards and the bottom
  bar, and the page is axe-clean.
- **SC-006**: Every disabled state (toggle, key, grant, self-off, desktop, share, widget, quota,
  rate, permission, oversize, provider error) shows a distinct message and applies nothing.
- **SC-007**: 100 % of commands produce exactly one audit row with the four outcomes; a 31-day-old
  transcript is gone after the retention job.

## Decisiones tomadas (modo autónomo)

- [specify] decision — the provider key follows the 052 model: `VOICE_API_KEY` (falling back to
  `AI_API_KEY`) lives in the environment/keyring, never in the database and never in a response; the
  card shows *configured / missing* and names the variable. The rest of the settings are a DB row so
  an administrator can change them without a restart.
- [specify] decision — the provider adapter is one small interface (`transcribe`, `synthesize`) with
  DeepSeek as its first implementation. The card's provider selector only offers adapters that
  exist, so today it reads DeepSeek.
- [specify] decision — a month name means the month's full calendar range (a custom period), not
  `mtd`; on the current month the future days are part of the range and simply have no data.
  Comparison with a named month is a `custom` comparison range.
- [specify] decision — «limpia todo» clears every filter and keeps period/comparison, matching the
  chip row's **Limpiar**; «limpia el período» is not an offered action.
- [specify] decision — the model fallback uses the existing `complete()` provider layer with a
  JSON-schema instruction and strict server-side validation, because the provider layer has no
  function-calling contract today; adding one would widen every provider for one caller. The
  catalogue and validation rules are the ones the brief asks for.
- [specify] decision — spoken replies send a *structured facts* object (metric label, current and
  previous values, change, period, comparison, locale, format) and Bizview builds the sentence.
  That keeps arbitrary text out of the TTS endpoint and lets the server spell numbers in words,
  which the real sample showed is necessary.
- [specify] decision — the transcript is stored only when «Guardar transcripciones» is on (default
  on for the 30-day review the brief asks for); audit rows are always written and never contain the
  transcript.
- [specify] decision — the desktop visibility switch is a super-user installation setting, not a
  per-user preference; a granted user's Perfil switch only turns their own voice off/on.
- [specify] decision — voice limits are computed from `voice_command`/`voice_usage` rows and not
  from a distributed cache: one database is the only state every Uvicorn worker sees, and the
  feature's volumes are small.
- [specify] decision — the ASR/TTS provider is called with the installation's base URL
  (`VOICE_BASE_URL`, default `https://api.deepseek.com`) and a 30 s timeout; audio is read into
  memory, checked (≤ 1 MiB, ≤ 20 s by the browser declaration, magic bytes Ogg/RIFF) and never
  written to disk.

## Assumptions

- The user is signed in; share-link/widget visitors never are, so they never get the mic.
- The provider key is DeepSeek's and the account is within its 50-concurrent and language limits.
- The browser supports `getUserMedia` and either Ogg Opus `MediaRecorder` or Web Audio; a browser
  without either shows *no entendido* rather than a broken recorder.
- The report definition is loaded before the mic is enabled (the mic is disabled while it loads).
- The installation time zone is the one the engine already uses for `today` and periods.
- `frontend/tests/e2e` keeps its fixture shape and the 068 geometry helper; the voice e2e reuses
  both and mocks the ASR/TTS provider at the backend boundary (fake provider + recorded sample).
- The existing rate-limit, audit and i18n mechanisms are the ones extended here; no new framework.
