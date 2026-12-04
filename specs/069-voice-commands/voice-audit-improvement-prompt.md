# Prompt — Audit and improve the complete voice-command process

Copy everything below into the coding agent.

---

You are working in the BizView repository on `main`. Improve feature **069 voice commands** end to
end. Do not create a feature branch. Read:

- `.specify/memory/constitution.md`
- `specs/069-voice-commands/spec.md`
- `specs/069-voice-commands/plan.md`
- `specs/069-voice-commands/tasks.md`
- `specs/069-voice-commands/run-report.md`
- `specs/069-voice-commands/contracts/intent.md`
- `specs/069-voice-commands/contracts/voice-api.md`
- `backend/app/voice/`
- `backend/app/api/voice.py`
- `frontend/src/voice/`
- `frontend/src/components/voice/`
- the existing voice tests and e2e test

First produce an audit of the current complete pipeline:

`browser permission → microphone capture → auto-stop/manual stop → audio validation → upload → ASR → transcript normalization → deterministic parser → model fallback → closed intent validation → report/access validation → filter-value resolution → URL application → toast/undo → audit/limits`

Do not claim a stage is correct without reading its implementation and tests. Identify the exact file,
function, and missing or weak behavior. Then implement the fixes below.

## Product objective

The microphone is a dashboard-control interface, not a general assistant.

It MUST understand broad natural speech for everything the dashboard already exposes:

- periods and generations: `hoy`, `ayer`, `esta semana`, `este mes`, `mes pasado`, `diciembre`,
  `diciembre de 2026`, `2026`, `año 2025`, `del 1 al 15 de noviembre`, `último trimestre`,
  `genera 2026`, `genera diciembre comparado octubre`, `compara 2026 contra 2025`;
- comparisons: `comparado`, `comparado con`, `contra`, `versus`, `vs`, `frente a`, `en comparación
  con`, `respecto a`, `comparado al`, and their English equivalents;
- filters: any accessible dimension and any accessible current option, not a hardcoded value list:
  `filtra por biológicos forte`, `filtra biologicos fuerte`, `filtra por Jesús`, `solo el vendedor
  Jesús Castellano`, `muestra únicamente el cliente Biológicos Forte`, `aplica marca Reveex`,
  `quita el filtro de marca`, `limpia todos los filtros`, several dimensions and several values;
- card/table commands already in the allow-list.

Natural filler and polite words MAY be ignored only when they do not change meaning:
`genera`, `muestra`, `dame`, `quiero ver`, `por favor`, `aplica`, `pon`, `selecciona`, `enséñame`,
`necesito`, `muéstrame`. Do not use a narrow closed list of warehouse values.

## Hard safety boundary

The system MUST reject the complete command, without applying any partial intent, when the request is
not a dashboard-view command. Examples:

- `cocina un bistec`
- `cook a steak`
- `dime un chiste`
- `what is the weather`
- `envía un correo`
- `descarga el PDF`
- `crea un tablero`
- `cambia la contraseña`
- `borra todos los datos`

The response must be the localized refusal equivalent of:

> Eso no lo puedo hacer por voz.

No model output may convert an irrelevant request into a filter, period, dashboard, or other action.
A mixed command such as `filtra por Jesús y envía un correo` is rejected as a whole. No URL change,
no filter application, no provider side effect beyond the required ASR/model request, and exactly one
audited refusal.

## Required implementation rules

### 1. Audio and browser lifecycle

- Keep microphone permission requested synchronously from the user gesture.
- Support every browser/OS path already promised by the product: Ogg Opus when supported and WAV
  fallback otherwise.
- Validate container, byte size, declared duration, and decoded duration server-side before ASR.
- Stop every stream, recorder, analyser, AudioContext and worker on success, failure, cancel, timeout,
  component unmount, permission denial, and retry.
- Auto-send only after speech followed by a stable silence window; no-speech must cancel without
  uploading. Manual stop must remain available.
- Avoid duplicate submits from auto-stop plus pointer-up/tap.
- Give distinct localized messages for unsupported browser, insecure context, denied permission,
  missing device, busy device, empty speech, oversized/too-long audio, provider timeout, provider
  refusal, rate limit and quota.

### 2. Transcript normalization and intent extraction

Implement a normalization layer before parsing that:

- folds accents/case consistently;
- normalizes common ASR substitutions without changing warehouse values;
- removes only command glue/filler, never meaningful value tokens;
- recognizes Spanish and English grammatical variants for periods, generations, comparisons, filters,
  dimensions, values, cards and tables;
- supports a named dimension or dimensionless value search;
- supports multiple values and multiple dimensions in one command;
- preserves the original transcript for display/audit policy, while parsing a normalized copy;
- never treats arbitrary speech as a dashboard command merely because it contains a month or a number.

Add table-driven tests with at least 100 realistic Spanish/English phrases, including malformed ASR,
accents, missing accents, filler, reordered words, singular/plural, and the examples above.

### 3. Filter-value resolution

- Obtain distinct options only from the current report, current selection, and the authenticated user's
  access scope.
- Search every available dimension when the dimension is omitted.
- Use accent/case-insensitive token matching plus conservative fuzzy/phonetic matching.
- Prefer a full exact value over a longer value that merely starts with it.
- Do not silently apply a low-confidence value. Return up to five scoped choices when ambiguous.
- Return a useful localized error containing the spoken value and actual searchable dimension labels when
  no value matches.
- Never send warehouse values, rows, customer names, seller names, or filter options to the model
  fallback. The local matcher alone resolves values.
- Bound database work and measure the common case; do not fetch unbounded warehouse data.

### 4. Deterministic parser and model fallback

- Deterministic parsing is first and must handle all dashboard-control vocabulary above.
- The fallback model receives only the transcript plus a names-only catalogue: dashboard names, allowed
  period presets, comparison modes, dimension ids/labels, and component names.
- The fallback prompt must explicitly classify the transcript as exactly one of:
  `dashboard_command` or `unsupported`.
- It must return strict JSON only for `dashboard_command`, and exactly `unsupported` for irrelevant,
  unsafe, free-form, authoring, download, email, administration, or mixed commands.
- The model must never invent filter values. It may copy the spoken value only for local server-side
  matching.
- Validate with the closed schema, reject unknown fields/actions/dimensions/components/periods, and
  re-check access and report configuration server-side.
- Add regression tests proving `cocina un bistec`, `cook a steak`, weather, jokes, downloads, email,
  authoring, settings, and mixed commands cannot apply anything.

### 5. Applying and explaining commands

- Apply only the validated resolved intent through the existing report URL state.
- Apply period + comparison + filters atomically.
- Preserve undo/back behavior.
- Keep ambiguous commands unapplied until the user chooses a scoped value.
- Show the transcript separately from the localized result/error.
- Do not show “No entendí” when the server knows the concrete reason; use the precise reason.
- Ensure the response distinguishes: understood/applied, ambiguous choice, unsupported request, no
  matching filter value, unavailable report option, permission/device failure, provider failure, and
  rate/quota block.

### 6. Security, privacy, and limits

- Keep voice disabled by installation, key, grant, user self-disable, share/embed, and desktop policy.
- Keep all caps/rate/concurrency checks before provider calls where possible.
- Keep one audit record per attempt with outcome applied/ambiguous/refused/error.
- Never expose the provider key to the browser.
- Do not store audio.
- Follow the current transcript-retention policy in the approved spec; if implementation and spec differ,
  report the conflict and update the implementation, migration, docs, and tests consistently.
- Keep `Permissions-Policy: microphone=(self)` only on app pages, never sign-in, share links, or embeds.

## Required tests and verification

Add or update tests for:

1. Spanish and English periods, generations, comparisons and all natural filter forms.
2. `biologicos forte`, `biologicos fuerte`, `biologicos fuertes`, accents and ASR token changes.
3. Dimensionless values, named dimensions, multiple values, multiple dimensions and ambiguity.
4. Exact value versus longer value and conservative fuzzy matching.
5. Irrelevant commands including `cocina un bistec` and `cook a steak`.
6. Mixed allowed + forbidden commands rejected atomically.
7. Names-only model catalogue and strict unsupported classification.
8. Closed schema, access checks, report-option checks and no partial application.
9. Browser permission/error mapping and stream cleanup.
10. Auto-stop, no-speech cancellation, manual stop, duplicate-submit prevention and retry.
11. Audio validation before provider invocation.
12. Quotas, rate limits, concurrency, audit outcomes and transcript policy.
13. Production Caddy `Permissions-Policy` routes.
14. Frontend unit tests, backend voice suites, build, gates, docs parity and voice e2e.

Run and report exact results for:

```bash
backend/.venv/bin/python -m pytest backend/tests/test_voice_parser.py backend/tests/test_voice_matcher.py backend/tests/test_voice_schema.py backend/tests/test_voice_model_fallback.py backend/tests/test_voice_limits.py backend/tests/test_voice_api.py -q
cd frontend && npm test
cd frontend && npm run build
sh scripts/gates/all.sh
python3 scripts/check_docs_parity.py
npx playwright test tests/e2e/voice.spec.ts
```

Do not hide unrelated pre-existing failures. Separate them from failures caused by this work.

Before finishing:

- update the voice spec/contracts/docs if behavior changes;
- preserve unrelated working-tree changes;
- commit only voice-related files;
- remain on `main`;
- report changed files, test results, known limitations, and deployment commands.

Hard limits remain: no authoring, no downloads/email/theme/settings changes, no free questions, no
provider key in the browser, no warehouse values in the model catalogue, and no feature branches.
