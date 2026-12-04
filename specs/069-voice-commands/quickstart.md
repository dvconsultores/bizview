# Quickstart — try voice commands locally

## 1. Configuration

Add to `.env` (the key is the installation's; never commit it):

```bash
VOICE_PROVIDER=deepseek
VOICE_API_KEY=sk-...            # or reuse AI_API_KEY by leaving this empty
VOICE_BASE_URL=https://api.deepseek.com
VOICE_MODEL=deepseek-chat       # model fallback only
VOICE_TIMEOUT_SECONDS=30
```

Then:

1. `make up` (or the usual backend/frontend dev servers) and sign in as the super user.
2. **Administración → IA → Comandos de voz**: turn the toggle on, choose language, keep spoken
   replies off, set 300 minutes.
3. **Administración → Usuarios → <a user> → Comandos de voz**: grant it (or use the role bulk
   action).
4. Open `/r/ventas-marca` as that user on a phone width (< 1024 px) or as super user with «Mostrar
   también en escritorio».

## 2. Speak

Hold the mic and say, in Spanish:

- «ventas por marca de diciembre comparado con el mes pasado»
- «filtra por reveex y calbos»
- «solo el vendedor Jesús Castellano»
- «quita el filtro de marca» · «limpia todo»
- «amplía clientes por monto» · «siguiente» · «anterior» · «cierra»
- «muéstrame la tabla de productos»

And these must be refused: «descarga el PDF», «envíalo por correo», «cambia a tema oscuro», «crea un
tablero».

## 3. Direct provider check (no app)

```bash
# speech to text
curl -s https://api.deepseek.com/v1/tools/asr \
  -H "Authorization: Bearer $VOICE_API_KEY" -F file=@sample.wav
# {"request_id":"…","text":"…","duration_ms":…}

# text to speech (returns WAV)
curl -s https://api.deepseek.com/v1/tools/tts \
  -H "Authorization: Bearer $VOICE_API_KEY" -H "Content-Type: application/json" \
  -d '{"text":"Ventas netas de diciembre: doscientas cuarenta y tres mil dólares.","voice_id":"stella"}' \
  -o reply.wav
```

The WAV must be 16-bit PCM (RIFF) and the Ogg must start with `OggS`; the backend enforces both.

## 4. Tests

```bash
cd backend && .venv/bin/python -m pytest tests/test_voice_parser.py tests/test_voice_matcher.py \
  tests/test_voice_schema.py tests/test_voice_reply.py tests/test_voice_limits.py -q
cd frontend && npx vitest run tests/unit/voice-apply.test.ts tests/unit/voice-wav.test.ts
```

The database-backed API tests and the Playwright spec follow the repository's normal harness
(`backend/tests/conftest.py`, `frontend/playwright.config.ts`); the e2e backend runs with
`BIZVIEW_TEST_HOOKS=1 VOICE_PROVIDER=fake`.

## 5. What leaves the installation

- the audio clip and its transcript (every command);
- the names catalogue, only when the parser is not confident;
- the reply sentence, only with spoken replies on.

Never: credentials, dimension values, rows, user identities. The settings card and
`docs/INSTALL.md` say the same.
