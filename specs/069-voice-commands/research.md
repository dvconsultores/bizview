# Research — 069 voice commands

**Date**: 2026-12-03 · **Spec**: [spec.md](./spec.md) · **Plan**: [plan.md](./plan.md)

Phase 0 resolves the provider contract, the audio path, the parser/model split, the value matcher,
the persistence and the limits. Everything below was checked against the provider's published
documentation and, where it says *sample*, against the real API with the installation's key.

## R1 — DeepSeek speech to text (verified)

Source: <https://api-docs.deepseek.com/guides/asr/> (read 2026-12-03).

- `POST https://api.deepseek.com/v1/tools/asr`, `Authorization: Bearer <key>`,
  `multipart/form-data`, field `file`. One complete file per request; **no streaming**.
- Accepted: 16-bit PCM WAV (8000/16000/22050/24000/32000/44100/48000 Hz) or Ogg Opus, detected
  from the bytes. Mono or stereo (only the left channel of stereo). ≤ 8 MiB, upload finished in
  ≤ 10 min, ≤ 120 s of audio.
- Response: `{"request_id": str, "text": str, "duration_ms": int}`.
- Errors: 400 wrong format/missing field, 408 upload too slow, 413 > 8 MiB, 429 too many requests
  in progress, 503 busy, 504 timeout.
- Rate: **50 requests in progress per account**; beyond that 429.
- Languages include **Spanish (es)** and **English (en)**; there is no language parameter — the
  language is detected from the audio.

**Real sample (Spanish, 4.27 s, 16 kHz mono 16-bit WAV)** produced with a Google-translate TTS clip,
converted to WAV locally, posted with the installation key:

```text
$ curl -s -X POST https://api.deepseek.com/v1/tools/asr \
    -H "Authorization: Bearer $VOICE_API_KEY" -F file=@es_sample.wav
{"request_id":"d10ac79d-272c-41f2-baae-8d086a277387",
 "text":"Ventas por marca de diciembre comparado con el mes pasado.","duration_ms":4272}
```

**Real sample (English, 3.77 s)**: `"Sales by brand for December compared with last month."`,
`duration_ms: 3768`. Spanish is supported and accurate for the command vocabulary, so the feature
proceeds (the brief's stop condition does not trigger).

Consequences for the design: the browser must produce **Ogg Opus** when it can and **16 kHz mono
16-bit WAV** otherwise; the backend must check magic bytes, size and the declared duration before
spending a request; 8/120 s provider limits are wider than our 1 MiB/20 s product limits, so the
product limits are enforced first.

## R2 — DeepSeek text to speech (verified)

Source: <https://api-docs.deepseek.com/guides/tts/> (read 2026-12-03).

- `POST https://api.deepseek.com/v1/tools/tts` with JSON `{text, voice_id?, format?,
  filter_markdown?}`; audio streamed back (WAV default, or raw PCM 24 kHz). One request ≤ 10 000
  billed characters, body ≤ 64 KiB, ≤ 30 min of audio.
- WebSocket `wss://api.deepseek.com/v1/tools/tts` with `{event: text}` chunks and
  `{event: finish_text}`; auth by header or `Sec-WebSocket-Protocol: tts, bearer.<key>`.
- Voices: `stella` (default, female), `tide` (male).
- **Documented languages: zh, yue, en, ja, ko, ms, ar, id, th, vi — Spanish is not listed.** No
  language parameter: the language is detected from the text.
- 50 requests in progress per account; 429/503/504 errors; a cut-off response is a failure.

**Real samples**:
- English sentence → WAV 343 724 bytes; round trip through ASR: *"Net sales for the second of
  December, forty three point seven thousand dollars, 48% more than November."*
- Spanish sentence (`Ventas netas de diciembre: 243,7 mil dólares, 48 % más que noviembre.`) → WAV
  364 844 bytes, 24 kHz mono PCM; round trip through ASR: *"Ventas netas de diciembre,240-three
  seven mil dólares,40-8% Más que en noviembre."* — the words are Spanish, but read digits are
  wrong ("240-three seven").

Decision: spoken replies are optional and off by default; the reply sentence is built by Bizview
from structured facts and **numbers are spelled in words** (es/en) before TTS, because the sample
proves digits are misread. The settings card states that the provider's official list omits Spanish
for synthesis; the feature still works because the sample did, and a provider refusal only skips the
spoken reply (the command and toast are unaffected).

## R3 — Where the key lives

052 stores the AI key in the environment (`AI_API_KEY`, `SecretStr`, never returned) and documents
it in `docs/INSTALL.md`. Voice follows the same rule, with its own variables:

- `VOICE_PROVIDER` (`none` default, `deepseek`; `fake` only with `BIZVIEW_TEST_HOOKS=1`),
- `VOICE_API_KEY` (falls back to `AI_API_KEY`, so one DeepSeek key serves both),
- `VOICE_BASE_URL` (default `https://api.deepseek.com`),
- `VOICE_MODEL` (default `deepseek-chat`, used only by the model fallback),
- `VOICE_TIMEOUT_SECONDS` (default 30).

The rest (toggle, provider id, language, spoken replies, installation minutes, desktop visibility,
transcript storage) is a singleton DB row so the super user can change it from the card without a
restart. The card shows `configured/missing` for the key and names the variable; the key is never in
a response.

## R4 — Where the report URL state lives

053/063/064 already encode everything a voice command may change:

| Command | URL |
|---|---|
| period preset | `period=mtd`, `period=last_month`, … |
| custom period | `period=custom&from=YYYY-MM-DD&to=YYYY-MM-DD` |
| comparison | `compare=previous_period` / `previous_year` / `none` |
| custom comparison | `compare=custom&compare_from=…&compare_to=…` |
| filters | `filter.<dimension>=<value>` (repeated, ≤ 50) |
| maximized card | `ampliar=<component id>` |
| card table | `tabla=<component id>` |

`frontend/src/lib/reportQuery.ts` (`parseSelection`, `serializeSelection`) and
`frontend/src/pages/ReportView.tsx` (`apply`, `maximize`, `openTable`, `closeMaximized`) are the
single write path. Voice therefore needs **no new URL contract**: it asks the backend for a
validated intent, builds a `ReportSelection`, and calls the same `apply`/`setParams`. That is what
makes a voice change shareable, undoable with Back, and honoured by PDF/CSV/email. A custom
period is written exactly as Parámetros writes it; the frontend keeps the viewer's theme/mode keys
(their existing `apply` already copies them).

## R5 — Parser first, model only when unsure

The deterministic parser is a pure function `(text, context) -> ParsedIntent | None` in
`backend/app/voice/parser.py`:

- tokens folded to lowercase and stripped of accents, with Spanish/English synonym tables;
- `today` and the installation time zone come from the caller, so the tests pin them;
- period words (`hoy`, `ayer`, `esta semana`, `este mes`, `mes pasado`, `diciembre`, `trimestre`,
  `este año`, `año pasado`, `del 1 al 15 de noviembre`, English equivalents) resolve to presets or
  explicit `from/to` dates;
- comparison words (`comparado con`, `versus`, `contra`, `vs`, `compara con` + month/period/year)
  resolve to `previous_period`, `previous_year` or a custom range;
- verbs map to the allow-list actions; unknown/forbidden verbs (`descarga`, `envía`, `correo`,
  `tema`, `crea`, `administración`, download/email/theme/create) produce `refused` before any model
  call;
- dimensions are matched from the report's dimension labels (and their plural/singular forms).

`confidence` is `high` when at least one field was recognised and every token of the phrase was
consumed or ignored as a stop word; otherwise the parser returns `None` and the model fallback runs.
The 60 ES / 40 EN table in `backend/tests/test_voice_parser.py` is the contract.

The model fallback uses the existing `complete()` layer: one system+user message with the names-only
catalogue and a JSON schema instruction; the answer is parsed and validated by the same closed
schema. No function-calling plumbing is added: the provider layer has none, and adding it would
widen every provider for a single caller. Validation is what protects the product, not the prompt.

## R6 — Local value matching

Values never go to the model. For each declared dimension the backend asks the engine for its
distinct filter options (`engine.filter_options`, already scoped by report access and the current
period) and matches the spoken value:

1. fold accents/case and collapse whitespace;
2. exact match;
3. token containment (all spoken tokens appear in the option, in any order);
4. similarity: `difflib.SequenceMatcher` ratio + a Spanish phonetic key (b/v, c/s/z, ll/y, silent h,
   `qu`/`k`) + a Jaro-Winkler bonus for a shared prefix.

A score ≥ 0.82 is confident. Several options (or dimensions) within 0.08 of the best are returned
as choices (max 5). No match returns the labels of the searched dimensions:
«No encontré “…” en marcas, productos, clientes ni vendedores».

## R7 — Persistence and limits

Tables (detail in [data-model.md](./data-model.md)):

- `voice_settings` (singleton): toggle/provider/language/replies/minutes/desktop/store transcripts;
- `app_user`: `voice_enabled`, `voice_self_disabled`, `voice_minutes_limit`,
  `voice_commands_limit`;
- `voice_usage` (`user_id`, `month_start`): minutes + commands + `cooldown_until`;
- `voice_command`: one row per attempt, `finished_at NULL` while in flight — the concurrency check
  counts live rows, the rate-limit check counts rows in the last 5 minutes, retention deletes rows
  older than 30 days.

The 50-concurrent provider cap is enforced by counting live `voice_command` rows (a crashed request
is stale after 130 s). Monthly installation usage is the sum of `voice_usage` for the month. The
per-user caps default to 30 min / 300 commands. The 10/5 min limit triggers a 2-minute cool-down
stored in `voice_usage.cooldown_until`.

Audio never touches disk. The command row stores the transcript (when storage is on), the validated
intent and the outcome; audit stores the same intent without the transcript.

## R8 — Audio capture

`MediaRecorder` produces `audio/ogg;codecs=opus` on Firefox and Safari (`isTypeSupported` decides);
Chromium does not, and its WebM/Opus file is **not** accepted by the ASR provider. The recorder
therefore has two paths:

- **Ogg path**: `MediaRecorder` → `Blob` → upload as `command.ogg`;
- **WAV path**: `AudioContext` + `ScriptProcessor`/`AudioWorklet` capture → Float32 → a Worker
  downsamples to 16 kHz mono, converts to Int16 and writes the 44-byte RIFF header → upload as
  `command.wav`.

The same graph drives the level meter (RMS) and the 2 s silence detector. The recorder stops at
20 s. The frontend refuses > 1 MiB before uploading (the server repeats both checks).

## R9 — Spoken replies

The frontend has the dashboard payload; the backend owns the template. After a command is applied
and the new data is in memory, the frontend posts the first KPI's structured facts (metric label,
current/previous values, change, period label, comparison label, locale, format). The backend:

1. validates the facts against closed fields and bounds;
2. builds one sentence, e.g. «Ventas netas de diciembre: 243,7 mil dólares, 48 % más que
   noviembre»;
3. spells the numbers in words for the TTS request only (Spanish/English) because the provider
   reads digits badly;
4. calls `/v1/tools/tts` and returns WAV bytes (not stored, not cached).

If `spoken_replies` is off, the endpoint is unavailable and the frontend never calls it.

## R10 — Tests and the fake provider

- Parser/matcher/schema/reply are pure: pytest with no database; the 60 ES + 40 EN table uses a
  fixed today (2026-12-03) and `America/Bogota`.
- The model fallback is tested with the existing `AI_PROVIDER=fake` provider; the captured request
  is asserted to contain no warehouse value.
- API tests use the existing `app_test_*` schema and `TestClient`; they cover grant/quota/limits,
  audit and retention.
- The frontend unit tests cover `buildVoicePath`/`applyVoiceIntent` (URL state), the WAV encoder,
  the mic visibility rules and the toast action.
- The Playwright spec reuses `frontend/tests/e2e/support/card-overlap.ts` and the fixture; the
  backend runs with `BIZVIEW_TEST_HOOKS=1`, `VOICE_PROVIDER=fake`, a recorded WAV fixture and a
  fake ASR that returns a phrase per recording.

## R11 — Constitution VIII boundary (what leaves the installation)

| Leaves | When | Contains |
|---|---|---|
| audio clip | every command | the reader's voice |
| transcript | every command | the spoken words |
| names catalogue | model fallback only | dashboard ids/titles, presets, comparison options, dimension ids/labels, component ids/titles |
| reply sentence | spoken replies on | one aggregated sentence the reader is already seeing |

Never: credentials, dimension values, rows, metric figures sent to the model, user identities. The
parser path sends only audio + transcript to ASR; the model path adds names only; TTS gets the reply
sentence only. This is the table the settings card and INSTALL docs repeat.
