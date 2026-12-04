"""The DeepSeek ASR/TTS adapter (feature 069): status mapping and redaction, no network."""
import httpx
import pytest
from pydantic import SecretStr

from app.config import Settings
from app.voice.provider import DeepSeekProvider, VoiceError


def settings() -> Settings:
    return Settings(database_url_bi="postgresql://u:p@127.0.0.1:5432/db",
                    voice_provider="deepseek", voice_api_key=SecretStr("sk-secret"))


def provider(handler) -> DeepSeekProvider:
    return DeepSeekProvider(settings(), transport=httpx.MockTransport(handler))


def test_asr_success_returns_text_and_duration():
    def handler(request: httpx.Request):
        assert request.url.path == "/v1/tools/asr"
        assert request.headers["authorization"] == "Bearer sk-secret"
        return httpx.Response(200, json={"request_id": "r", "text": " hola ", "duration_ms": 1200})

    result = provider(handler).transcribe(b"OggS" + b"\x00" * 20,
                                          filename="c.ogg", content_type="audio/ogg")
    assert result.text == "hola" and result.duration_ms == 1200


@pytest.mark.parametrize("status,code", [
    (400, "invalid_audio"), (401, "bad_key"), (402, "no_credit"), (413, "audio_too_large"),
    (429, "rate_limited"), (503, "unavailable"), (504, "timeout"), (500, "provider_error"),
])
def test_asr_statuses_map_to_codes(status, code):
    def handler(request: httpx.Request):
        return httpx.Response(status, text="provider said no")

    with pytest.raises(VoiceError) as exc:
        provider(handler).transcribe(b"OggS" + b"\x00" * 20, filename="c.ogg",
                                     content_type="audio/ogg")
    assert exc.value.code == code


def test_asr_429_reports_retry_after_and_redacts_the_key():
    def handler(request: httpx.Request):
        return httpx.Response(429, headers={"Retry-After": "3"}, text="too many sk-secret")

    with pytest.raises(VoiceError) as exc:
        provider(handler).transcribe(b"OggS" + b"\x00" * 20, filename="c.ogg",
                                     content_type="audio/ogg")
    assert exc.value.retry_after == 3
    assert "sk-secret" not in (exc.value.detail or "")


def test_asr_timeout_maps_to_timeout():
    def handler(request: httpx.Request):
        raise httpx.ReadTimeout("slow", request=request)

    with pytest.raises(VoiceError) as exc:
        provider(handler).transcribe(b"OggS" + b"\x00" * 20, filename="c.ogg",
                                     content_type="audio/ogg")
    assert exc.value.code == "timeout"


def test_tts_returns_wav_and_refuses_bad_statuses():
    def ok(request: httpx.Request):
        assert request.url.path == "/v1/tools/tts"
        return httpx.Response(200, content=b"RIFF" + b"\x00" * 40)

    assert provider(ok).synthesize("hola").startswith(b"RIFF")

    def bad(request: httpx.Request):
        return httpx.Response(504, text="slow")

    with pytest.raises(VoiceError) as exc:
        provider(bad).synthesize("hola")
    assert exc.value.code == "timeout"
