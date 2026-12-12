"""Feature 077: result-based AI analysis — endpoint, audit and entitlement tests.

These tests need PostgreSQL (the `applied` fixture) and stay in the DB-backed suite. The pure
context/schema/prompt tests live in `test_analytics_result_context.py` (marked `nodatabase`).
"""
import json
from types import SimpleNamespace

from app.ai import AIError, AIReply
from app.analytics import service as analytics_service
from app.db import get_sessionmaker
from app.models import AnalyticsAttempt, AnalyticsSettings, AppUser, AuditEvent
from tests.test_runner import origin as origin
from tests.test_runner import pg_source as pg_source
from tests.test_vibe_reporting import applied as applied
from tests.test_vibe_reporting import workspace as workspace

SELECTION = {"period": "custom", "from": "2026-09-27", "to": "2026-09-28",
             "compare": "previous_period"}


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


class FakeProvider:
    def __init__(self, text):
        self.text = text
        self.prompts = []
        self.calls = []

    def complete(self, prompt, **kwargs):
        self.prompts.append(prompt)
        self.calls.append(kwargs)
        return AIReply(text=self.text, model="fake")


def fake_ai(monkeypatch):
    settings = SimpleNamespace(ai_enabled=True, timezone="America/Bogota")
    monkeypatch.setattr("app.analytics.settings.get_settings", lambda: settings)
    monkeypatch.setattr("app.analytics.service.get_settings", lambda: settings)


def fetch_result(c, report="ventas"):
    r = c.get(f"/api/reports/{report}/data",
              params={"period": "custom", "from": "2026-09-27", "to": "2026-09-28",
                      "compare": "previous_period"})
    assert r.status_code == 200, r.text
    return r.json()


ANALYSIS_JSON = {
    "summary": "Ventas netas de 165 502,98 USD en el período.",
    "observations": [{"text": "Las ventas netas fueron 165 502,98 USD.",
                      "evidence": ["Ventas netas: 165 502,98 USD"]}],
    "changes": [{"text": "Las ventas subieron frente al período anterior.",
                 "evidence": ["Ventas netas: 165 502,98 USD"]}],
    "risks": [], "opportunities": [], "recommendations": [],
    "limitations": [], "follow_up_questions": [],
}


def test_analyze_uses_the_fetched_result_and_is_audited(applied, superuser, monkeypatch):
    enable(superuser.id)
    fake_ai(monkeypatch)
    fake = FakeProvider(json.dumps(ANALYSIS_JSON))
    monkeypatch.setattr(analytics_service, "get_provider", lambda settings: fake)

    payload = fetch_result(applied)
    r = applied.post("/api/analytics/analyze", json={
        "report_id": "ventas", "selection": SELECTION,
        "result_version": payload["freshness"]["data_version"],
        "result": payload, "locale": "es",
    })
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["status"] == "answered", body
    assert body["engine"] == "model"
    assert body["summary"] == ANALYSIS_JSON["summary"]
    assert body["observations"][0]["evidence"] == ["Ventas netas: 165 502,98 USD"]
    assert body["result_version"] == payload["freshness"]["data_version"]
    assert body["scope"]["report"]["id"] == "ventas"
    assert body["scope"]["selection"]["period"] == "custom"

    prompt = fake.prompts[0]
    # The context carries visible labels and values, and no credentials or hidden data.
    assert "Ventas netas" in prompt
    # DeepSeek thinking tokens share the max_tokens budget; the analysis asks for enough of it.
    assert fake.calls[0]["max_tokens"] == analytics_service.ANALYSIS_MAX_TOKENS
    for forbidden in ("password", "secret", "api_key", "root@example.com", "source_views"):
        assert forbidden not in prompt

    with get_sessionmaker()() as db:
        assert db.query(AnalyticsAttempt).count() == 1
        attempt = db.query(AnalyticsAttempt).one()
        assert attempt.outcome == "answered" and attempt.engine == "model"
        assert db.query(AuditEvent).filter(AuditEvent.kind == "analytics_question").count() == 1


def test_analyze_stale_result_is_refused(applied, superuser, monkeypatch):
    enable(superuser.id)
    fake_ai(monkeypatch)
    payload = fetch_result(applied)
    r = applied.post("/api/analytics/analyze", json={
        "report_id": "ventas", "selection": SELECTION,
        "result_version": "v0-r0", "result": payload, "locale": "es",
    })
    assert r.status_code == 409, r.text
    assert r.json()["error"]["code"] == "stale_result"
    with get_sessionmaker()() as db:
        assert db.query(AnalyticsAttempt).count() == 1


def test_analyze_empty_result_is_server_generated(applied, superuser, monkeypatch):
    enable(superuser.id)
    fake_ai(monkeypatch)

    def boom(settings):
        raise AssertionError("model must not be called for an empty result")

    monkeypatch.setattr(analytics_service, "get_provider", boom)
    payload = fetch_result(applied)
    version = payload["freshness"]["data_version"]
    r = applied.post("/api/analytics/analyze", json={
        "report_id": "ventas", "selection": SELECTION,
        "result_version": version, "result": {"views": []}, "locale": "es",
    })
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["status"] == "answered" and body["engine"] == "none"
    assert body["limitations"]
    assert "insuficiente" in body["summary"].lower() or "sin datos" in body["summary"].lower()


def test_analyze_malformed_model_output_is_an_error(applied, superuser, monkeypatch):
    enable(superuser.id)
    fake_ai(monkeypatch)
    monkeypatch.setattr(analytics_service, "get_provider",
                        lambda settings: FakeProvider("no es json"))
    payload = fetch_result(applied)
    r = applied.post("/api/analytics/analyze", json={
        "report_id": "ventas", "selection": SELECTION,
        "result_version": payload["freshness"]["data_version"],
        "result": payload, "locale": "es",
    })
    assert r.status_code == 503, r.text
    assert r.json()["error"]["code"] == "invalid_analysis"


def test_analyze_rejects_extra_model_fields(applied, superuser, monkeypatch):
    enable(superuser.id)
    fake_ai(monkeypatch)
    extra = dict(ANALYSIS_JSON, sql="select * from app_user")
    monkeypatch.setattr(analytics_service, "get_provider",
                        lambda settings: FakeProvider(json.dumps(extra)))
    payload = fetch_result(applied)
    r = applied.post("/api/analytics/analyze", json={
        "report_id": "ventas", "selection": SELECTION,
        "result_version": payload["freshness"]["data_version"],
        "result": payload, "locale": "es",
    })
    assert r.status_code == 503, r.text
    assert r.json()["error"]["code"] == "invalid_analysis"


def test_analyze_follow_up_is_bound_to_the_same_version(applied, superuser, monkeypatch):
    enable(superuser.id)
    fake_ai(monkeypatch)
    fake = FakeProvider(json.dumps(ANALYSIS_JSON))
    monkeypatch.setattr(analytics_service, "get_provider", lambda settings: fake)
    payload = fetch_result(applied)
    version = payload["freshness"]["data_version"]
    r = applied.post("/api/analytics/analyze", json={
        "report_id": "ventas", "selection": SELECTION, "result_version": version,
        "result": payload, "locale": "es", "question": "¿Por qué subió?",
        "previous_analysis": ANALYSIS_JSON,
    })
    assert r.status_code == 200, r.text
    assert r.json()["result_version"] == version
    prompt = fake.prompts[0]
    assert "¿Por qué subió?" in prompt


def test_analysis_does_not_need_the_question_feature_switch(applied, superuser, monkeypatch):
    """078: the report analysis is its own surface. The 076 "Analytics questions" switch does not
    hide it; the same monthly caps and rate limit still govern it."""
    fake_ai(monkeypatch)
    monkeypatch.setattr(analytics_service, "get_provider",
                        lambda settings: FakeProvider(json.dumps(ANALYSIS_JSON)))
    payload = fetch_result(applied)
    r = applied.post("/api/analytics/analyze", json={
        "report_id": "ventas", "selection": SELECTION,
        "result_version": payload["freshness"]["data_version"],
        "result": payload, "locale": "es",
    })
    assert r.status_code == 200, r.text
    with get_sessionmaker()() as db:
        assert db.query(AnalyticsAttempt).count() == 1


class UnavailableProvider:
    def __init__(self):
        self.calls = 0

    def complete(self, prompt, **kwargs):
        self.calls += 1
        raise AIError("provider_down", "boom")


def test_analyze_provider_unavailable_is_an_error(applied, superuser, monkeypatch):
    enable(superuser.id)
    fake_ai(monkeypatch)
    provider = UnavailableProvider()
    monkeypatch.setattr(analytics_service, "get_provider", lambda settings: provider)
    payload = fetch_result(applied)
    r = applied.post("/api/analytics/analyze", json={
        "report_id": "ventas", "selection": SELECTION,
        "result_version": payload["freshness"]["data_version"],
        "result": payload, "locale": "es",
    })
    assert r.status_code == 503, r.text
    assert r.json()["error"]["code"] == "opp_unavailable"
    # T047: one provider call (no automatic retry) and exactly one refused audit attempt.
    assert provider.calls == 1
    with get_sessionmaker()() as db:
        attempt = db.query(AnalyticsAttempt).one()
        assert attempt.outcome == "refused" and attempt.error == "opp_unavailable"
        assert db.query(AuditEvent).filter(AuditEvent.kind == "analytics_question").count() == 1


def test_analyze_surfaces_limitations_for_an_unsupported_question(applied, superuser, monkeypatch):
    enable(superuser.id)
    fake_ai(monkeypatch)
    answer = dict(ANALYSIS_JSON, summary="No se puede determinar con este resultado.",
                  observations=[], changes=[], limitations=[
                      "El resultado no incluye la información pedida."])
    monkeypatch.setattr(analytics_service, "get_provider",
                        lambda settings: FakeProvider(json.dumps(answer)))
    payload = fetch_result(applied)
    r = applied.post("/api/analytics/analyze", json={
        "report_id": "ventas", "selection": SELECTION,
        "result_version": payload["freshness"]["data_version"],
        "result": payload, "locale": "es",
        "question": "¿Qué producto creció más?",
    })
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["limitations"] == ["El resultado no incluye la información pedida."]

