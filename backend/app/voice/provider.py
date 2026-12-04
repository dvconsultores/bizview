"""The speech provider adapter (feature 069).

One small interface — `transcribe` and `synthesize` — so another provider can be added without
touching the service. DeepSeek is the first implementation; `fake` exists only under
`BIZVIEW_TEST_HOOKS=1` for the e2e harness.

The key is read from settings and never leaves this module: errors are redacted before they are
logged, audited or returned.
"""
from __future__ import annotations

import io
import struct
import time
from collections.abc import Callable
from dataclasses import dataclass
from typing import Protocol

import httpx

from app.config import Settings

MAX_RETRY_AFTER = 10.0


class VoiceError(Exception):
    """A provider failure with a stable code and the provider's own (redacted) words."""

    def __init__(self, code: str, detail: str | None = None,
                 retry_after: float | None = None) -> None:
        self.code = code
        self.detail = detail
        self.retry_after = retry_after
        super().__init__(code)


@dataclass(frozen=True)
class Transcript:
    text: str
    duration_ms: int
    request_id: str | None = None


class VoiceProvider(Protocol):
    name: str

    def transcribe(self, data: bytes, *, filename: str, content_type: str) -> Transcript: ...

    def synthesize(self, text: str, *, voice_id: str = "stella") -> bytes: ...


def _redact(text: str, key: str | None, limit: int = 200) -> str:
    if key:
        text = text.replace(key, "***")
    return text if len(text) <= limit else text[: limit - 1] + "…"


def _retry_after(headers) -> float | None:
    header = headers.get("Retry-After") if headers else None
    if header is None:
        return None
    try:
        value = float(header)
    except ValueError:
        return None
    return min(value, MAX_RETRY_AFTER) if value >= 0 else None


_ASR_ERRORS = {400: "invalid_audio", 401: "bad_key", 402: "no_credit", 403: "bad_key",
               408: "timeout", 413: "audio_too_large", 429: "rate_limited",
               503: "unavailable", 504: "timeout"}
_TTS_ERRORS = {400: "invalid_reply", 401: "bad_key", 402: "no_credit", 403: "bad_key",
               429: "rate_limited", 503: "unavailable", 504: "timeout"}


class DeepSeekProvider:
    name = "deepseek"

    def __init__(self, settings: Settings, transport: httpx.BaseTransport | None = None,
                 sleep: Callable[[float], None] = time.sleep) -> None:
        key = settings.voice_key
        if key is None or not settings.voice_key_configured:
            raise VoiceError("no_key")
        self._key = key.get_secret_value()
        self._base = settings.voice_base_url.rstrip("/")
        self._sleep = sleep
        self._client = httpx.Client(base_url=self._base,
                                    headers={"Authorization": f"Bearer {self._key}"},
                                    timeout=settings.voice_timeout_seconds,
                                    transport=transport)

    # --- speech to text ---------------------------------------------------------------------
    def transcribe(self, data: bytes, *, filename: str, content_type: str) -> Transcript:
        try:
            response = self._client.post("/v1/tools/asr",
                                         files={"file": (filename, data, content_type)})
        except httpx.TimeoutException as exc:
            raise VoiceError("timeout", _redact(f"{type(exc).__name__}", self._key)) from None
        except httpx.TransportError as exc:
            raise VoiceError("unavailable", _redact(str(exc), self._key)) from None
        if response.status_code >= 400:
            code = _ASR_ERRORS.get(response.status_code, "provider_error")
            raise VoiceError(code, _redact(f"HTTP {response.status_code}: {response.text}",
                                           self._key),
                             retry_after=_retry_after(response.headers))
        try:
            body = response.json()
        except ValueError:
            raise VoiceError("provider_error", "unexpected response shape") from None
        text = body.get("text")
        duration = body.get("duration_ms")
        if not isinstance(text, str) or not isinstance(duration, int):
            raise VoiceError("provider_error", "unexpected response shape")
        return Transcript(text=text.strip(), duration_ms=max(0, duration),
                          request_id=body.get("request_id"))

    # --- text to speech ---------------------------------------------------------------------
    def synthesize(self, text: str, *, voice_id: str = "stella") -> bytes:
        try:
            response = self._client.post("/v1/tools/tts",
                                         json={"text": text, "voice_id": voice_id,
                                               "format": "wav", "filter_markdown": True})
        except httpx.TimeoutException as exc:
            raise VoiceError("timeout", _redact(f"{type(exc).__name__}", self._key)) from None
        except httpx.TransportError as exc:
            raise VoiceError("unavailable", _redact(str(exc), self._key)) from None
        if response.status_code >= 400:
            code = _TTS_ERRORS.get(response.status_code, "provider_error")
            raise VoiceError(code, _redact(f"HTTP {response.status_code}: {response.text}",
                                           self._key),
                             retry_after=_retry_after(response.headers))
        audio = response.content
        if not audio or not audio.startswith(b"RIFF"):
            raise VoiceError("provider_error", "unexpected response shape")
        return audio


# --- fake (test hooks only) -----------------------------------------------------------------

FAKE = {"transcript": "ventas por marca de diciembre comparado con el mes pasado"}


def set_fake_transcript(text: str) -> None:
    assert text is not None
    FAKE["transcript"] = text


def reset_fake() -> None:
    FAKE["transcript"] = "ventas por marca de diciembre comparado con el mes pasado"


class FakeProvider:
    """Deterministic ASR/TTS for the e2e harness; it never touches the network."""

    name = "fake"

    def transcribe(self, data: bytes, *, filename: str, content_type: str) -> Transcript:
        return Transcript(text=FAKE["transcript"], duration_ms=1500, request_id="fake")

    def synthesize(self, text: str, *, voice_id: str = "stella") -> bytes:
        # 0.2 s of silence: a valid 16 kHz mono 16-bit WAV.
        frames = b"\x00\x00" * 3200
        output = io.BytesIO()
        output.write(b"RIFF")
        output.write(struct.pack("<I", 36 + len(frames)))
        output.write(b"WAVEfmt ")
        output.write(struct.pack("<IHHIIHH", 16, 1, 1, 16000, 32000, 2, 16))
        output.write(b"data")
        output.write(struct.pack("<I", len(frames)))
        output.write(frames)
        return output.getvalue()


def get_provider(settings: Settings,
                 transport: httpx.BaseTransport | None = None) -> VoiceProvider:
    """The configured speech provider, or VoiceError('not_configured')."""
    if settings.voice_provider == "none" or not settings.voice_available:
        raise VoiceError("not_configured")
    if settings.voice_provider == "fake":
        return FakeProvider()
    return DeepSeekProvider(settings, transport=transport)
