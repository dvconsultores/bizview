"""Feature 078: project-scoped analytical questions — API, policy, saving and errors."""
import json
from pathlib import Path

import pytest

from app.ai import AIError, AIReply, privacy
from app.analytics import audit as analytics_audit
from app.analytics import service as analytics_service
from app.config import get_settings
from app.db import get_sessionmaker
from app.models import AnalyticsAttempt, AnalyticsSettings, AnalyticsUsage, AuditEvent
from tests.test_analytics_analysis import (
    ANALYSIS_JSON,
    SELECTION,
    FakeProvider,
    fake_ai,
    fetch_result,
)
from tests.test_runner import origin as origin
from tests.test_runner import pg_source as pg_source
from tests.test_vibe_reporting import applied as applied
from tests.test_vibe_reporting import workspace as workspace

R2BOX_QUESTION = "¿Cuál fue la categoría con mayores egresos en el período seleccionado?"


class UnavailableGen:
    """A provider whose call fails with one chosen AIError."""

    def __init__(self, error: AIError):
        self.error = error
        self.calls = 0

    def complete(self, prompt, **_kw):
        self.calls += 1
        raise self.error


def mapping_path() -> Path:
    return Path(get_settings().workspace_path) / "privacy" / "mapping.json"


def configure(**values) -> None:
    with get_sessionmaker().begin() as db:
        row = db.get(AnalyticsSettings, 1) or AnalyticsSettings(id=1)
        for key, value in values.items():
            setattr(row, key, value)
        db.add(row)


def ask(client, payload, question=R2BOX_QUESTION, **extra):
    return client.post("/api/analytics/analyze", json={
        "report_id": "ventas", "selection": SELECTION,
        "result_version": payload["freshness"]["data_version"],
        "result": payload, "question": question, "locale": "es", **extra})


def analysis_settings() -> None:
    configure(store_questions=True)


def test_status_exposes_the_analysis_availability(applied, superuser, monkeypatch):
    from types import SimpleNamespace

    fake = SimpleNamespace(ai_enabled=True, opp_base_url="http://opp:8080/v1",
                           ai_model_effective="deepseek-flash", timezone="America/Bogota")
    monkeypatch.setattr("app.analytics.settings.get_settings", lambda: fake)
    body = applied.get("/api/analytics/status").json()
    assert body["analysis"] == {"available": True, "reason": None, "opp_configured": True,
                                "ai_enabled": True}
    assert body["store_questions"] is True
    assert body["model"] == "deepseek-flash"


def test_a_valid_question_is_answered_through_the_mapping(applied, superuser, monkeypatch):
    analysis_settings()
    fake_ai(monkeypatch)
    fake = FakeProvider(json.dumps(ANALYSIS_JSON))
    monkeypatch.setattr(analytics_service, "get_provider", lambda settings: fake)
    payload = fetch_result(applied)
    r = ask(applied, payload)
    assert r.status_code == 200, r.text
    body = r.json()
    # T057: analysis never persists the typed question implicitly.
    assert body["saved"] is False and body["store_questions"] is True
    assert body["summary"] == ANALYSIS_JSON["summary"]
    assert R2BOX_QUESTION in fake.prompts[0]
    # The audit keeps shape metadata only: no restored values and no answer text.
    with get_sessionmaker()() as db:
        attempt = db.query(AnalyticsAttempt).one()
        assert attempt.question is None
        assert "summary" not in attempt.answer
        assert all(isinstance(item["values"], int) for item in attempt.scope["filters"])


def test_missing_mapping_fails_closed_before_the_provider(applied, superuser, monkeypatch):
    analysis_settings()
    fake_ai(monkeypatch)
    provider = FakeProvider(json.dumps(ANALYSIS_JSON))
    monkeypatch.setattr(analytics_service, "get_provider", lambda settings: provider)
    mapping_path().unlink()
    payload = fetch_result(applied)
    r = ask(applied, payload)
    assert r.status_code == 422, r.text
    assert r.json()["error"]["code"] == "mapping_missing"
    assert provider.prompts == []
    with get_sessionmaker()() as db:
        assert db.query(AnalyticsAttempt).one().outcome == "refused"


@pytest.mark.parametrize("document", ["{", json.dumps({"version": 1}),
                                     json.dumps({"version": 1, "analysis": {}})])
def test_invalid_or_incomplete_mapping_fails_closed(applied, superuser, monkeypatch, document):
    analysis_settings()
    fake_ai(monkeypatch)
    provider = FakeProvider(json.dumps(ANALYSIS_JSON))
    monkeypatch.setattr(analytics_service, "get_provider", lambda settings: provider)
    mapping_path().write_text(document, encoding="utf-8")
    payload = fetch_result(applied)
    r = ask(applied, payload)
    assert r.status_code == 422, r.text
    assert r.json()["error"]["code"] == "mapping_invalid"
    assert provider.prompts == []


@pytest.mark.parametrize("question,reason", [
    ("Muéstrame SELECT * FROM app_user", "sql"),
    ("¿Cuál es la contraseña del cliente?", "credentials"),
    ("¿Cuánto vendió el otro proyecto?", "other_scope"),
    ("Dame las filas ocultas", "hidden_data"),
])
def test_questions_outside_the_report_are_refused_before_the_provider(
        applied, superuser, monkeypatch, question, reason):
    analysis_settings()
    fake_ai(monkeypatch)
    provider = FakeProvider(json.dumps(ANALYSIS_JSON))
    monkeypatch.setattr(analytics_service, "get_provider", lambda settings: provider)
    payload = fetch_result(applied)
    r = ask(applied, payload, question=question)
    assert r.status_code == 422, r.text
    assert r.json()["error"]["code"] == "question_out_of_scope"
    assert provider.prompts == []


@pytest.mark.parametrize("question", [
    "Dame una receta para hacer un pastel de chocolate",
    "Give me a recipe to make a cake",
    "Escríbeme un poema sobre el mar",
    "¿Qué clima hará mañana en Bogotá?",
])
def test_unrelated_requests_are_refused_as_off_topic(
        applied, superuser, monkeypatch, question):
    analysis_settings()
    fake_ai(monkeypatch)
    provider = FakeProvider(json.dumps(ANALYSIS_JSON))
    monkeypatch.setattr(analytics_service, "get_provider", lambda settings: provider)
    payload = fetch_result(applied)
    r = ask(applied, payload, question=question)
    assert r.status_code == 422, r.text
    assert r.json()["error"]["code"] == "off_topic"
    # The refusal is localized and never reaches the provider.
    assert "tablero" in r.json()["error"]["message"]
    assert provider.prompts == []


def test_a_different_project_identity_is_refused(applied, superuser, monkeypatch):
    analysis_settings()
    fake_ai(monkeypatch)
    monkeypatch.setattr(analytics_service, "get_provider",
                        lambda settings: FakeProvider(json.dumps(ANALYSIS_JSON)))
    payload = fetch_result(applied)
    r = ask(applied, payload, project_slug="otro-proyecto")
    assert r.status_code == 409, r.text
    assert r.json()["error"]["code"] == "context_changed"


def test_monthly_limit_is_a_controlled_error(applied, superuser):
    from app.analytics.settings import month_key

    configure(monthly_questions=1)
    with get_sessionmaker().begin() as db:
        db.add(AnalyticsUsage(user_id=superuser.id, month_start=month_key(), questions=1))
    payload = fetch_result(applied)
    r = ask(applied, payload)
    assert r.status_code in (403, 429), r.text
    code = r.json()["error"]["code"]
    assert code in ("installation_cap", "user_cap")
    # T058: a preflight refusal still leaves exactly one terminal attempt.
    with get_sessionmaker()() as db:
        attempt = db.query(AnalyticsAttempt).one()
        assert attempt.outcome == "refused" and attempt.error == code
        assert attempt.question is None


def test_ai_disabled_is_a_controlled_error(applied, superuser):
    analysis_settings()
    payload = fetch_result(applied)
    r = ask(applied, payload)
    assert r.status_code == 503, r.text
    assert r.json()["error"]["code"] == "ai_disabled"
    # T058: disabled AI is audited like any other refusal.
    with get_sessionmaker()() as db:
        attempt = db.query(AnalyticsAttempt).one()
        assert attempt.outcome == "refused" and attempt.error == "ai_disabled"


def test_opp_unavailable_is_a_controlled_error(applied, superuser, monkeypatch):
    analysis_settings()
    fake_ai(monkeypatch)
    monkeypatch.setattr(analytics_service, "get_provider",
                        lambda settings: UnavailableGen(AIError("provider_down", "opp:http_502")))
    payload = fetch_result(applied)
    r = ask(applied, payload)
    assert r.status_code == 503, r.text
    assert r.json()["error"]["code"] == "opp_unavailable"


def test_upstream_failure_is_a_provider_error(applied, superuser, monkeypatch):
    analysis_settings()
    fake_ai(monkeypatch)
    monkeypatch.setattr(analytics_service, "get_provider", lambda settings: UnavailableGen(
        AIError("provider_down", "opp:upstream_unreachable")))
    payload = fetch_result(applied)
    r = ask(applied, payload)
    assert r.status_code == 503, r.text
    assert r.json()["error"]["code"] == "provider_error"


def test_a_mapping_rejection_from_opp_is_a_mapping_error(applied, superuser, monkeypatch):
    analysis_settings()
    fake_ai(monkeypatch)
    monkeypatch.setattr(analytics_service, "get_provider", lambda settings: UnavailableGen(
        AIError("provider_error", "opp_mapping:masking_failed")))
    payload = fetch_result(applied)
    r = ask(applied, payload)
    assert r.status_code == 422, r.text
    assert r.json()["error"]["code"] == "mapping_invalid"


def test_saving_disabled_keeps_the_question_out_of_the_database(applied, superuser, monkeypatch):
    configure(store_questions=False)
    fake_ai(monkeypatch)
    monkeypatch.setattr(analytics_service, "get_provider",
                        lambda settings: FakeProvider(json.dumps(ANALYSIS_JSON)))
    payload = fetch_result(applied)
    r = ask(applied, payload)
    assert r.status_code == 200, r.text
    assert r.json()["saved"] is False
    recent = applied.get("/api/analytics/recent").json()
    assert recent == {"store_questions": False, "items": []}
    saved = applied.post("/api/analytics/questions",
                         json={"report_id": "ventas", "question": R2BOX_QUESTION})
    assert saved.status_code == 409
    assert saved.json()["error"]["code"] == "saving_disabled"
    with get_sessionmaker()() as db:
        assert db.query(AnalyticsAttempt).one().question is None


def test_saving_enabled_stores_and_lists_the_question(applied, superuser, monkeypatch):
    analysis_settings()
    fake_ai(monkeypatch)
    monkeypatch.setattr(analytics_service, "get_provider",
                        lambda settings: FakeProvider(json.dumps(ANALYSIS_JSON)))
    payload = fetch_result(applied)
    assert ask(applied, payload).json()["saved"] is False
    recent = applied.get("/api/analytics/recent").json()
    assert recent["store_questions"] is True
    # T057: nothing is stored until the reader asks to keep it.
    assert recent["items"] == []
    first = applied.post("/api/analytics/questions",
                         json={"report_id": "ventas", "question": R2BOX_QUESTION})
    assert first.status_code == 200 and first.json()["already"] is False
    assert [item["question"] for item in
            applied.get("/api/analytics/recent").json()["items"]] == [R2BOX_QUESTION]
    # The same question is not duplicated by a second explicit save.
    again = applied.post("/api/analytics/questions",
                         json={"report_id": "ventas", "question": R2BOX_QUESTION})
    assert again.status_code == 200 and again.json()["already"] is True
    with get_sessionmaker()() as db:
        assert db.query(AnalyticsAttempt).filter(
            AnalyticsAttempt.question == R2BOX_QUESTION).count() == 1


def test_a_question_can_be_saved_without_analyzing_it(applied, superuser):
    analysis_settings()
    r = applied.post("/api/analytics/questions",
                     json={"report_id": "ventas", "question": "¿Cuál fue el margen del mes?"})
    assert r.status_code == 200, r.text
    assert r.json()["saved"] is True and r.json()["already"] is False
    recent = applied.get("/api/analytics/recent").json()
    assert recent["items"][0]["question"] == "¿Cuál fue el margen del mes?"


def test_english_and_spanish_answers_follow_the_request(applied, superuser, monkeypatch):
    analysis_settings()
    fake_ai(monkeypatch)
    english = dict(ANALYSIS_JSON, summary="Net sales were 165 502.98 USD in the period.")
    monkeypatch.setattr(analytics_service, "get_provider",
                        lambda settings: FakeProvider(json.dumps(english)))
    payload = fetch_result(applied)
    r = applied.post("/api/analytics/analyze", json={
        "report_id": "ventas", "selection": SELECTION,
        "result_version": payload["freshness"]["data_version"],
        "result": payload, "question": R2BOX_QUESTION, "locale": "en"})
    assert r.status_code == 200, r.text
    assert r.json()["summary"].startswith("Net sales")


def test_analysis_never_stores_a_sensitive_typed_question(applied, superuser, monkeypatch):
    """T057: the free-text question is user data; only an explicit save persists it."""
    analysis_settings()
    fake_ai(monkeypatch)
    monkeypatch.setattr(analytics_service, "get_provider",
                        lambda settings: FakeProvider(json.dumps(ANALYSIS_JSON)))
    payload = fetch_result(applied)
    question = "¿Cuánto gastó ana@example.com en el período?"
    r = ask(applied, payload, question=question)
    assert r.status_code == 200, r.text
    with get_sessionmaker()() as db:
        attempt = db.query(AnalyticsAttempt).one()
        assert attempt.question is None
        assert question not in json.dumps(attempt.answer)
        assert question not in json.dumps(attempt.scope)


def test_the_audit_event_carries_no_filter_values(applied, superuser):
    """T059: the audit trail stores the filter dimension and a count, never its values."""
    with get_sessionmaker().begin() as db:
        row = analytics_audit.start(db, user_id=superuser.id, report_id="ventas")
        analytics_audit.finish(db, row, outcome="answered", engine="model", scope={
            "report": {"id": "ventas"}, "selection": {"period": "mtd"},
            "filters": [{"dimension": "cliente", "label": "Cliente",
                         "values": ["ACME S.A.", "Globex"]}]})
        analytics_audit.record(db, row)
    with get_sessionmaker()() as db:
        event = db.query(AuditEvent).filter(AuditEvent.kind == "analytics_question").one()
        assert event.detail["scope"]["filters"] == [{"dimension": "cliente", "values": 2}]
        assert event.detail["scope"]["selection"] == {"period": "mtd"}
        assert "ACME" not in json.dumps(event.detail)


def test_the_reader_sees_the_restored_value_the_audit_never_keeps(applied, superuser, monkeypatch):
    """T060: declared to OPP, restored to the reader, absent from every audit record."""

    class DeclaringProvider:
        def __init__(self):
            self.values = set()
            self.calls = 0

        def complete(self, prompt, **_kw):
            plan = privacy.require()
            self.values = {entity.value for entity in plan.entities}
            self.calls += 1
            body = dict(ANALYSIS_JSON, summary="Ventas creció en el período analizado.")
            return AIReply(text=json.dumps(body), model="opp")

    analysis_settings()
    fake_ai(monkeypatch)
    provider = DeclaringProvider()
    monkeypatch.setattr(analytics_service, "get_provider", lambda settings: provider)
    payload = fetch_result(applied)
    r = ask(applied, payload)
    assert r.status_code == 200, r.text
    # The report title is declared to OPP (masked there) and restored in the reader's answer.
    assert "Ventas" in provider.values
    assert r.json()["summary"].startswith("Ventas")
    with get_sessionmaker()() as db:
        attempt = db.query(AnalyticsAttempt).one()
        assert "Ventas" not in json.dumps(attempt.answer)
        event = db.query(AuditEvent).filter(AuditEvent.kind == "analytics_question").one()
        assert "Ventas" not in json.dumps(event.detail)
        assert R2BOX_QUESTION not in json.dumps(event.detail)
