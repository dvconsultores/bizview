"""Feature 078: the only outbound AI path — the internal OPP privacy proxy.

Every AI surface calls `complete()` on a provider this module creates. The request reaches OPP,
which masks the declared values, forwards the masked body to the installation's upstream, and
restores the placeholders in the answer. There is no direct provider client in this path: when OPP
is unreachable the call fails with a controlled `AIError` and nothing is retried around it.

Nothing here logs a prompt, an answer, a declared value or the Authorization header.
"""
from __future__ import annotations

import time
from collections.abc import Callable, Iterator
from urllib.parse import urlsplit, urlunsplit

import httpx

from app.ai import AIError, AIReply, privacy
from app.ai.openai_compatible import parse_reply, retry_after_seconds
from app.config import Settings

#: The proxy exposes the OpenAI-compatible endpoint under `/v1`. A base that already carries it
#: (`AI_BASE_URL=http://opp:8080/v1`) gets only the tail, so no `/v1/v1/...` is ever requested.
CHAT_TAIL = "/chat/completions"
HEALTH_PATHS = ("/health", "/healthz")


def chat_path(base: str) -> str:
    path = urlsplit(base).path.rstrip("/")
    return CHAT_TAIL if path.endswith("/v1") else "/v1" + CHAT_TAIL


def origin_of(base: str) -> str:
    parts = urlsplit(base)
    return urlunsplit((parts.scheme, parts.netloc, "", "", "")).rstrip("/")

#: OPP error codes that mean "the caller's mapping was wrong". They are refused before the network
#: call, so meeting one here means the two contracts drifted; it is still a provider error.
MAPPING_CODES = frozenset({"invalid_map", "unknown_action", "invalid_type", "empty_value",
                           "conflicting_entity", "invalid_field_value", "unknown_block",
                           "undeclared_field", "masking_failed"})
#: OPP error codes that mean the upstream, not the caller, failed.
DOWN_CODES = frozenset({"upstream_unreachable", "upstream_timeout"})


class OPPClient:
    """The HTTP client of one OPP installation. Stateless: OPP keeps no state between requests."""

    def __init__(self, settings: Settings, transport: httpx.BaseTransport | None = None,
                 sleep: Callable[[float], None] = time.sleep):
        base = (settings.opp_base_url or "").rstrip("/")
        if not base:
            raise AIError("not_configured")
        key = settings.ai_api_key.get_secret_value() if settings.ai_api_key else None
        self._key = key
        self._sleep = sleep
        self._max_body_bytes = settings.opp_max_body_bytes
        self._path = chat_path(base)
        self._client = httpx.Client(base_url=base, timeout=settings.ai_timeout_seconds,
                                    transport=transport)

    def _headers(self) -> dict[str, str]:
        # OPP forwards the caller's Authorization unchanged and has no key of its own.
        return {"Authorization": f"Bearer {self._key}"} if self._key else {}

    def _safe(self, error: object) -> str:
        text = " ".join(str(error).split())
        if self._key:
            text = text.replace(self._key, "***")
        return text[:200]

    def _error(self, response: httpx.Response) -> AIError:
        """The controlled error for an OPP answer. Never includes the body: an upstream error line
        can echo the request, and the request is the one thing that must not reach a log."""
        code = None
        try:
            body = response.json()
            error = body.get("error") if isinstance(body, dict) else None
            code = error.get("code") if isinstance(error, dict) else None
        except ValueError:
            code = None
        status = response.status_code
        if code in MAPPING_CODES:
            return AIError("provider_error", f"opp_mapping:{code}")
        if code in DOWN_CODES:
            return AIError("provider_down", f"opp:{code}")
        if code == "body_too_large":
            return AIError("provider_error", "opp_request_too_large")
        if code == "upstream_body_too_large":
            return AIError("provider_error", "opp_response_too_large")
        if code == "upstream_invalid_response":
            return AIError("provider_error", "opp_upstream_invalid_json")
        if status in (401, 402, 403, 404):
            return AIError({401: "bad_key", 402: "no_credit", 403: "bad_key",
                            404: "model_not_found"}[status], f"opp:http_{status}")
        if status == 429:
            return AIError("rate_limited", "opp:http_429",
                           retry_after=retry_after_seconds(response.headers))
        if status >= 500:
            return AIError("provider_down", f"opp:http_{status}")
        return AIError("provider_error", f"opp:http_{status}")

    def chat(self, body: dict, plan: privacy.Plan) -> dict:
        """One masked, non-streaming exchange. The body is validated before anything is sent."""
        x_opp = privacy.build_map(plan, body, max_body_bytes=self._max_body_bytes)
        payload = {**body, "x-opp": x_opp}
        attempt = 1
        while True:
            try:
                response = self._client.post(self._path, json=payload, headers=self._headers())
            except httpx.TimeoutException as e:
                raise AIError("provider_down", self._safe(e)) from None
            except httpx.TransportError as e:
                raise AIError("provider_down", self._safe(e)) from None
            if response.status_code == 429 and attempt == 1:
                self._sleep(retry_after_seconds(response.headers))
                attempt = 2
                continue
            if response.status_code >= 400:
                raise self._error(response)
            try:
                return response.json()
            except ValueError:
                raise AIError("provider_error", "unexpected response shape") from None

    def stream(self, body: dict, plan: privacy.Plan) -> Iterator[bytes]:
        """Relay a masked streaming answer verbatim.

        OPP restores placeholders before sending, so the bytes are final; BizView must not parse,
        buffer or log them. No surface streams today; the path exists so the contract is complete.
        """
        x_opp = privacy.build_map(plan, body, max_body_bytes=self._max_body_bytes)
        payload = {**body, "stream": True, "x-opp": x_opp}
        try:
            with self._client.stream("POST", self._path, json=payload,
                                     headers=self._headers()) as response:
                if response.status_code >= 400:
                    response.read()
                    raise self._error(response)
                yield from response.iter_raw()
        except httpx.TimeoutException as e:
            raise AIError("provider_down", self._safe(e)) from None
        except httpx.TransportError as e:
            raise AIError("provider_down", self._safe(e)) from None


def probe(settings: Settings, *, timeout: float = 2.0,
          transport: httpx.BaseTransport | None = None) -> bool:
    """Whether the installation's OPP answers its health endpoint (informational: it never gates
    a call, which fails closed on its own).

    The deployment's OPP answers `/health`; the upstream project documents `/healthz`. Both are
    tried at the origin, because `AI_BASE_URL` may carry `/v1`."""
    base = (settings.opp_base_url or "").rstrip("/")
    if not base:
        return False
    origin = origin_of(base)
    try:
        with httpx.Client(timeout=timeout, transport=transport) as client:
            for path in HEALTH_PATHS:
                try:
                    response = client.get(origin + path)
                except httpx.HTTPError:
                    continue
                if response.status_code != 200:
                    continue
                try:
                    document = response.json()
                except ValueError:
                    continue
                if isinstance(document, dict) and document.get("status") == "ok":
                    return True
    except Exception:
        return False
    return False


class OPPProvider:
    """The provider every AI surface talks to. It has exactly one transport: OPP."""

    name = "opp"

    def __init__(self, settings: Settings, transport: httpx.BaseTransport | None = None,
                 sleep: Callable[[float], None] = time.sleep):
        model = settings.ai_model_effective
        assert model                        # get_provider() refuses an incomplete installation
        self.model = model
        self._client = OPPClient(settings, transport=transport, sleep=sleep)

    def complete(self, prompt: str, *, system: str | None = None, max_tokens: int | None = 1024,
                 effort: str | None = None) -> AIReply:
        plan = privacy.require()
        messages = ([{"role": "system", "content": system}] if system else []) + \
            [{"role": "user", "content": prompt}]
        body = {"model": self.model, "messages": messages}
        if max_tokens is not None:
            body["max_tokens"] = max_tokens
        data = self._client.chat(body, plan)
        return parse_reply(data, self.model)

    def list_models(self) -> None:
        """OPP exposes no model catalogue: the admin page shows the configured model only."""
        return None
