"""Analytics API: separate status, current-scope answer and one audit row (feature 076)."""
import struct
from types import SimpleNamespace

import pytest

from app.analytics import audit as analytics_audit
from app.analytics import service as analytics_service
from app.analytics import settings as analytics_settings
from app.db import get_sessionmaker
from app.models import AnalyticsAttempt, AnalyticsSettings, AppUser, AuditEvent
from tests.conftest import signed_in
from tests.test_runner import origin as origin
from tests.test_runner import pg_source as pg_source
from tests.test_vibe_reporting import applied as applied
from tests.test_vibe_reporting import workspace as workspace


def enable(user_id: int):
    with get_sessionmaker().begin() as db:
        row = db.get(AnalyticsSettings, 1)
        if row is None:
            row = AnalyticsSettings(id=1, enabled=True)
            db.add(row)
        else:
            row.enabled = True
        user = db.get(AppUser, user_id)
        user.analytics_enabled = True


def fake_provider(monkeypatch):
    settings = SimpleNamespace(voice_available=True, ai_enabled=True,
                               timezone="America/Bogota", voice_provider="fake")
    monkeypatch.setattr("app.analytics.settings.get_settings", lambda: settings)
    monkeypatch.setattr("app.analytics.service.get_settings", lambda: settings)


SELECTION = {"period": "custom", "from": "2026-09-27", "to": "2026-09-28",
             "compare": "previous_period"}


def ask(c, question: str, report: str = "ventas"):
    return c.post("/api/analytics/ask", json={
        "question": question,
        "report_id": report,
        "selection": SELECTION,
        "locale": "es",
    })


def test_analytics_is_off_by_default(superuser):
    c = signed_in(superuser.email)
    body = c.get("/api/analytics/status").json()
    assert body["enabled"] is False
    assert body["reason"] == "disabled"


def test_a_total_question_uses_the_report_and_is_audited(applied, superuser, monkeypatch):
    enable(superuser.id)
    fake_provider(monkeypatch)
    c = applied
    r = ask(c, "¿Cuál es el total de ventas netas este mes?")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["status"] == "answered", body
    assert body["scope"]["report"]["id"] == "ventas"
    assert body["scope"]["selection"]["period"] == "custom"
    assert body["facts"] and body["facts"][0]["metric"] == "net_sales"
    with get_sessionmaker()() as db:
        assert db.query(AnalyticsAttempt).count() == 1
        assert db.query(AuditEvent).filter(AuditEvent.kind == "analytics_question").count() == 1


def test_jesus_castellano_answer_and_filter_request_are_supported(applied, superuser, monkeypatch):
    enable(superuser.id)
    fake_provider(monkeypatch)
    monkeypatch.setattr(analytics_service.engine, "filter_options",
                        lambda ctx, dim, *args, **kwargs: (
                            ["Jesús Castellano"] if dim == "product" else [], False))
    monkeypatch.setattr(analytics_service.facts, "build_facts", lambda ctx, query, sel, filters, tz,
                        locale="es": analytics_service.facts.Facts([
                            {"metric": "net_sales", "label": "Ventas netas", "format": "currency",
                             "better": "higher", "value": 165502.98, "previous": None,
                             "change_pct": None, "change_new": False, "dimension": None,
                             "key": None, "share": None}], method="aggregate"))
    r = ask(applied, "dame el total de venta de jesús castellano")
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "answered", r.json()
    assert r.json()["facts"][0]["value"] == 165502.98
    r = ask(applied, "filtra por jesús castellano")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["status"] == "answered", body
    assert body["scope"]["filters"] == [{"dimension": "product", "label": "Producto",
                                             "values": ["Jesús Castellano"]}]


def test_a_ranking_uses_the_report_dimension(applied, superuser, monkeypatch):
    enable(superuser.id)
    fake_provider(monkeypatch)
    r = ask(applied, "top 5 products by net sales")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["status"] == "answered", body
    assert body["facts"] and body["facts"][0]["metric"] == "net_sales"
    assert body["facts"][0]["dimension"] == "product"


def wav(seconds: float = 1.0) -> bytes:
    frames = b"\x00\x00" * int(16000 * seconds)
    return (b"RIFF" + struct.pack("<I", 36 + len(frames)) + b"WAVEfmt " +
            struct.pack("<IHHIIHH", 16, 1, 1, 16000, 32000, 2, 16) +
            b"data" + struct.pack("<I", len(frames)) + frames)


def test_an_audio_question_uses_the_fake_asr(applied, superuser, monkeypatch):
    from app.voice import provider as voice_provider
    enable(superuser.id)
    fake_provider(monkeypatch)
    voice_provider.set_fake_transcript("top 5 products by net sales")
    r = applied.post("/api/analytics/ask/audio", content=wav(),
                     headers={"X-Requested-With": "fetch", "Content-Type": "audio/wav",
                              "X-Analytics-Duration-Ms": "1000",
                              "X-Analytics-Report": "ventas",
                              "X-Analytics-Selection": '{"period":"custom",'
                              '"from":"2026-09-27","to":"2026-09-28"}',
                              "X-Analytics-Locale": "es"})
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "answered", r.text
    voice_provider.reset_fake()


def test_grants_and_self_off_are_separate(superuser, user):
    from tests.conftest import signed_in
    boss = signed_in(superuser.email)
    assert boss.patch("/api/admin/analytics", json={"enabled": True}).status_code == 200
    r = boss.patch(f"/api/admin/users/{user.id}/analytics",
                   json={"enabled": True, "questions_limit": 12})
    assert r.status_code == 200, r.text
    assert r.json()["user"]["analytics_enabled"] is True
    person = signed_in(user.email)
    assert person.patch("/api/me/analytics", json={"enabled": False}).status_code == 200
    assert person.get("/api/analytics/status").json()["reason"] == "self_disabled"


def test_a_follow_up_can_preserve_the_previous_scope(applied, superuser):
    enable(superuser.id)
    first = ask(applied, "¿Cuál es el total de ventas netas este mes?")
    assert first.status_code == 200, first.text
    scope = first.json()["scope"]
    r = applied.post("/api/analytics/ask", json={
        "question": "¿Y el total de ventas netas?",
        "report_id": "ventas",
        "selection": {"period": "mtd"},
        "previous_scope": scope,
        "locale": "es",
    })
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["status"] == "answered", body
    assert body["scope"]["selection"]["period"] == "custom"
    assert body["scope"]["selection"]["current"] == scope["selection"]["current"]


def test_a_forged_previous_scope_cannot_widen_the_current_selection(applied, superuser):
    enable(superuser.id)
    forged = {"report": {"id": "otro"}, "selection": {"period": "ytd",
              "current": {"from": "2020-01-01", "to": "2026-12-31"}, "compare": "none"},
              "filters": []}
    r = applied.post("/api/analytics/ask", json={
        "question": "total de ventas netas", "report_id": "ventas",
        "selection": SELECTION, "previous_scope": forged, "locale": "es"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["status"] == "answered", body
    assert body["scope"]["report"]["id"] == "ventas"
    assert body["scope"]["selection"]["current"] == {"from": "2026-09-27", "to": "2026-09-28"}


def test_a_forged_date_scope_cannot_widen_a_previous_answer(applied, superuser):
    enable(superuser.id)
    first = ask(applied, "¿Cuál es el total de ventas netas este mes?")
    assert first.status_code == 200, first.text
    scope = first.json()["scope"]
    forged = {**scope, "selection": {**scope["selection"],
              "current": {"from": "2020-01-01", "to": "2026-12-31"}}}
    r = applied.post("/api/analytics/ask", json={
        "question": "¿Y el total de ventas netas?", "report_id": "ventas", "selection": SELECTION,
        "previous_scope": forged, "locale": "es"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["status"] == "answered", body
    assert body["scope"]["selection"]["current"] == {"from": "2026-09-27", "to": "2026-09-28"}


def test_a_scope_is_bound_to_the_reader_and_the_report(superuser, user):
    enable(superuser.id)
    scope = {"report": {"id": "ventas"}, "selection": {"period": "custom",
             "current": {"from": "2026-09-27", "to": "2026-09-28"}, "compare": "none"},
             "filters": []}
    with get_sessionmaker().begin() as db:
        db.add(AnalyticsAttempt(user_id=superuser.id, report_id="ventas", scope=scope,
                                query={}, answer={}, choices=[], outcome="answered",
                                engine="parser"))
    with get_sessionmaker()() as db:
        assert analytics_audit.has_scope(db, user_id=superuser.id, report_id="ventas",
                                          scope=scope)
        assert not analytics_audit.has_scope(db, user_id=user.id, report_id="ventas",
                                             scope=scope)
        assert not analytics_audit.has_scope(db, user_id=superuser.id, report_id="otro",
                                             scope=scope)


def test_a_malformed_custom_comparison_scope_is_ignored():
    scope = {"report": {"id": "ventas"}, "selection": {
        "period": "custom", "current": {"from": "2026-09-27", "to": "2026-09-28"},
        "compare": "custom"}, "filters": []}
    assert analytics_service._scope_selection(scope, "ventas") is None


def test_ambiguous_questions_clarify_without_facts(applied, superuser):
    enable(superuser.id)
    r = ask(applied, "top de ventas")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["status"] == "clarification", body
    assert body["facts"] == [] and body["scope"] is None
    assert body["choices"]
    assert attempt_count() == 1 and audit_count() == 1


def test_mixed_actions_and_deferred_questions_are_refused(applied, superuser):
    enable(superuser.id)
    mixed = ask(applied, "total de ventas y descarga el pdf")
    assert mixed.status_code == 200, mixed.text
    assert mixed.json()["status"] == "refused"
    assert mixed.json()["error"] == "mixed_request"
    forecast = ask(applied, "pronóstico de ventas del próximo mes")
    assert forecast.status_code == 200, forecast.text
    assert forecast.json()["status"] == "refused"
    assert forecast.json()["error"] == "not_supported"
    assert attempt_count() == 2 and audit_count() == 2


def test_a_comparison_without_a_previous_range_is_refused(applied, superuser):
    enable(superuser.id)
    r = applied.post("/api/analytics/ask", json={
        "question": "ventas netas comparadas con el mes pasado", "report_id": "ventas",
        "selection": {"period": "custom", "from": "2026-09-27", "to": "2026-09-28",
                      "compare": "none"}, "locale": "es"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["status"] == "refused" and body["error"] == "no_comparison"
    assert body["facts"] == []
    assert attempt_count() == 1 and audit_count() == 1


def test_a_reader_without_report_access_gets_no_scope_or_facts(applied, superuser, user):
    enable(user.id)
    reader = signed_in(user.email)
    r = ask(reader, "total de ventas netas")
    assert r.status_code in (403, 404), r.text
    assert r.json()["error"]["code"] in ("forbidden", "not_found")
    assert attempt_count() == 1 and audit_count() == 1


def test_a_closed_choice_query_is_accepted_without_the_parser(applied, superuser):
    enable(superuser.id)
    r = applied.post("/api/analytics/ask", json={
        "question": "Ventas netas",
        "report_id": "ventas",
        "selection": SELECTION,
        "choice_id": "metric:net_sales",
        "previous_query": {"kind": "total", "metric": "net_sales"},
        "locale": "es",
    })
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["status"] == "answered", body
    assert body["facts"][0]["metric"] == "net_sales"


def test_deterministic_questions_work_without_an_ai_provider(applied, superuser):
    enable(superuser.id)
    r = ask(applied, "¿Cuál es el total de ventas netas este mes?")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["status"] == "answered", body
    assert body["engine"] == "parser"
    assert body["facts"][0]["metric"] == "net_sales"


def test_an_analytics_question_does_not_change_the_report_url(applied, superuser, monkeypatch):
    enable(superuser.id)
    fake_provider(monkeypatch)
    before = applied.get("/api/reports/ventas").json()
    r = ask(applied, "resumen del mes")
    assert r.status_code == 200, r.text
    after = applied.get("/api/reports/ventas").json()
    assert before["id"] == after["id"]


def audit_count() -> int:
    with get_sessionmaker()() as db:
        return db.query(AuditEvent).filter(AuditEvent.kind == "analytics_question").count()


def attempt_count() -> int:
    with get_sessionmaker()() as db:
        return db.query(AnalyticsAttempt).count()


def test_user_cap_refuses_before_an_answer_and_records_one_audit(applied, superuser, monkeypatch):
    enable(superuser.id)
    fake_provider(monkeypatch)
    with get_sessionmaker().begin() as db:
        user = db.get(AppUser, superuser.id)
        user.analytics_questions_limit = 1
        analytics_settings.add_usage(db, user.id, questions=1)
    r = ask(applied, "total de ventas netas")
    assert r.status_code == 403, r.text
    assert r.json()["error"]["code"] == "user_cap"
    assert attempt_count() == 1
    assert audit_count() == 1


def test_cooldown_is_rate_limited_and_audited(applied, superuser, monkeypatch):
    from datetime import UTC, datetime, timedelta
    enable(superuser.id)
    fake_provider(monkeypatch)
    with get_sessionmaker().begin() as db:
        analytics_settings.set_cooldown(db, superuser.id,
                                        datetime.now(UTC) + timedelta(seconds=90))
    r = ask(applied, "total de ventas netas")
    assert r.status_code == 429, r.text
    assert r.json()["error"]["code"] == "rate_limited"
    assert attempt_count() == 1
    assert audit_count() == 1


def test_concurrency_is_busy_and_audited(applied, superuser, monkeypatch):
    enable(superuser.id)
    fake_provider(monkeypatch)
    with get_sessionmaker().begin() as db:
        for _ in range(5):
            db.add(AnalyticsAttempt(user_id=superuser.id, outcome="error", engine="none",
                                    scope={}, query={}, answer={}, choices=[]))
    r = ask(applied, "total de ventas netas")
    assert r.status_code == 429, r.text
    assert r.json()["error"]["code"] == "busy"
    assert audit_count() == 1


def test_unknown_report_is_refused_with_one_audit(applied, superuser, monkeypatch):
    enable(superuser.id)
    fake_provider(monkeypatch)
    r = ask(applied, "total de ventas netas", report="no-existe")
    assert r.status_code == 404, r.text
    assert attempt_count() == 1
    assert audit_count() == 1


def test_unknown_metric_is_refused_with_one_audit(applied, superuser):
    enable(superuser.id)
    r = applied.post("/api/analytics/ask", json={
        "question": "total", "report_id": "ventas", "selection": SELECTION,
        "choice_id": "metric:nope", "previous_query": {"kind": "total", "metric": "nope"},
        "locale": "es"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["status"] == "refused", body
    assert body["facts"] == []
    assert attempt_count() == 1
    assert audit_count() == 1


def test_a_mismatched_choice_and_query_is_refused(applied, superuser):
    enable(superuser.id)
    r = applied.post("/api/analytics/ask", json={
        "question": "total", "report_id": "ventas", "selection": SELECTION,
        "choice_id": "metric:net_sales",
        "previous_query": {"kind": "total", "metric": "orders"},
        "locale": "es"})
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "refused"
    assert r.json()["facts"] == []
    assert attempt_count() == 1 and audit_count() == 1


def test_a_forged_choice_id_is_refused_instead_of_applying_its_query(applied, superuser):
    enable(superuser.id)
    r = applied.post("/api/analytics/ask", json={
        "question": "total", "report_id": "ventas", "selection": SELECTION,
        "choice_id": "metric:nope",
        "previous_query": {"kind": "total", "metric": "net_sales"},
        "locale": "es"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["status"] == "refused", body
    assert body["facts"] == []
    assert attempt_count() == 1 and audit_count() == 1


def test_a_forged_dimension_choice_is_refused_with_one_audit(applied, superuser):
    enable(superuser.id)
    r = applied.post("/api/analytics/ask", json={
        "question": "top", "report_id": "ventas", "selection": SELECTION,
        "choice_id": "dimension:nope",
        "previous_query": {"kind": "ranking", "metric": "net_sales", "dimension": "nope"},
        "locale": "es"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["status"] == "refused", body
    assert body["facts"] == []
    assert attempt_count() == 1
    assert audit_count() == 1


def test_an_unexpected_engine_failure_still_records_one_terminal_attempt(applied, superuser,
                                                                         monkeypatch):
    enable(superuser.id)
    monkeypatch.setattr("app.analytics.service.facts.build_facts",
                        lambda *args, **kwargs: (_ for _ in ()).throw(RuntimeError("boom")))
    with pytest.raises(RuntimeError):
        ask(applied, "total de ventas netas")
    with get_sessionmaker()() as db:
        row = db.query(AnalyticsAttempt).one()
        assert row.outcome == "error" and row.error == "internal"
        assert row.finished_at is not None
    assert audit_count() == 1


def test_provider_failure_is_recorded_once(applied, superuser, monkeypatch):
    from app.voice.provider import VoiceError
    enable(superuser.id)
    fake_provider(monkeypatch)
    monkeypatch.setattr("app.analytics.service.get_provider",
                        lambda settings: (_ for _ in ()).throw(VoiceError("provider_down")))
    r = applied.post("/api/analytics/ask/audio", content=wav(),
                     headers={"X-Requested-With": "fetch", "Content-Type": "audio/wav",
                              "X-Analytics-Duration-Ms": "1000", "X-Analytics-Report": "ventas",
                              "X-Analytics-Selection": '{"period":"custom",'
                              '"from":"2026-09-27","to":"2026-09-28"}'})
    assert r.status_code == 403, r.text
    assert r.json()["error"]["code"] == "provider_down"
    assert attempt_count() == 1
    assert audit_count() == 1
