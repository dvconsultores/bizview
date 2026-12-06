"""Server-localized analytics answer, scope and refusal shapes (feature 076)."""
from datetime import date
from types import SimpleNamespace

from app.analytics import answer
from app.analytics.schema import AnalyticsQuery
from app.engine import periods

DEFINITION = {
    "id": "ventas", "title": "Ventas", "title_en": "Sales", "currency": "USD",
    "metrics": {"ventas": {"label": "Ventas netas", "label_en": "Net sales",
                           "format": "currency", "better": "higher"}},
    "dimensions": {"producto": {"label": "Producto", "label_en": "Product"}},
}
CTX = SimpleNamespace(definition=DEFINITION, version=SimpleNamespace(checksum="v1"))
SEL = periods.Selection(period="mtd", current=periods.Range(date(2026, 9, 1),
                                                            date(2026, 9, 28)),
                        compare="previous_period",
                        previous=periods.Range(date(2026, 8, 1), date(2026, 8, 28)),
                        partial=True, grain="day")
FACTS = [{"metric": "ventas", "label": "Net sales", "format": "currency",
          "better": "higher", "value": 100, "previous": 80, "change_pct": 25.0,
          "change_new": False, "dimension": None, "key": None, "share": None}]
FACTS_ES = [{**FACTS[0], "label": "Ventas netas"}]


def answered(locale):
    return answer.answered(
        ctx=CTX, sel=SEL, filters={"producto": ["A"]},
        query=AnalyticsQuery(kind="total", metric="ventas"),
        facts=FACTS if locale == "en" else FACTS_ES,
        method="aggregate", caveats=["partial_period"], series=[], recommendation=None,
        locale=locale, duration_ms=12, remaining={"questions": 99})


def test_english_answer_localizes_headline_and_scope():
    body = answered("en")
    assert body["headline"] == "Product: A — Net sales: 100 USD."
    assert body["scope"]["report"]["title"] == "Sales"
    assert body["scope"]["report"]["currency"] == "USD"
    assert body["scope"]["metric"]["label"] == "Net sales"
    assert body["scope"]["selection"]["period_label"] == "this month"
    assert body["scope"]["filters"] == [{"dimension": "producto", "label": "Product",
                                         "values": ["A"]}]
    assert body["duration_ms"] == 12
    assert body["remaining"]["questions"] == 99


def test_spanish_answer_uses_spanish_labels():
    body = answered("es")
    assert body["headline"] == "Producto: A — Ventas netas: 100 USD."
    assert body["scope"]["report"]["title"] == "Ventas"
    assert body["scope"]["metric"]["label"] == "Ventas netas"
    assert body["scope"]["selection"]["period_label"] == "este mes"


def test_refused_and_clarification_have_no_facts_or_scope():
    refused = answer.refused(reason="unsupported", message="No.", duration_ms=1)
    assert refused["status"] == "refused" and refused["facts"] == []
    assert refused["scope"] is None and refused["error"] == "unsupported"
    clarified = answer.clarification(message="¿Cuál?", choices=[
        {"id": "metric:ventas", "kind": "metric", "label": "Ventas", "value": "ventas"}],
        duration_ms=1)
    assert clarified["status"] == "clarification" and clarified["facts"] == []
    assert clarified["scope"] is None and len(clarified["choices"]) == 1
