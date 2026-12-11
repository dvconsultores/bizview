"""Feature 078: streaming relay — OPP restores before sending, so the bytes are final."""
import json

import httpx
import pytest

from app.ai import AIError, privacy
from app.ai.opp import OPPClient
from tests.test_opp_client import settings

pytestmark = pytest.mark.nodatabase

PLAN = privacy.Plan("analysis", "report-1")
SSE = {"content-type": "text/event-stream"}
BODY = {"model": "deepseek-chat", "messages": [{"role": "user", "content": "hola"}]}


class Streaming:
    """An OPP stub that answers `iter_raw()` with the exact chunks a real stream carries."""

    def __init__(self, *chunks, status=200, headers=None, body=None):
        self.chunks = chunks
        self.status = status
        self.headers = headers or SSE
        self.body = body
        self.requests: list[httpx.Request] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        if self.body is not None:
            return httpx.Response(self.status, headers=self.headers, content=self.body)
        return httpx.Response(self.status, headers=self.headers, content=iter(self.chunks))


def client_stream(streaming, plan=PLAN):
    client = OPPClient(settings(), transport=httpx.MockTransport(streaming))
    return client.stream(BODY, plan)


def relay(streaming) -> bytes:
    return b"".join(client_stream(streaming))


def test_a_stream_is_relayed_byte_for_byte():
    chunks = [b'data: {"choices":[{"delta":{"content":"hola "}}]}\n\n',
              b'data: {"choices":[{"delta":{"content":"mundo"}}]}\n\n',
              b"data: [DONE]\n\n"]
    with privacy.scope(PLAN):
        assert relay(Streaming(*chunks)) == b"".join(chunks)


def test_a_placeholder_split_across_events_stays_in_order():
    # OPP restores the value before it answers; the relay must not join, re-chunk or reorder.
    chunks = [b'data: {"choices":[{"delta":{"content":"[PERSON_"}}]}\n\n',
              b'data: {"choices":[{"delta":{"content":"4821]"}}]}\n\n',
              b"data: [DONE]\n\n"]
    with privacy.scope(PLAN):
        assert relay(Streaming(*chunks)) == b"".join(chunks)


def test_a_utf8_character_split_across_chunks_is_not_decoded():
    chunks = [b'data: {"x":"caf\xc3', b'\xa9"}\n\n']
    with privacy.scope(PLAN):
        assert relay(Streaming(*chunks)) == b"".join(chunks)


def test_tool_call_arguments_and_refusal_are_relayed_verbatim():
    chunks = [b'data: {"choices":[{"delta":{"refusal":"no puedo"}}]}\n\n',
              b'data: {"choices":[{"delta":{"tool_calls":[{"function":'
              b'{"arguments":"{\\"cliente\\":\\"[PERSON_1]\\"}"}}]}}]}\n\n',
              b"data: [DONE]\n\n"]
    with privacy.scope(PLAN):
        assert relay(Streaming(*chunks)) == b"".join(chunks)


def test_non_json_event_data_passes_through():
    chunks = [b": keep-alive\n\n", b"event: ping\ndata: not-json\n\n"]
    with privacy.scope(PLAN):
        assert relay(Streaming(*chunks)) == b"".join(chunks)


def test_the_stream_request_asks_opp_for_a_stream():
    streaming = Streaming(b"data: [DONE]\n\n")
    with privacy.scope(PLAN):
        relay(streaming)
    body = json.loads(streaming.requests[0].content)
    assert body["stream"] is True and "x-opp" in body
    assert str(streaming.requests[0].url).endswith("/v1/chat/completions")


def test_a_stream_error_before_the_first_event_is_controlled():
    streaming = Streaming(status=502, body=json.dumps(
        {"error": {"code": "upstream_unreachable"}}).encode())
    with privacy.scope(PLAN):
        with pytest.raises(AIError) as e:
            relay(streaming)
    assert e.value.code == "provider_down"


def test_an_invalid_mapping_starts_no_stream():
    streaming = Streaming(b"data: [DONE]\n\n")
    with pytest.raises(AIError):
        list(client_stream(streaming, privacy.Plan("analysis", "")))
    assert streaming.requests == []


def test_an_empty_stream_is_empty():
    with privacy.scope(PLAN):
        assert relay(Streaming()) == b""


def test_a_disconnect_after_the_first_event_reads_no_more():
    consumed: list[int] = []

    def handler(request: httpx.Request) -> httpx.Response:
        def chunks():
            consumed.append(1)
            yield b'data: {"choices":[{"delta":{"content":"uno"}}]}\n\n'
            raise AssertionError("the relay must stop with its consumer")

        return httpx.Response(200, headers=SSE, content=chunks())

    client = OPPClient(settings(), transport=httpx.MockTransport(handler))
    with privacy.scope(PLAN):
        for _ in client.stream(BODY, PLAN):
            break
    assert consumed == [1]
