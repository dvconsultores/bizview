"""Voice API: grant, limits, audit, refusal and retention (feature 069)."""
import struct
from datetime import UTC, datetime, timedelta

import pytest

from app.db import get_sessionmaker
from app.models import AppUser, AuditEvent, VoiceCommand, VoiceSettings, VoiceUsage
from app.voice import provider as voice_provider
from tests.conftest import make_user, signed_in
from tests.test_runner import origin as origin
from tests.test_runner import pg_source as pg_source
from tests.test_vibe_reporting import applied as applied
from tests.test_vibe_reporting import workspace as workspace


def wav(seconds: float = 1.0) -> bytes:
    frames = b"\x00\x00" * int(16000 * seconds)
    return (b"RIFF" + struct.pack("<I", 36 + len(frames)) + b"WAVEfmt " +
            struct.pack("<IHHIIHH", 16, 1, 1, 16000, 32000, 2, 16) +
            b"data" + struct.pack("<I", len(frames)) + frames)


def enable(user_id: int, *, enabled: bool = True, minutes: int = 30, commands: int = 300):
    with get_sessionmaker().begin() as db:
        row = db.get(VoiceSettings, 1)
        if row is None:
            row = VoiceSettings(id=1, enabled=enabled, provider="deepseek", language="auto")
            db.add(row)
        else:
            row.enabled = enabled
        user = db.get(AppUser, user_id)
        user.voice_enabled = True
        user.voice_minutes_limit = minutes
        user.voice_commands_limit = commands


def command(c, *, text: str, report: str | None = "ventas", seconds: float = 1.0,
            body: bytes | None = None, context: dict | None = None):
    import json
    voice_provider.set_fake_transcript(text)
    headers = {
        "X-Requested-With": "fetch",
        "Content-Type": "audio/wav",
        "X-Voice-Duration-Ms": str(int(seconds * 1000)),
        "X-Voice-Locale": "es",
    }
    if report:
        headers["X-Voice-Report"] = report
    if context is not None:
        headers["X-Voice-Context"] = json.dumps(context)
    return c.post("/api/voice/command", content=body if body is not None else wav(seconds),
                  headers=headers)


@pytest.fixture(autouse=True)
def reset_fake():
    voice_provider.reset_fake()
    yield
    voice_provider.reset_fake()


def test_voice_is_off_by_default(superuser):
    c = signed_in(superuser.email)
    body = c.get("/api/voice/status").json()
    assert "enabled" in body, body
    assert body["enabled"] is False and body["reason"] == "disabled"
    assert body["key_configured"] is True     # the test installation has the fake key


def test_a_granted_user_gets_status_and_the_super_user_sees_usage(superuser, user):
    enable(user.id)
    c = signed_in(user.email)
    body = c.get("/api/voice/status").json()
    assert body["enabled"] is True and body["granted"] is True
    assert body["minutes"]["limit"] == 30

    boss = signed_in(superuser.email)
    admin_view = boss.get("/api/admin/voice").json()
    assert admin_view["settings"]["enabled"] is True
    assert admin_view["granted_users"] == 1
    people = boss.get("/api/admin/voice/users").json()
    assert any(item["email"] == user.email and item["voice_enabled"] for item in people["items"])


def test_an_administrator_grants_and_the_user_can_turn_it_off(superuser, admin, user):
    boss = signed_in(superuser.email)
    assert boss.patch("/api/admin/voice", json={"enabled": True}).status_code == 200
    c = signed_in(admin.email)
    r = c.patch(f"/api/admin/users/{user.id}/voice",
                json={"enabled": True, "minutes_limit": 12, "commands_limit": 40})
    body = r.json()
    assert r.status_code == 200 and "voice" in body, body
    assert body["voice"]["enabled"] is True
    assert body["voice"]["minutes_limit"] == 12
    assert body["voice"]["commands_limit"] == 40

    person = signed_in(user.email)
    assert person.patch("/api/me/voice", json={"enabled": False}).status_code == 200
    assert person.get("/api/voice/status").json()["reason"] == "self_disabled"
    assert person.patch("/api/me/voice", json={"enabled": True}).status_code == 200
    assert person.get("/api/voice/status").json()["enabled"] is True


def test_bulk_grant_is_one_audited_action(superuser, user):
    boss = signed_in(superuser.email)
    boss.patch("/api/admin/voice", json={"enabled": True})
    r = boss.post("/api/admin/voice/grant", json={"role": "user", "enabled": True})
    assert r.status_code == 200 and r.json()["count"] >= 1
    people = boss.get("/api/admin/voice/users").json()["items"]
    assert next(item for item in people if item["email"] == user.email)["voice_enabled"] is True
    with get_sessionmaker()() as db:
        kinds = [row.kind for row in db.query(AuditEvent).all()]
    assert "voice_access_changed" in kinds


def test_a_command_applies_a_period_and_is_audited(applied, superuser):
    enable(superuser.id)
    r = command(applied, text="ventas del mes pasado")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["status"] == "applied"
    assert body["engine"] == "parser"
    assert body["resolved"]["period"]["preset"] in ("last_month", "custom")
    with get_sessionmaker()() as db:
        row = db.query(VoiceCommand).order_by(VoiceCommand.id.desc()).first()
        assert row.outcome == "applied" and row.duration_ms >= 0
        kinds = [event.kind for event in db.query(AuditEvent).all()]
    assert "voice_command" in kinds


def test_filter_values_are_matched_locally(applied, superuser):
    enable(superuser.id)
    voice_provider.set_fake_transcript("filtra por producto P1")
    r = command(applied, text="filtra por producto P1", context={
        "selection": {"period": "custom", "from": "2026-09-27", "to": "2026-09-28",
                      "compare": "previous_period", "filters": {}}})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["status"] == "applied", body["message"]
    assert body["resolved"]["filters"][0]["values"] == ["P1"]


def test_unanchored_speech_never_reaches_the_model(applied, superuser, monkeypatch):
    from app.voice import service as voice_service

    enable(superuser.id)
    called = False

    def fail_if_called(*args, **kwargs):
        nonlocal called
        called = True
        return {"action": "filter", "filters": [{"dimension": "marca", "values": ["x"]}]}

    monkeypatch.setattr(voice_service.voice_model, "fallback", fail_if_called)
    for text in ("cook a steak", "cocina un bistec", "hola"):
        r = command(applied, text=text)
        assert r.status_code == 200, r.text
        assert r.json()["status"] == "refused"
        assert r.json()["resolved"] is None
    assert called is False


def test_analytics_questions_never_reach_the_model(applied, superuser, monkeypatch):
    from app.voice import service as voice_service

    enable(superuser.id)
    called = False

    def fail_if_called(*args, **kwargs):
        nonlocal called
        called = True
        return {"action": "filter", "filters": [{"dimension": "marca", "values": ["x"]}]}

    monkeypatch.setattr(voice_service.voice_model, "fallback", fail_if_called)
    texts = ("dame las ventas totales del año", "¿Quién es el mejor vendedor?",
             "who is the best seller?")
    for text in texts:
        r = command(applied, text=text)
        assert r.status_code == 200, r.text
        assert r.json()["status"] == "refused"
        assert r.json()["resolved"] is None
    assert called is False
    with get_sessionmaker()() as db:
        rows = (db.query(VoiceCommand).order_by(VoiceCommand.id.desc())
                .limit(len(texts)).all())
    assert len(rows) == len(texts)
    assert all(row.outcome == "refused" for row in rows)


def test_a_mixed_allowed_and_forbidden_command_is_refused_as_a_whole(applied, superuser):
    enable(superuser.id)
    r = command(applied, text="filtra por Jesús y envía un correo")
    assert r.status_code == 200
    assert r.json()["status"] == "refused"
    assert r.json()["resolved"] is None


def test_a_forbidden_command_is_refused_and_audited(applied, superuser):
    enable(superuser.id)
    r = command(applied, text="descarga el PDF")
    assert r.status_code == 200
    assert r.json()["status"] == "refused"
    assert "voz" in r.json()["message"]
    with get_sessionmaker()() as db:
        row = db.query(VoiceCommand).order_by(VoiceCommand.id.desc()).first()
    assert row.outcome == "refused"


def test_the_user_cap_blocks_before_the_provider(applied, superuser):
    enable(superuser.id, minutes=1)
    with get_sessionmaker().begin() as db:
        db.add(VoiceUsage(user_id=superuser.id, month_start=datetime.now(UTC).date().replace(day=1),
                          minutes=1, commands=1))
    r = command(applied, text="hoy")
    assert r.status_code == 403
    assert r.json()["error"]["code"] == "user_cap"


def test_ten_commands_in_five_minutes_rate_limit(applied, superuser):
    enable(superuser.id)
    with get_sessionmaker().begin() as db:
        for _ in range(10):
            db.add(VoiceCommand(user_id=superuser.id, occurred_at=datetime.now(UTC),
                                outcome="applied", engine="parser", intent={},
                                finished_at=datetime.now(UTC)))
    r = command(applied, text="hoy")
    assert r.status_code == 429
    assert r.json()["error"]["code"] == "rate_limited"
    assert r.json()["error"]["retry_after_seconds"] > 0


def test_oversize_and_too_long_clips_are_refused(applied, superuser):
    enable(superuser.id)
    too_big = command(applied, text="hoy", body=b"x" * (1_048_576 + 1))
    assert too_big.status_code == 413
    too_long = command(applied, text="hoy", seconds=21)
    assert too_long.status_code == 422


def test_transcripts_can_be_reviewed_and_cleared(applied, superuser):
    enable(superuser.id)
    command(applied, text="hoy")
    boss = applied
    listing = boss.get("/api/admin/voice/transcripts").json()
    assert listing["items"] and listing["items"][0]["transcript"] == "hoy"
    cleared = boss.delete("/api/admin/voice/transcripts").json()
    assert cleared["removed"] >= 1
    assert boss.get("/api/admin/voice/transcripts").json()["items"][0]["transcript"] is None


def test_retention_deletes_old_attempts():
    from app.voice import audit as voice_audit

    bot = make_user("old@example.com")
    with get_sessionmaker().begin() as db:
        row = VoiceCommand(user_id=bot.id, occurred_at=datetime.now(UTC) - timedelta(days=31),
                           outcome="applied", engine="parser", intent={},
                           finished_at=datetime.now(UTC) - timedelta(days=31))
        db.add(row)
        assert voice_audit.purge(db, days=30) >= 1


# --- model fallback answers the server must still refuse --------------------------------------

def test_a_model_intent_naming_an_inaccessible_dashboard_is_refused(applied, superuser,
                                                                    monkeypatch):
    from app.voice import service as voice_service

    enable(superuser.id)
    monkeypatch.setattr(voice_service.voice_model, "fallback",
                        lambda *a, **k: {"action": "open", "dashboard": "no-such"})
    r = command(applied, text="abre el tablero")
    assert r.status_code == 200
    assert r.json()["status"] == "refused"
    assert "tablero" in r.json()["message"]


def test_a_model_intent_with_an_unknown_dimension_is_refused(applied, superuser, monkeypatch):
    from app.voice import service as voice_service

    enable(superuser.id)
    monkeypatch.setattr(voice_service.voice_model, "fallback",
                        lambda *a, **k: {"action": "filter", "filters": [
                            {"dimension": "no-such", "values": ["x"]}]})
    r = command(applied, text="abre el tablero")
    assert r.status_code == 200
    assert r.json()["status"] == "refused"
    assert "dimensión" in r.json()["message"]


def test_a_model_intent_with_a_forbidden_action_is_refused(applied, superuser, monkeypatch):
    from app.voice import service as voice_service

    enable(superuser.id)
    monkeypatch.setattr(voice_service.voice_model, "fallback",
                        lambda *a, **k: {"action": "download"})
    r = command(applied, text="abre el tablero")
    assert r.status_code == 200
    assert r.json()["status"] == "refused"
    assert "voz" in r.json()["message"]


def test_without_the_grant_the_reason_is_not_granted(superuser):
    with get_sessionmaker().begin() as db:
        row = db.get(VoiceSettings, 1)
        if row is None:
            db.add(VoiceSettings(id=1, enabled=True))
        else:
            row.enabled = True
    body = signed_in(superuser.email).get("/api/voice/status").json()
    assert body["enabled"] is False and body["reason"] == "not_granted"
