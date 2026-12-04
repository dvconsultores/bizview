# Prompt — 069 voice commands: carry to main and harden to the 2026-12-04 brief

Copy everything below the line into the coding agent.

---

You are working on the BizView repository. Feature **069-voice-commands** is implemented and
committed as `0eefb72` (`fix voice commands`) on branch `065-dashboard-embed-widget`; `main`
(`eb11de3`) does **not** contain it. The branch is 12 commits and 341 files ahead of `main`, so do
not merge it blindly: first make the 069 commit reach the branch you are asked to work on, and say
which branch you are on before changing anything.

Read `.specify/memory/constitution.md` (VIII, II, mobile first),
`specs/045-remove-authoring-agent/spec.md`, `specs/052-source-structure-chat/spec.md`,
`specs/053-parameters-sheet/spec.md`, `specs/063-cross-filter/spec.md`,
`specs/064-view-as-table/spec.md`, `specs/069-voice-commands/spec.md` and
`specs/069-voice-commands/run-report.md`, plus the current implementation in
`backend/app/voice/` and `frontend/src/voice/`.

The existing implementation already covers: DeepSeek ASR/TTS, the ES/EN parser, the closed intent
schema, local value matching, the URL application with Deshacer, the per-user grant, the caps,
rate limits, the 56 px mic, the settings/card, help and INSTALL docs. Do not rewrite those parts.
**Do not ask the user questions.**

## 1. Disclosure and consent (new requirement)

- Add the owner's disclosure text to the settings card (Administración → IA → Comandos de voz):
  the audio is sent to the provider and therefore contains whatever is said aloud, including a
  spoken brand, customer or seller name; the transcript may be sent with the names catalogue when
  the model fallback is used; the reply sentence is sent only when spoken replies are on. Show the
  provider's name and region and a checkbox **«Entiendo qué se envía»**.
- Turning the installation toggle on MUST be refused (server-side, not only in the UI) until the
  super user has ticked that checkbox. Store the acknowledgement (who/when) in
  `voice_settings`; audit it. Turning it off and on again does not silently reuse an old
  acknowledgement if the disclosure text/version changed.
- Add a **first-use notice per user**: the first time a granted user opens a dashboard with the
  mic, show «Tu voz se envía a <proveedor> para convertirla en texto; no digas datos que no
  quieras enviar» with **Aceptar** / **No usar voz**. Store the choice per user, audit both
  choices, and hide the mic for a user who declined until they accept (Perfil must offer the
  choice again).
- Add the corresponding strings to `es.ts`/`en.ts` and the backend `es.py`/`en.py`; add migration
  columns (do not edit the already-pushed `0063_voice_commands.py`; add `0064_…`).

## 2. Retention must flip

The committed implementation stores transcripts **on by default for 30 days**. The current brief
requires:

- transcripts **off by default**;
- when the super user enables review, retain **7 days** maximum;
- visible only to the super user, deleted daily (worker/CLI job), excluded from backup/export
  paths that carry audit data;
- no transcript in the audit event (the intent remains; the free text does not).

Change the default in the model + a migration for existing rows, change the purge window to 7
days, update the settings copy, docs, tests and the run report. A user who never enables review
must leave no transcript in the database.

## 3. Server-side duration and timeout

- Measure the clip's decoded duration **on the server before calling the provider**: WAV from its
  header, Ogg Opus from the last granule position (write a small parser) — do not trust the
  browser's `X-Voice-Duration-Ms`. A forged short header on a 25 s clip must be refused.
- Keep the 1 MiB / 20 s ceilings; the provider timeout becomes **15 s** (`VOICE_TIMEOUT_SECONDS`),
  still overridable.
- Add the missing tests: wrong content type, 2 MiB body, 25 s clip with a forged short header,
  no session, ungranted user, over-quota user — assert the fake provider is never called.

## 4. Low confidence and destructive actions

- Carry a confidence from the parser/model and from the value matcher to the browser. Below the
  threshold, do not apply: show «¿Quisiste decir …?» with the interpreted command and
  **Aplicar** / **Cancelar**. This is additional to the existing «¿Cuál?» chips for ambiguous
  values.
- Destructive-looking results (clearing all filters, opening another dashboard) keep Deshacer for
  **8 s**; ordinary changes keep the existing shorter toast.

## 5. Browser policy and access

- Check today's `Permissions-Policy`; add `microphone=(self)` for the app origin (never to share
  links, embeds or sign-in) and confirm HTTPS-only.
- The ambiguity chips must be scoped to the user's access; add a test with a fixture where the
  user cannot see another customer/seller.
- Cache distinct values per dimension with a trigram index so matching against 5,000 products
  answers in under 150 ms; add a test or a measurement.

## 6. Test and docs closure

- Keep the 60 ES + 40 EN parser table, the fake-provider capture proving no dimension values leave
  the installation, and the e2e. The e2e must use a recorded **Ogg** sample (the committed one is
  WAV) with the fake ASR: hold → chip → URL → toast → Deshacer; mic absent when disabled, without
  key, on a share link, without grant, on desktop and after a declined notice; quota blocks; a
  download/email/theme command is refused and audited.
- Update `specs/069-voice-commands/spec.md`, `research.md`, `data-model.md`, `contracts/`,
  `run-report.md`, `docs/INSTALL.md` + `docs/es/`, the help topic, README and CHANGELOG.
- Run the feature suites, frontend Vitest, build, Playwright voice spec, `scripts/gates/all.sh`
  and docs parity. Report exactly what passed and what could not run.

**Hard limits stay**: no authoring, no downloads/email/theme/administration, no free questions; the
model sees names only and never values or rows; the key never reaches the browser; Spanish ASR
stays supported; no constitution change.
