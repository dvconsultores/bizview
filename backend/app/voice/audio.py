"""What the product accepts as a voice clip (feature 069).

The provider accepts 16-bit PCM WAV or Ogg Opus (detected from the bytes) up to 8 MiB / 120 s. The
product is stricter on purpose: a command is one short sentence, so 1 MiB and 20 s are refused
before upload. The browser enforces the same numbers; this module is the server's own check, since
a client is never trusted.
"""
from __future__ import annotations

import struct

MAX_BYTES = 1_048_576
MAX_MS = 20_000


class AudioError(ValueError):
    def __init__(self, reason: str) -> None:
        self.reason = reason
        super().__init__(reason)


def sniff(data: bytes) -> str:
    """`wav` or `opus` from the magic bytes; anything else is refused."""
    if len(data) >= 12 and data[0:4] == b"RIFF" and data[8:12] == b"WAVE":
        return "wav"
    if len(data) >= 4 and data[0:4] == b"OggS":
        return "opus"
    raise AudioError("unsupported_audio")


def wav_duration_ms(data: bytes) -> int | None:
    """The declared duration of a PCM WAV, or None when its header is not readable.

    Best effort: the provider returns the authoritative `duration_ms`; this is only used to refuse
    an obviously too-long clip before spending the request.
    """
    if len(data) < 44:
        return None
    try:
        channels, rate, bits = struct.unpack("<H", data[22:24])[0], \
            struct.unpack("<I", data[24:28])[0], struct.unpack("<H", data[34:36])[0]
        data_size = struct.unpack("<I", data[40:44])[0]
        if rate <= 0 or channels <= 0 or bits <= 0:
            return None
        seconds = data_size / (rate * channels * (bits // 8))
        return int(seconds * 1000)
    except (struct.error, ZeroDivisionError):
        return None


def check(data: bytes, declared_ms: int | None) -> str:
    """Validate one clip and return its container (`wav`/`opus`). Raises AudioError."""
    if not data:
        raise AudioError("empty_audio")
    if len(data) > MAX_BYTES:
        raise AudioError("audio_too_large")
    kind = sniff(data)
    duration = declared_ms
    if duration is None and kind == "wav":
        duration = wav_duration_ms(data)
    if duration is None:
        raise AudioError("missing_duration")
    if duration <= 0:
        raise AudioError("empty_audio")
    if duration > MAX_MS:
        raise AudioError("audio_too_long")
    return kind


def content_type(kind: str) -> str:
    return "audio/wav" if kind == "wav" else "audio/ogg"


def file_name(kind: str) -> str:
    return "command.wav" if kind == "wav" else "command.ogg"
