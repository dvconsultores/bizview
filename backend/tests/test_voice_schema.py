"""The closed intent schema and the audio rules (feature 069)."""
import pytest

from app.voice import audio, schema


def test_a_valid_intent_round_trips_with_the_wire_names():
    intent = schema.parse_document({
        "action": "filter", "period": "custom", "from": "2026-12-01", "to": "2026-12-31",
        "filters": [{"dimension": "marca", "values": ["REVEEX"]}],
    })
    doc = intent.to_document()
    assert doc["from"] == "2026-12-01" and doc["to"] == "2026-12-31"
    assert doc["filters"] == [{"dimension": "marca", "values": ["REVEEX"]}]


@pytest.mark.parametrize("document", [
    {"action": "download"},
    {"action": "filter", "filters": [], "extra": 1},
    {"action": "open"},
    {"action": "set", "period": "today", "from": "2026-12-01"},
    {"action": "set", "period": "custom"},
    {"action": "set", "period": "custom", "from": "2026-12-10", "to": "2026-12-01"},
    {"action": "set", "compare": "custom"},
    {"action": "filter", "filters": [{"dimension": "marca", "values": ["x"] * 51}]},
])
def test_invalid_documents_are_rejected(document):
    with pytest.raises(schema.IntentError) as exc:
        schema.parse_document(document)
    assert str(exc.value).startswith("invalid")


def test_unknown_field_and_action_are_rejected():
    with pytest.raises(schema.IntentError):
        schema.parse_document({"action": "set", "period": "mtd", "download": True})
    with pytest.raises(schema.IntentError):
        schema.parse_document({"action": "theme"})


def test_a_custom_range_longer_than_three_years_is_rejected():
    with pytest.raises(schema.IntentError):
        schema.parse_document({"action": "set", "period": "custom",
                               "from": "2020-01-01", "to": "2026-12-31"})


def test_dates_are_real_calendar_dates():
    with pytest.raises(schema.IntentError):
        schema.parse_document({"action": "set", "period": "custom",
                               "from": "2026-02-30", "to": "2026-03-01"})


# --- audio --------------------------------------------------------------------------------------

def _wav(seconds: float) -> bytes:
    import struct
    frames = b"\x00\x00" * int(16000 * seconds)
    return (b"RIFF" + struct.pack("<I", 36 + len(frames)) + b"WAVEfmt " +
            struct.pack("<IHHIIHH", 16, 1, 1, 16000, 32000, 2, 16) +
            b"data" + struct.pack("<I", len(frames)) + frames)


def test_wav_is_accepted_and_its_duration_is_read():
    assert audio.sniff(_wav(1)) == "wav"
    assert 950 <= (audio.wav_duration_ms(_wav(1)) or 0) <= 1050
    assert audio.check(_wav(1), 1000) == "wav"


def test_ogg_requires_the_declared_duration():
    assert audio.sniff(b"OggS" + b"\x00" * 40) == "opus"
    assert audio.check(b"OggS" + b"\x00" * 40, 1200) == "opus"
    with pytest.raises(audio.AudioError):
        audio.check(b"OggS" + b"\x00" * 40, None)


@pytest.mark.parametrize("data,declared,reason", [
    (b"", 1000, "empty_audio"),
    (b"not audio at all", 1000, "unsupported_audio"),
    (b"OggS" + b"\x00" * 40, 20_001, "audio_too_long"),
    (b"x" * (audio.MAX_BYTES + 1), 1000, "audio_too_large"),
])
def test_bad_clips_are_refused(data, declared, reason):
    with pytest.raises(audio.AudioError) as exc:
        audio.check(data, declared)
    assert exc.value.reason == reason


def test_twenty_seconds_is_the_ceiling():
    assert audio.check(_wav(20), 20_000) == "wav"
