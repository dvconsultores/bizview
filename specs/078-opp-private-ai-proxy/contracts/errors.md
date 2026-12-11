# Contract — errors and fail-closed behavior

## OPP error codes → BizView `AIError`

OPP answers `{"error": {"type": "opp_error", "code": …, "message": …, "position"?:…}}`; text never
contains a value, a field name or a message body. `app/ai/opp.py` maps:

| OPP code / status | `AIError.code` | detail (safe) |
|---|---|---|
| `invalid_map`, `unknown_action`, `invalid_type`, `empty_value`, `conflicting_entity`, `invalid_field_value`, `unknown_block`, `undeclared_field`, `masking_failed` | `provider_error` | `opp_mapping:<code>` |
| `upstream_unreachable`, `upstream_timeout` | `provider_down` | `opp:<code>` |
| `upstream_invalid_response` | `provider_error` | `opp_upstream_invalid_json` |
| `body_too_large` (413) | `provider_error` | `opp_request_too_large` |
| `upstream_body_too_large` | `provider_error` | `opp_response_too_large` |
| 401/403 | `bad_key` | `opp:http_<status>` |
| 402 | `no_credit` | `opp:http_402` |
| 404 | `model_not_found` | `opp:http_404` |
| 429 | `rate_limited` | `opp:http_429`, one retry with the capped `Retry-After` |
| ≥ 500 | `provider_down` | `opp:http_<status>` |
| transport error / timeout | `provider_down` | sanitized exception text (key removed, ≤ 200 chars) |
| invalid JSON or unexpected `choices`/`message` shape | `provider_error` | `unexpected response shape` |

Details never include the response body (an upstream error line can echo the request), the prompt,
the values or the key.

## Local refusals (no network at all)

`app/ai/privacy.py::MappingRefused` → `AIError("provider_error", "mapping:<reason>")`:

`missing_policy`, `missing_scope`, `unknown_surface`, `entity_type`, `entity_value`,
`entity_too_long`, `conflicting_entity`, `block_name`, `block_field`, `block_action`, `block_type`,
`block_type_without_mask`, `block_row`, `block_undeclared_field`, `block_value`, `unknown_block`,
`unused_block`, `marker_in_block`, `value_in_property_name`, `request_too_large`; the skeleton
reasons `skeleton_not_json`, `skeleton_not_object`, `skeleton_version`, `skeleton_surfaces`,
`skeleton_surface`, `skeleton_slots`, `skeleton_unknown_surface`, `skeleton_unknown_slot`,
`skeleton_action`, `skeleton_type`, `skeleton_type_without_mask`.

## Provider selection

| Situation | Behavior |
|---|---|
| `AI_PROVIDER=none` or AI incomplete | `not_configured` (unchanged since 035) |
| AI enabled, `OPP_BASE_URL` unset | `not_configured`: fail closed, nothing sent |
| `AI_PROVIDER=anthropic` | `provider_error`, detail `opp:unsupported_provider` — not proxied |
| OPP unreachable / restarting | `provider_down` from the transport, no fallback |
| no plan in scope (future surface forgot) | `mapping:missing_policy`, no network |

## Preserved product semantics

- Analytics surfaces keep turning `AIError` into `AnalyticsError("model_unavailable", code)` → 503
  `analytics.error.model_unavailable` and one audit row (`outcome=error`), unchanged.
- The structure job keeps its existing error envelope and `cancelled` handling.
- The admin connection test keeps recording `ai_status` and returns `{code, message, detail,
  action}`; one 429 retry, no other retry.
- Quota (`add_usage`) still counts once, after the answer, exactly as before.
