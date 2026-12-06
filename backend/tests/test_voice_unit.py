"""Pure unit tests for the voice/analytics bridge (no database, no provider).

Run with `pytest --noconftest tests/test_voice_unit.py` so the session database fixture is not
loaded. These are the invariants that repeated manual tests kept breaking.
"""
from datetime import date
from types import SimpleNamespace

from app.analytics import answer, timeframe
from app.analytics import parser as analytics_parser
from app.analytics import service as analytics_service
from app.analytics import settings as analytics_settings
from app.engine import periods
from app.engine import report as engine
from app.voice import matcher
from app.voice import parser as voice_parser
from app.voice import service as voice_service

D = {
    "metrics": {"net_sales": {"label": "Ventas netas", "label_en": "Net sales"}},
    "dimensions": {"cliente": {"label": "Cliente"}, "producto": {"label": "Producto"}},
    "periods": {"allowed": ["custom", "mtd"]},
}


def ctx():
    return SimpleNamespace(definition=D)


def test_metric_without_kind_is_a_total_not_a_filter_request():
    result = analytics_parser.parse_question("dame las ventas de jesús castellano 2026", D)
    assert result.reason is None and result.query is not None
    assert result.query.kind == "total"


def test_a_filter_without_a_metric_stays_a_filter_request():
    result = analytics_parser.parse_question("filtra astraforte", D)
    assert result.reason == "filter_request" and result.query is None


def test_a_dashboard_action_is_not_hijacked_by_a_metric_word():
    parsed = voice_parser.ParsedIntent(
        action="filter",
        filters=[{"dimension": "__value__", "values": ["las ventas de jesus"]}],
    )
    assert voice_service._names_a_metric(parsed, "dame las ventas de jesus", D) is True

    table = voice_parser.ParsedIntent(action="table")
    assert voice_service._names_a_metric(table, "dame la tabla de productos", D) is False

    period = voice_parser.ParsedIntent(action="set", period="custom")
    assert voice_service._names_a_metric(
        period, "dame las ventas de jesus castellano 2026", D) is True

    hint = object()
    assert voice_service._should_answer_analytics(
        period, "dame las ventas de jesus castellano 2026", hint, D) is True
    assert voice_service._should_answer_analytics(
        voice_parser.ParsedIntent(action="open"), "abre ventas", hint, D) is False
    forbidden = voice_parser.ParsedIntent(action="refused", reason="forbidden")
    assert voice_service._should_answer_analytics(
        forbidden, "descarga el total de ventas", hint, D) is True


def test_scoped_and_history_values_are_unioned(monkeypatch):
    scoped = SimpleNamespace(period="custom")
    wide = SimpleNamespace(period="custom")
    monkeypatch.setattr(engine, "selection", lambda ctx, pairs, today: (wide, {}))

    def options(ctx, dim, sel, tz, limit=None, **kw):
        if dim == "producto" and sel is wide:
            return ["ASTRAFORTe 500 ML", "OTRO"], False
        return (["OTRO"], False)

    monkeypatch.setattr(engine, "filter_options", options)
    named, choices = analytics_service._named_filter(
        "dame o filtra astraforte", ctx(), scoped, "UTC")
    assert named == {"dimension": "producto", "value": "ASTRAFORTe 500 ML"}
    assert choices == []


def test_partial_names_resolve_against_report_values(monkeypatch):
    monkeypatch.setattr(engine, "filter_options",
                        lambda *a, **k: (["Jesús Castellano"], False))
    for question in ("dame las ventas de jesus", "dame las ventas de castellano"):
        named, _ = analytics_service._named_filter(question, ctx(), None, "UTC")
        assert named == {"dimension": "cliente", "value": "Jesús Castellano"}


def test_a_metric_word_is_not_treated_as_a_dimension_value(monkeypatch):
    monkeypatch.setattr(engine, "filter_options",
                        lambda *a, **k: (["Ventas"], False))
    named, _ = analytics_service._named_filter("total de ventas", ctx(), None, "UTC")
    assert named is None


def test_a_bare_year_is_the_calendar_year():
    window = timeframe.explicit("dame el total de ventas 2026", date(2026, 12, 6))
    assert window is not None
    assert (window.start, window.end) == (date(2026, 1, 1), date(2026, 12, 31))


def test_case_variants_of_one_value_are_not_an_ambiguity():
    candidates = [
        matcher.Candidate("cliente", "Cliente", "Jesús Castellano", 1.0),
        matcher.Candidate("cliente", "Cliente", "JESUS CASTELLANO", 1.0),
    ]
    decided, ambiguous = matcher.decide(candidates)
    assert ambiguous is False and len(decided) == 1


def test_the_answer_states_the_entity_value_and_share():
    facts = [{"label": "Ventas netas", "value": 165502.98, "format": "currency",
              "share": 22.4, "dimension": None, "key": None}]
    headline = answer._headline(facts, "aggregate", "es", "USD",
                                entity="Vendedor: JESUS CASTELLANO")
    assert "JESUS CASTELLANO" in headline
    assert "165.502,98 USD" in headline
    assert "22,4 %" in headline


def test_the_voice_scope_is_not_reapplied_when_it_already_matches():
    analytics = {"scope": {
        "filters": [{"dimension": "cliente", "label": "Cliente", "values": ["Jesús Castellano"]}],
        "selection": {"current": {"from": "2026-12-01", "to": "2026-12-31"},
                      "compare": "none"},
    }}
    same = voice_service._analytics_resolved(
        analytics, {"filters": {"cliente": ["Jesús Castellano"]},
                    "from": "2026-12-01", "to": "2026-12-31"})
    assert same["filters"] == [] and same["period"] is None


def test_the_voice_scope_applies_when_the_dashboard_differs():
    analytics = {"scope": {
        "filters": [{"dimension": "cliente", "label": "Cliente", "values": ["Jesús Castellano"]}],
        "selection": {"current": {"from": "2026-12-01", "to": "2026-12-31"},
                      "compare": "none"},
    }}
    out = voice_service._analytics_resolved(analytics, {})
    assert out["filters"][0]["dimension"] == "cliente"
    assert out["period"] == {"preset": "custom", "from": "2026-12-01", "to": "2026-12-31"}


def test_voice_uses_the_voice_grant_not_the_text_analytics_switches(monkeypatch):
    monkeypatch.setattr(analytics_settings, "config", lambda db: {
        "enabled": False, "monthly_questions": 300})
    monkeypatch.setattr(analytics_settings, "usage", lambda db, user_id: None)
    monkeypatch.setattr(analytics_settings, "installation_questions", lambda db, month: 0)
    monkeypatch.setattr(analytics_settings, "recent_count", lambda db, user_id: 0)
    monkeypatch.setattr(analytics_settings.limits, "check_quota",
                        lambda **kw: SimpleNamespace(allowed=True, reason=None))
    monkeypatch.setattr(analytics_settings.limits, "check_rate",
                        lambda **kw: SimpleNamespace(allowed=True, reason=None))
    user = SimpleNamespace(id=1, is_active=True, analytics_enabled=False,
                           analytics_self_disabled=True,
                           analytics_questions_limit=100)
    assert analytics_settings.reason(None, user, for_voice=True) is None
    assert analytics_settings.reason(None, user) == "disabled"


def test_ask_resolves_a_voice_question_with_entity_and_year(monkeypatch):
    from datetime import date as date_cls

    from app.api import reports as reports_api

    definition = {
        "id": "ventas", "title": "Ventas", "currency": "USD",
        "metrics": {"net_sales": {"label": "Ventas netas", "format": "currency"}},
        "dimensions": {"vendedor": {"label": "Vendedor"}},
        "periods": {"allowed": ["custom", "mtd"]},
    }
    fake_ctx = SimpleNamespace(definition=definition,
                               version=SimpleNamespace(checksum="v1", id=1))
    sel = periods.Selection(
        period="custom",
        current=periods.Range(date_cls(2026, 1, 1), date_cls(2026, 12, 31)),
        compare="none", previous=None, partial=False, grain="day")
    seen = []

    def selection(ctx, request):
        seen.append(request)
        return sel, {}

    monkeypatch.setattr(reports_api, "report_context", lambda db, user, rid: fake_ctx)
    monkeypatch.setattr(analytics_service, "_selection", selection)
    monkeypatch.setattr(analytics_service, "_remaining", lambda db, user: {"questions": 9})
    monkeypatch.setattr(analytics_service.settings, "reason", lambda db, user, **kw: None)
    monkeypatch.setattr(analytics_service.settings, "config",
                        lambda db: {"store_questions": False})
    monkeypatch.setattr(analytics_service.settings, "add_usage", lambda *a, **k: None)
    monkeypatch.setattr(analytics_service.settings, "live_count", lambda db: 0)
    monkeypatch.setattr(analytics_service.limits, "check_concurrency",
                        lambda count: SimpleNamespace(allowed=True, reason=None))
    monkeypatch.setattr(analytics_service.analytics_audit, "start",
                        lambda *a, **k: SimpleNamespace(user_id=1, report_id="ventas"))
    monkeypatch.setattr(analytics_service.analytics_audit, "finish", lambda *a, **k: None)
    monkeypatch.setattr(analytics_service.analytics_audit, "record", lambda *a, **k: None)
    monkeypatch.setattr(engine, "filter_options",
                        lambda ctx, dim, scope, tz, limit=None, **kw: (
                            ["JESUS CASTELLANO"] if dim == "vendedor" else [], False))
    monkeypatch.setattr(analytics_service.facts, "build_facts",
                        lambda *a, **k: SimpleNamespace(
                            facts=[{"label": "Ventas netas", "value": 165502.98,
                                    "format": "currency", "share": 22.4,
                                    "dimension": None, "key": None}],
                            method="aggregate", caveats=[], series=[],
                            recommendation=None))
    db = SimpleNamespace(commit=lambda: None)
    body = analytics_service.ask(
        db, SimpleNamespace(id=1), question="dame las ventas de jesus castellano 2026",
        report_id="ventas", selection=analytics_service.schema.AnalyticsSelection(
            period="mtd"), for_voice=True)
    assert body["status"] == "answered"
    assert "JESUS CASTELLANO" in body["headline"]
    assert "165.502,98 USD" in body["headline"]
    assert body["scope"]["filters"] == [
        {"dimension": "vendedor", "label": "Vendedor", "values": ["JESUS CASTELLANO"]}]
    assert body["scope"]["selection"]["current"] == {
        "from": "2026-01-01", "to": "2026-12-31"}
    assert any(getattr(item, "from_", None) == date_cls(2026, 1, 1) for item in seen)


def test_voice_command_returns_the_answer_and_the_dashboard_scope(monkeypatch):
    from datetime import date as date_cls

    from app.voice import settings as voice_settings

    class Provider:
        def transcribe(self, data, *, filename, content_type):
            return SimpleNamespace(text="dame las ventas de jesus castellano 2026",
                                   duration_ms=1200)

    fake_ctx = SimpleNamespace(definition={
        "id": "ventas", "title": "Ventas",
        "metrics": {"net_sales": {"label": "Ventas netas"}},
        "dimensions": {"vendedor": {"label": "Vendedor"}},
        "periods": {"allowed": ["custom", "mtd"]},
    })
    analytics = {
        "status": "answered",
        "headline": "Vendedor: JESUS CASTELLANO — Ventas netas: 165.502,98 USD.",
        "facts": [{"label": "Ventas netas", "value": 165502.98, "format": "currency"}],
        "scope": {"filters": [{"dimension": "vendedor", "label": "Vendedor",
                               "values": ["JESUS CASTELLANO"]}],
                  "selection": {"current": {"from": "2026-01-01", "to": "2026-12-31"},
                                "compare": "none"}},
    }
    monkeypatch.setattr(voice_service.audio, "check", lambda data, ms: "wav")
    monkeypatch.setattr(voice_service.audio, "file_name", lambda kind: "a.wav")
    monkeypatch.setattr(voice_service.audio, "content_type", lambda kind: "audio/wav")
    monkeypatch.setattr(voice_service, "get_provider", lambda settings: Provider())
    monkeypatch.setattr(voice_settings, "get_settings",
                        lambda: SimpleNamespace(timezone="UTC"))
    monkeypatch.setattr(voice_settings, "reason", lambda db, user: None)
    monkeypatch.setattr(voice_settings, "config", lambda db: {
        "monthly_minutes": 300, "store_transcripts": True})
    monkeypatch.setattr(voice_settings, "month_key", lambda: date_cls(2026, 12, 1))
    monkeypatch.setattr(voice_settings, "usage", lambda db, uid, month=None: None)
    monkeypatch.setattr(voice_settings, "add_usage", lambda *a, **k: None)
    monkeypatch.setattr(voice_settings, "recent_count", lambda *a, **k: 0)
    monkeypatch.setattr(voice_settings, "live_count", lambda db: 0)
    monkeypatch.setattr(voice_settings, "installation_minutes", lambda db, month=None: 0.0)
    monkeypatch.setattr(voice_settings, "now", lambda: __import__("datetime").datetime.now(
        __import__("datetime").UTC))
    monkeypatch.setattr(voice_settings, "set_cooldown", lambda *a, **k: None)
    monkeypatch.setattr(voice_service.limits, "check_concurrency",
                        lambda count: SimpleNamespace(allowed=True))
    monkeypatch.setattr(voice_service.limits, "check_quota",
                        lambda **kw: SimpleNamespace(allowed=True, reason=None))
    monkeypatch.setattr(voice_service.voice_audit, "start",
                        lambda *a, **kw: SimpleNamespace(user_id=1))
    monkeypatch.setattr(voice_service.voice_audit, "finish", lambda *a, **k: None)
    monkeypatch.setattr(voice_service.voice_audit, "record", lambda *a, **k: None)
    monkeypatch.setattr(voice_service, "_dashboard_names", lambda db, user: ([], []))
    monkeypatch.setattr(voice_service, "_current_context", lambda db, user, rid: fake_ctx)
    monkeypatch.setattr(voice_service, "_parse_context",
                        lambda db, user, ctx, rid, names: voice_parser.ParseContext(
                            today=date_cls(2026, 12, 6), timezone="UTC", locale="es",
                            report_id="ventas",
                            dimensions=(voice_parser.DimensionName(
                                id="vendedor", label="Vendedor"),)))
    monkeypatch.setattr(voice_service.analytics_service, "ask",
                        lambda *a, **k: analytics)
    result = voice_service.command(
        SimpleNamespace(commit=lambda: None),
        SimpleNamespace(id=1, is_active=True, voice_minutes_limit=30,
                        voice_commands_limit=100),
        data=b"x", declared_ms=1200, report_id="ventas", context={}, locale="es")
    assert result.status == "applied"
    assert result.resolved["analytics"]["headline"].startswith("Vendedor: JESUS")
    assert result.resolved["filters"][0]["dimension"] == "vendedor"
    assert result.resolved["period"] == {
        "preset": "custom", "from": "2026-01-01", "to": "2026-12-31"}


def test_a_report_without_explicit_permissions_still_searches_history(monkeypatch):
    wide = SimpleNamespace(period="custom")
    monkeypatch.setattr(engine, "selection", lambda ctx, pairs, today: (wide, {}))
    bare = SimpleNamespace(definition={"dimensions": {"producto": {"label": "Producto"}}})
    selected = SimpleNamespace(period="mtd")
    assert voice_service._vocabulary_selection(bare, selected) is wide


def test_the_dashboard_map_exposes_filterable_dimensions_and_metric_aliases():
    from app.analytics import catalogue
    body = catalogue.build({
        "id": "ventas", "title": "Ventas", "currency": "USD",
        "metrics": {"net_sales": {"label": "Ventas netas", "format": "currency"},
                    "units": {"label": "Unidades", "format": "number"}},
        "dimensions": {"vendedor": {"label": "Vendedor"},
                       "marca": {"label": "Marca"}},
        "filters": ["vendedor"],
    }, locale="es", today="2026-12-06", timezone="UTC", version="abc123")
    assert body["map_version"] == "abc123"
    assert body["report"]["currency"] == "USD"
    assert body["filter_dimensions"] == ["vendedor"]
    assert {item["id"] for item in body["dimensions"]} == {"vendedor", "marca"}
    assert "total" in body["capabilities"]
    amount = next(item for item in body["metrics"] if item["id"] == "net_sales")
    assert "monto" in amount["aliases"]
    seller = next(item for item in body["dimensions"] if item["id"] == "vendedor")
    assert "seller" in seller["aliases"]
    assert next(item for item in body["dimensions"]
                if item["id"] == "marca")["filterable"] is False


def test_everyday_metric_and_dimension_words_reach_the_parser():
    definition = {
        "metrics": {"net_sales": {"label": "Ventas netas", "format": "currency"},
                    "units": {"label": "Unidades"}},
        "dimensions": {"cliente": {"label": "Cliente"},
                       "vendedor": {"label": "Vendedor"},
                       "marca": {"label": "Marca"}},
    }
    assert analytics_parser.parse_question("total amount", definition).query.metric == "net_sales"
    assert analytics_parser.parse_question("dame las unidades",
                                           definition).query.metric == "units"
    ranking = analytics_parser.parse_question("ventas por marca", definition).query
    assert ranking.kind == "ranking" and ranking.dimension == "marca"
    sellers = analytics_parser.parse_question("top 5 sellers", definition).query
    assert sellers.kind == "ranking" and sellers.dimension == "vendedor"


def test_the_voice_catalogue_sends_the_dashboard_map_at_command_time():
    from app.voice import catalogue as voice_catalogue
    body = voice_catalogue.build(
        dashboards=[], definition={
            "id": "ventas", "title": "Ventas", "currency": "USD",
            "metrics": {"units": {"label": "Unidades"}},
            "dimensions": {"cliente": {"label": "Cliente"}},
        }, locale="es", today="2026-12-06", timezone="UTC")
    assert body["analytics"]["report"]["id"] == "ventas"
    assert body["analytics"]["metrics"][0]["id"] == "units"
    assert "customer" in body["analytics"]["dimensions"][0]["aliases"]
    assert "243700" not in str(body)


def test_the_voice_model_may_classify_an_analytics_question(monkeypatch):
    import json

    from app.ai import AIReply
    from app.voice import model as voice_model

    class Capture:
        def complete(self, prompt, **kwargs):
            return AIReply(text=json.dumps({"classification": "analytics_question"}),
                           model="fake")

    monkeypatch.setattr(voice_model, "get_provider", lambda settings: Capture())
    assert voice_model.fallback("dame el monto de jesus", {}, locale="es",
                                settings=SimpleNamespace()) == {"__analytics__": True}
