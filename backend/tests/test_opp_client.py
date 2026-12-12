"""Feature 078: the only outbound AI client — endpoint, headers, errors and fail-closed behavior."""
import json

import httpx
import pytest
from pydantic import SecretStr

from app.ai import AIError, get_provider, privacy
from app.ai.opp import OPPClient, OPPProvider, probe
from app.config import Settings

pytestmark = pytest.mark.nodatabase

KEY = "sk-test-SECRET-value-1234567890"
PLAN = privacy.Plan("analysis", "report-1")
URL = "http://opp:8080/v1/chat/completions"


def settings(**kw) -> Settings:
    base = {"database_url_bi": "postgresql://x@localhost/x",
            "ai_provider": "openai_compatible", "ai_model": "deepseek-chat",
            "ai_api_key": SecretStr(KEY), "ai_base_url": "http://opp:8080/v1"}
    return Settings(**{**base, **kw})


def ok_body(text: str = "ok") -> dict:
    return {"choices": [{"message": {"content": text}, "finish_reason": "stop"}],
            "usage": {"prompt_tokens": 3, "completion_tokens": 2}, "model": "deepseek-chat"}


class Recorder:
    def __init__(self, *responses, error=None):
        self.responses = list(responses)
        self.error = error
        self.requests: list[httpx.Request] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        if self.error is not None:
            raise self.error
        response = self.responses.pop(0)
        if callable(response):
            return response(request)
        return response

    @property
    def body(self) -> dict:
        return json.loads(self.requests[0].content)


def provider(recorder: Recorder) -> OPPProvider:
    return OPPProvider(settings(), transport=httpx.MockTransport(recorder))


def test_the_only_destination_is_opps_chat_endpoint():
    recorder = Recorder(httpx.Response(200, json=ok_body()))
    with privacy.scope(privacy.Plan("analysis", "r")):
        reply = provider(recorder).complete("hola")
    assert str(recorder.requests[0].url) == URL
    assert recorder.requests[0].headers["authorization"] == f"Bearer {KEY}"
    assert reply.text == "ok" and reply.tokens_in == 3 and reply.tokens_out == 2


def test_x_opp_is_root_level_and_never_part_of_the_messages():
    recorder = Recorder(httpx.Response(200, json=ok_body()))
    plan = privacy.Plan("analysis", "r")
    plan.add("Ana Ruiz", "PERSON")
    with privacy.scope(plan):
        provider(recorder).complete("Resume para Ana Ruiz")
    body = recorder.body
    assert body["x-opp"] == {"entities": [{"type": "PERSON", "value": "Ana Ruiz"}]}
    assert body["messages"][0]["content"] == "Resume para Ana Ruiz"
    # The product's prompt is unchanged: OPP masks, not BizView.
    assert "Ana Ruiz" in body["messages"][0]["content"]
    assert body["max_tokens"] == 1024 and body["model"] == "deepseek-chat"


def test_omitting_max_tokens_leaves_it_out_of_the_opp_body():
    recorder = Recorder(httpx.Response(200, json=ok_body()))
    with privacy.scope(privacy.Plan("analysis", "r")):
        provider(recorder).complete("hola", max_tokens=None)
    assert "max_tokens" not in recorder.body
    assert "x-opp" in recorder.body


def test_system_and_user_messages_keep_their_shape():
    recorder = Recorder(httpx.Response(200, json=ok_body()))
    with privacy.scope(privacy.Plan("analysis", "r")):
        provider(recorder).complete("hola", system="eres un asistente", max_tokens=10)
    assert recorder.body["messages"] == [{"role": "system", "content": "eres un asistente"},
                                         {"role": "user", "content": "hola"}]


def test_no_plan_means_no_request():
    recorder = Recorder(httpx.Response(200, json=ok_body()))
    with pytest.raises(AIError):
        provider(recorder).complete("hola")
    assert recorder.requests == []


def test_an_invalid_mapping_never_reaches_the_network():
    recorder = Recorder(httpx.Response(200, json=ok_body()))
    with privacy.scope(privacy.Plan("analysis", "")):
        with pytest.raises(AIError):
            provider(recorder).complete("hola")
    assert recorder.requests == []


def test_a_mapping_error_from_opp_is_a_controlled_provider_error():
    recorder = Recorder(httpx.Response(400, json={"error": {"type": "opp_error",
                                                            "code": "invalid_map",
                                                            "message": "bad map"}}))
    with privacy.scope(PLAN):
        with pytest.raises(AIError) as e:
            provider(recorder).complete("hola")
    assert e.value.code == "provider_error" and "opp_mapping:invalid_map" in e.value.detail


@pytest.mark.parametrize("status,body,code", [
    (502, {"error": {"code": "upstream_unreachable"}}, "provider_down"),
    (504, {"error": {"code": "upstream_timeout"}}, "provider_down"),
    (502, {"error": {"code": "upstream_invalid_response"}}, "provider_error"),
    (413, {"error": {"code": "body_too_large"}}, "provider_error"),
    (502, {"error": {"code": "upstream_body_too_large"}}, "provider_error"),
    (401, {"error": {"message": "nope"}}, "bad_key"),
    (402, {"error": {"message": "no credit"}}, "no_credit"),
    (404, {"error": {"message": "no such model"}}, "model_not_found"),
    (500, {}, "provider_down"),
])
def test_opp_and_upstream_failures_map_to_the_existing_codes(status, body, code):
    recorder = Recorder(httpx.Response(status, json=body))
    with privacy.scope(PLAN):
        with pytest.raises(AIError) as e:
            provider(recorder).complete("hola")
    assert e.value.code == code


def test_a_timeout_is_provider_down():
    recorder = Recorder(error=httpx.ReadTimeout("slow"))
    with privacy.scope(PLAN):
        with pytest.raises(AIError) as e:
            provider(recorder).complete("hola")
    assert e.value.code == "provider_down"


def test_a_rate_limit_retries_once_through_opp():
    sleeps = []
    recorder = Recorder(httpx.Response(429, headers={"Retry-After": "2"},
                                       json={"error": {"message": "slow down"}}),
                        httpx.Response(200, json=ok_body()))
    client = OPPProvider(settings(), transport=httpx.MockTransport(recorder),
                         sleep=sleeps.append)
    with privacy.scope(PLAN):
        reply = client.complete("hola")
    assert reply.text == "ok"
    assert len(recorder.requests) == 2 and sleeps == [2.0]


def test_an_invalid_upstream_body_is_a_provider_error():
    recorder = Recorder(httpx.Response(200, content=b"not json"))
    with privacy.scope(PLAN):
        with pytest.raises(AIError) as e:
            provider(recorder).complete("hola")
    assert e.value.code == "provider_error"


def test_an_unexpected_choice_shape_is_a_provider_error():
    recorder = Recorder(httpx.Response(200, json={"choices": []}))
    with privacy.scope(PLAN):
        with pytest.raises(AIError) as e:
            provider(recorder).complete("hola")
    assert e.value.code == "provider_error" and "unexpected response shape" in e.value.detail


def test_an_oversized_request_is_refused_here_not_by_opp():
    recorder = Recorder(httpx.Response(200, json=ok_body()))
    small = OPPProvider(settings(opp_max_body_bytes=1024), transport=httpx.MockTransport(recorder))
    with privacy.scope(PLAN):
        with pytest.raises(AIError):
            small.complete("x" * 2000)
    assert recorder.requests == []


def test_the_key_never_appears_in_an_error_detail():
    recorder = Recorder(httpx.Response(500, text=KEY))
    with privacy.scope(PLAN):
        with pytest.raises(AIError) as e:
            provider(recorder).complete("hola")
    assert KEY not in (e.value.detail or "")


# --- the installation's switch ------------------------------------------------------------

def test_ai_without_the_proxy_is_refused():
    with pytest.raises(AIError) as e:
        get_provider(settings(ai_base_url=None))
    assert e.value.code == "not_configured"


def test_anthropic_is_not_proxied_and_is_refused():
    with pytest.raises(AIError) as e:
        get_provider(settings(ai_provider="anthropic"))
    assert e.value.code == "provider_error" and "unsupported_provider" in e.value.detail


def test_the_configured_provider_is_opp():
    provider_ = get_provider(settings())
    assert isinstance(provider_, OPPProvider) and provider_.name == "opp"
    assert provider_.list_models() is None       # OPP exposes no catalogue
    assert isinstance(OPPClient(settings()), OPPClient)


def test_ai_off_is_still_off():
    with pytest.raises(AIError) as e:
        get_provider(settings(ai_provider="none"))
    assert e.value.code == "not_configured"


# --- health -------------------------------------------------------------------------------

def test_probe_reads_opps_health_endpoint():
    seen = []

    def handler(request):
        seen.append(str(request.url))
        return httpx.Response(200, json={"status": "ok"})

    assert probe(settings(), transport=httpx.MockTransport(handler)) is True
    assert seen == ["http://opp:8080/health"]

    # The upstream project documents /healthz; the deployment answers /health. Both work.
    def second(request):
        seen.append(str(request.url))
        if request.url.path == "/health":
            return httpx.Response(404)
        return httpx.Response(200, json={"status": "ok"})

    seen.clear()
    assert probe(settings(), transport=httpx.MockTransport(second)) is True
    assert seen == ["http://opp:8080/health", "http://opp:8080/healthz"]

    assert probe(settings(), transport=httpx.MockTransport(
        lambda r: httpx.Response(200, json={"status": "no"}))) is False
    assert probe(settings(ai_base_url=None)) is False
    assert probe(settings(), transport=httpx.MockTransport(
        lambda r: httpx.Response(500))) is False
