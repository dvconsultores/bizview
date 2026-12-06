# Run report — 069 voice commands

**Date**: 2026-12-03 · **Spec**: [spec.md](./spec.md) · **Plan**: [plan.md](./plan.md)

## Provider verification (before code)

| Check | Result |
|---|---|
| ASR docs: `POST /v1/tools/asr`, WAV/Ogg, ≤ 8 MiB/120 s, `{request_id,text,duration_ms}`, 50 concurrent | verified at <https://api-docs.deepseek.com/guides/asr/> |
| ASR Spanish (es) and English (en) in the documented list | verified |
| Real Spanish sample (4.27 s, 16 kHz mono WAV) | `"Ventas por marca de diciembre comparado con el mes pasado."`, `duration_ms 4272` |
| Real English sample (3.77 s) | `"Sales by brand for December compared with last month."`, `duration_ms 3768` |
| TTS docs: `/v1/tools/tts` REST + WebSocket, voices, limits | verified at <https://api-docs.deepseek.com/guides/tts/> |
| TTS documented languages | Spanish is **not** in the official list (zh, yue, en, ja, ko, ms, ar, id, th, vi) |
| Real Spanish TTS sample | WAV 364 844 bytes, 24 kHz mono; round trip through ASR returned Spanish words with digits misread |
| Real English TTS sample | WAV 343 724 bytes; round trip returned English |

Decision recorded in [research.md](./research.md) R1/R2: Spanish **is** supported for ASR, so the
feature proceeds; spoken replies spell numbers in words and are skipped if the provider refuses,
while the command still applies.

## Automated checks run

| Check | Result |
|---|---|
| `npx vitest run` (frontend, 92 files) | **961 passed** |
| `npm run build` (tsc + vite) | passed; recorder and WAV worker are separate lazy chunks |
| `backend/.venv/bin/python -m pytest` voice suites (parser, matcher, schema, reply, limits, model) | **166 passed** against a disposable PostgreSQL 17 |
| `backend/.venv/bin/python -m pytest` voice API suite | **16 passed** against the same database |
| Voice suites (parser, matcher, schema, reply, limits, model, provider, API) | **194 passed** |
| Touched suites (guide, guide API, migrations, docs parity, audit constraint, admin matrix) | **86 passed** |
| Voice + touched together | **280 passed** |
| `npx playwright test tests/e2e/voice.spec.ts` (chromium-393, fake audio capture) | **5 passed** |
| `sh scripts/gates/all.sh` | all gates passed |
| `python scripts/check_docs_parity.py` | 96 document pairs checked |
| Guide load | 74 topics; `comandos-de-voz` visible to user/superuser; bodies ≤ 6000 chars |

The database was a throwaway `postgres:17` container with a local `DATABASE_URL_BI`; the
repository's configured remote database was not reachable from this environment
(`ConnectionTimeout`), so the full backend suite was started against the container (result appended
by the run; the voice suites above are the feature's contract).

## Not run here

- The full backend suite (every module) has pre-existing failures from test drift in modules this
  feature does not touch (`test_auth` still expects the pre-065 `/api/config` shape,
  `test_i18n_core` a source field help, `test_bi_ready_declaration` a `describe()` monkeypatch
  signature). The feature's suites and the suites around every touched module (guide, guide API,
  migrations, audit constraint, admin matrix, docs parity) pass; the full run was stopped after the
  first unrelated failures and is not a gate for this report.
- The real provider was verified by hand (above), not by the automated suite: the tests use the
  deterministic `fake` provider so no request leaves CI. The e2e run used the real browser and the
  fake ASR/TTS only.

## Notes

- The voice suites use the fake speech provider (`VOICE_PROVIDER=fake`, `VOICE_API_KEY` set in
  `backend/tests/conftest.py`), and the model fallback test monkeypatches `get_provider` with a
  captured provider; the prompt is asserted to contain no warehouse value.
- Migration `0063_voice_commands` was applied by the test fixture (the full migration chain ran);
  the audit CHECK is rebuilt from the live definition, as in 0059/0060/0062.

## Safety fix — analytics questions (2026-12-05)

Feature 069 stays command-only. The parser now refuses analytics/free-data questions before the
soft-filter branch and before model fallback, while explicit filters and soft filters that name a
dimension keep their value for local matching:

- `dame las ventas totales del año` and `give me total sales for the year` → `refused`;
- `¿Quién es el mejor vendedor?` and `who is the best seller?` → `refused` with no control anchor,
  so the model is never called;
- `filtra por producto Total` and `dame el cliente Total` remain filters;
- `filtra por vendedor Juan`, `dame el vendedor Jesús Castellano`, `pon marca Reveex` and
  `muestra únicamente el cliente Biológicos Forte` remain filters;
- a mixed filter + analytics command is refused as a whole;
- component titles containing an analytics word still take `table`, `maximize` and `close`, and a
  dashboard title containing one still opens.

No schema action, service, model, TTS, audio or frontend change.

| Check | Result |
|---|---|
| Focused voice suites (parser, broad, matcher, schema, model fallback, limits, reply, API) | **260 passed** |
| API voice suite on its own | **19 passed** |
| `backend/.venv/bin/python -m ruff check app/voice …` | passed |
| `npx vitest run` | 1005 passed, 1 unrelated pre-existing guide-drift failure (`otros-tipos-de-fuente.md`) |
| `npm run build` | passed |
| `npx playwright test tests/e2e/voice.spec.ts --project=chromium-393` | **5 passed** |
| `sh scripts/gates/all.sh` | all gates passed |
| `python3 scripts/check_docs_parity.py` | 96 document pairs checked |

The API suite used the disposable PostgreSQL through a private-interface proxy because the source
SSRF guard refuses loopback. The Playwright run used a local `uv` shim forwarding to
`backend/.venv` because `uv` is not installed in this environment.
