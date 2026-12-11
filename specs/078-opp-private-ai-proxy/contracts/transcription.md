# Contract — transcription (`POST /v1/audio/transcriptions`)

## Status in BizView: disabled (no bypass)

BizView removed its audio/voice surface on 2026-12-06 (feature 076). There is no route that accepts
audio (`backend/app/api/analytics.py:3`), no recorder in the frontend, and
`VOICE_PROVIDER`/`VOICE_BASE_URL` are leftover settings with no caller. FR-020 is therefore
satisfied by "stay disabled and never bypass the proxy": nothing in the product can send audio to a
provider today.

If an audio surface returns, it MUST use this contract; a direct provider call is out of bounds.

## OPP's endpoint (authoritative: OPP `main`, README "Voice")

- `POST /v1/audio/transcriptions`, OpenAI-compatible multipart (`file`, `model`, optional
  `language`, `prompt`, …). Requires a multipart boundary; anything else is
  `invalid_audio_request`.
- Relays to `OPP_TRANSCRIPTION_BASE_URL`, appending `/audio/transcriptions`. Unset → 503
  `transcription_not_configured`, nothing is sent; OPP never falls back to the chat upstream.
- The transcription credential travels in `X-OPP-Transcription-Authorization`; the chat
  `Authorization` is never forwarded to the transcription service. OPP holds no key.
- Size ceiling `OPP_MAX_AUDIO_BYTES` (default 25 MiB) → 413 `audio_too_large`; deadline
  `OPP_TRANSCRIPTION_TIMEOUT_SECS` (default 300 s).
- **Audio and every form field (including `prompt`) are NOT masked.** Audio is protected only when
  the transcription server runs inside the installation's network.

## The intended flow, if audio returns

1. audio → OPP transcription; transcript comes back;
2. transcript → the same `POST /v1/chat/completions` path with an `x-opp` plan that declares the
   names the transcript carries — a transcript is free text, so the product must either mask the
   whole transcript as one entity (`type: TEXT`/`QUESTION`) or refuse when it cannot enumerate the
   names. OPP does not chain the two calls itself.

Until such a surface exists, the client's streaming/chat path is the only one wired, and the
security test asserts no module outside `app/ai` reaches a provider directly.
