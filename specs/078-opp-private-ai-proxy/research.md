# Research — OPP contracts, verified against branch `main`

The prompt that opened this feature described OPP's behaviour from memory; this document records
what the repository actually says, on **`main`** (the authoritative branch for this work), and the
consequences for BizView. The `develop` README was read first by mistake; the sections used here are
identical, but `main` is what the implementation was checked against.

## R1. Endpoints and health

- `POST /v1/chat/completions` — OpenAI Chat Completions JSON plus a root-level `x-opp`.
- `GET /healthz` — answers exactly `{"status":"ok"}`. **The draft said `/health`; that path does not
  exist.** BizView's admin status probes `/healthz` (`app/ai/opp.py::probe`).
- `POST /v1/audio/transcriptions` — multipart relay; unset `OPP_TRANSCRIPTION_BASE_URL` answers 503.
- Unknown paths 404, wrong methods 405.

## R2. The map

- `x-opp` = `{entities?: [{type, value}], data?: {name: {fields, rows}}}`; any other key rejected.
- Type grammar `^[A-Z][A-Z0-9_]{0,31}$`; value non-empty; the same value twice with one type is one
  entity; the same value under two types is rejected.
- Data block: name `^[A-Za-z0-9_-]{1,64}$`; flat scalar rows; a row field with no rule is masked as
  `VALUE` or rejected under `OPP_STRICT_FIELDS`.
- Actions: `mask` (optional type), `keep`, `drop`.
- Markers `{{opp:data:NAME}}` expand only in strings; a marker inside a cell stays literal.

## R3. Matching and limits

- Literal, case-insensitive, no word boundaries, leftmost-then-longest; a short value can rewrite a
  longer word. BizView therefore also refuses a declared value that occurs inside a JSON property
  name (OPP fails such a request with `masking_failed`).
- Request default 1 MiB; upstream reply default 8 MiB; upstream timeout default 120 s; streams hold
  back at most 128 bytes per field to restore a split placeholder.

## R4. Transport rules that shaped the client

- Only `Authorization` (caller's, unchanged), `Content-Type: application/json` and `Accept` reach the
  upstream. OPP has no API key: BizView keeps its own and sends it to OPP.
- Only `Content-Type` comes back from the upstream.
- OPP has no authentication, no rate limiting, no database, no cache, no telemetry, no state.

## R5. Streaming

- `stream: true`; relay of SSE; restoration inside `delta.content`, `delta.reasoning_content`,
  `delta.refusal`, `delta.tool_calls[].function.arguments`; non-JSON events pass through unchanged.
- Consequence: BizView must not parse or buffer the stream — it relays bytes (tested).

## R6. Transcription

- Audio and form fields (including `prompt`) are **not** masked; only the transcript can be sent
  through the chat endpoint with `x-opp`. The transcription credential travels in
  `X-OPP-Transcription-Authorization`.
- BizView removed its audio surface on 2026-12-06 (076). FR-020 is therefore "stays disabled, never
  bypasses"; the contract is documented for completeness only.

## R7. Deployment

- Runs on a private network, behind a proxy that authenticates; never public.
- Distroless, nonroot (uid 65532), no HEALTHCHECK, read-only filesystem works, no capabilities.
- Env: `OPP_BIND`, `OPP_UPSTREAM_BASE_URL`, `OPP_MAX_BODY_BYTES`,
  `OPP_MAX_UPSTREAM_BODY_BYTES`, `OPP_UPSTREAM_TIMEOUT_SECS`, `OPP_STRICT_FIELDS`, `OPP_LOG_LEVEL`.
- Invalid `OPP_*` values stop startup with exit 2 and name the variable, never its value.

## R8. What OPP does not protect

Amounts, quantities, percentages and dates; values nobody declared; free text and logs BizView
keeps; images; audio. A declared value is also replaced inside the static policy prose (matching is
literal, no word boundaries), so a value that is an ordinary word of the policy degrades that text
for the model; BizView guards the property-name case because it corrupts JSON, and accepts this one
as a quality edge (the value still never reaches the upstream). This drove the skeleton: default slots cover the report title, ranking keys,
dimension cells and filter values; free text stays a documented residual risk.

## R9. Decisions taken from the research

1. Declare entities (not data blocks) for the current string-content surfaces; keep data blocks in
   the client, validated and tested, for a future table surface.
2. Default `OPP_STRICT_FIELDS=true` in both compose files.
3. Refuse `AI_PROVIDER=anthropic` through OPP: it speaks the Messages API, not OpenAI chat. The old
   module stays for the 003/035 unit tests but is unreachable from product code.
4. Use `OPP_IMAGE` (tag by default, digest per installation) and keep watchtower off the proxy, so a
   proxy update is deliberate.
5. Health is informational (2 s probe on the admin status page); every call fails closed on its own.
