# Contract — chat (`POST /v1/chat/completions`)

## Caller → OPP

- URL: `http://opp:8080/v1/chat/completions` (internal DNS name of the compose service).
- Headers: `Content-Type: application/json`; `Authorization: Bearer <installation key>` when one is
  configured. OPP forwards that header unchanged and drops every other header.
- Body: the standard OpenAI Chat Completions JSON BizView already sent to the provider —
  `model`, `messages` (`system`/`user`), `max_tokens` — plus one **root-level** key `x-opp`.

```json
{
  "model": "deepseek-chat",
  "messages": [
    {"role": "system", "content": "…product policy…"},
    {"role": "user", "content": "{\"context\": … \"report\": {\"title\": \"Ventas ACME\"} …}"}
  ],
  "max_tokens": 1600,
  "x-opp": {"entities": [{"type": "REPORT", "value": "Ventas ACME"}]}
}
```

- `x-opp` is never inside `messages`; OPP removes it before the upstream request.
- `effort` is not sent (OPP speaks the chat contract; the old client ignored it too).
- `stream: false` for every current surface.

## Upstream

OPP appends `/chat/completions` to `OPP_UPSTREAM_BASE_URL` (a trailing slash is trimmed once). The
upstream receives the masked body, the caller's `Authorization`, and `Content-Type`/`Accept` only.

## OPP → caller

The upstream body with placeholders restored in every string under `choices`, including tool-call
arguments. Content type `application/json`. Status codes follow the upstream for 4xx, with OPP's own
502/504 for transport failures. BizView reads `choices[0].message.content`, `finish_reason`
(`content_filter` → `refused`) and `usage` (`prompt_tokens`, `completion_tokens`) exactly as before
(`app/ai/openai_compatible.py::parse_reply`, shared with the old client).

## Streaming

`stream: true` returns `text/event-stream`; restoration happens before the event leaves OPP
(`delta.content`, `delta.reasoning_content`, `delta.refusal`,
`delta.tool_calls[].function.arguments`). Placeholders split across events/UTF-8 chunks are restored
using a 128-byte per-field hold-back. BizView relays `iter_raw()` without parsing, buffering or
logging; an error status before the first event becomes the same controlled `AIError`. No product
surface streams today, but the path is implemented and tested
(`backend/tests/test_opp_streaming.py`).

## Time

`AI_TIMEOUT_SECONDS` (default 30 s in the installer, 120 s in `.env.example`) bounds BizView's
client; `OPP_UPSTREAM_TIMEOUT_SECS` (default 120 s) bounds OPP. Keep the proxy's deadline ≥ the
client's.
