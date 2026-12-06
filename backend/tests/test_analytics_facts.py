"""Deterministic facts from the report engine (feature 076)."""
from datetime import date
from types import SimpleNamespace

import pytest

from app.analytics import facts
from app.analytics.schema import AnalyticsQuery
from app.engine import periods
from app.engine import report as engine

DEFINITION = {
    "id": "ventas",
    "title": "Ventas",
    "title_en": "Sales",
    "currency": "USD",
    "metrics": {
        "ventas": {"label": "Ventas netas", "label_en": "Net sales", "format": "currency",
                   "better": "higher"},
        "pedidos": {"label": "Pedidos", "label_en": "Orders", "format": "integer",
                    "better": "higher"},
    },
    "dimensions": {"producto": {"label": "Producto", "label_en": "Product"}},
}
SELECTION = periods.Selection(
    period="mtd", current=periods.Range(date(2026, 9, 1), date(2026, 9, 28)),
    compare="previous_period", previous=periods.Range(date(2026, 8, 1), date(2026, 8, 28)),
    partial=True, grain="day")
CTX = SimpleNamespace(definition=DEFINITION, version=SimpleNamespace(checksum="v1"))


def totals(monkeypatch, current=100, previous=80):
    values = {("current", "ventas"): current, ("previous", "ventas"): previous,
              ("current", "pedidos"): 10, ("previous", "pedidos"): 8}
    def aggregate(ctx, mids, rng, filters, tz, **kwargs):
        where = "previous" if rng is SELECTION.previous else "current"
        return [{mid: values.get((where, mid))} for mid in mids]
    monkeypatch.setattr(engine, "aggregate", aggregate)


def ranking(monkeypatch, items):
    monkeypatch.setattr(engine, "view_ranking",
                        lambda ctx, view, sel, filters, tz: {"items": items, "truncated": False})


def trend(monkeypatch, points):
    monkeypatch.setattr(engine, "view_trend",
                        lambda ctx, view, sel, filters, tz: {"points": points})


def test_total_and_comparison_are_engine_aggregates(monkeypatch):
    totals(monkeypatch)
    result = facts.build_facts(CTX, AnalyticsQuery(kind="total", metric="ventas"),
                               SELECTION, {}, "UTC", locale="en")
    assert result.facts[0]["label"] == "Net sales"
    assert result.facts[0]["value"] == 100
    assert result.facts[0]["previous"] == 80
    assert result.facts[0]["change_pct"] == 25.0
    assert result.caveats == ["partial_period"]

    result = facts.build_facts(CTX, AnalyticsQuery(kind="comparison", metric="ventas"),
                               SELECTION, {}, "UTC", locale="es")
    assert result.facts[0]["label"] == "Ventas netas"
    assert result.facts[0]["change_pct"] == 25.0


def test_comparison_without_a_previous_range_is_refused():
    no_compare = periods.Selection(period="mtd", current=SELECTION.current, compare="none",
                                   previous=None, partial=False, grain="day")
    with pytest.raises(facts.FactsError) as error:
        facts.build_facts(CTX, AnalyticsQuery(kind="comparison", metric="ventas"),
                          no_compare, {}, "UTC")
    assert error.value.reason == "no_comparison"


def test_unknown_dimension_is_refused_before_the_engine():
    with pytest.raises(facts.FactsError) as error:
        facts.build_facts(CTX, AnalyticsQuery(kind="ranking", metric="ventas",
                                              dimension="nope"), SELECTION, {}, "UTC")
    assert error.value.reason == "unknown_dimension"


def test_ranking_keeps_only_aggregate_facts_and_engine_order(monkeypatch):
    ranking(monkeypatch, [
        {"key": "A", "value": 60, "previous": 50, "change": {"pct": 20},
         "share": 60.0},
        {"key": "B", "value": 40, "previous": 30, "change": {"pct": 33.3},
         "share": 40.0},
    ])
    result = facts.build_facts(
        CTX, AnalyticsQuery(kind="ranking", metric="ventas", dimension="producto", limit=5),
        SELECTION, {}, "UTC", locale="en")
    assert [item["key"] for item in result.facts] == ["A", "B"]
    assert result.facts[0]["dimension"] == "producto"
    assert result.facts[0]["share"] == 60.0
    assert result.method == "aggregate"
    assert result.caveats == ["partial_period"]


def test_empty_ranking_is_marked_no_data(monkeypatch):
    ranking(monkeypatch, [])
    result = facts.build_facts(
        CTX, AnalyticsQuery(kind="ranking", metric="ventas", dimension="producto"),
        SELECTION, {}, "UTC")
    assert result.facts == []
    assert "no_data" in result.caveats


def test_average_by_dimension_and_by_bucket(monkeypatch):
    ranking(monkeypatch, [{"key": "A", "value": 10}, {"key": "B", "value": 20},
                          {"key": "C", "value": None}])
    result = facts.build_facts(CTX, AnalyticsQuery(kind="average", metric="ventas",
                                                   dimension="producto"),
                               SELECTION, {}, "UTC")
    assert result.method == "mean_by_dimension"
    assert result.facts[0]["value"] == 15

    trend(monkeypatch, [{"bucket": "1", "value": 2}, {"bucket": "2", "value": 4}])
    result = facts.build_facts(CTX, AnalyticsQuery(kind="average", metric="ventas"),
                               SELECTION, {}, "UTC")
    assert result.method == "mean_by_bucket"
    assert result.facts[0]["value"] == 3


def test_trend_uses_the_last_bucket_and_reports_insufficient_history(monkeypatch):
    trend(monkeypatch, [{"bucket": "1", "value": 10}, {"bucket": "2", "value": 15}])
    result = facts.build_facts(CTX, AnalyticsQuery(kind="trend", metric="ventas"),
                               SELECTION, {}, "UTC", locale="en")
    assert result.facts[0]["value"] == 15
    assert result.facts[0]["previous"] == 10
    assert result.facts[0]["change_pct"] == 50.0
    assert result.series[0]["bucket"] == "1"

    trend(monkeypatch, [{"bucket": "1", "value": 10}])
    result = facts.build_facts(CTX, AnalyticsQuery(kind="trend", metric="ventas"),
                               SELECTION, {}, "UTC")
    assert "insufficient_history" in result.caveats


def test_summary_is_bounded_to_three_metrics(monkeypatch):
    totals(monkeypatch)
    result = facts.build_facts(CTX, AnalyticsQuery(kind="summary"), SELECTION, {}, "UTC")
    assert [item["metric"] for item in result.facts] == ["ventas", "pedidos"]


def test_recommendations_use_the_five_percent_and_fifty_percent_rules(monkeypatch):
    totals(monkeypatch, current=90, previous=100)
    result = facts.build_facts(CTX, AnalyticsQuery(kind="recommendation", metric="ventas"),
                               SELECTION, {}, "UTC")
    assert result.recommendation["code"] == "review_decline"
    assert result.recommendation["evidence"]["change_pct"] == -10.0

    totals(monkeypatch, current=95, previous=100)
    result = facts.build_facts(CTX, AnalyticsQuery(kind="recommendation", metric="ventas"),
                               SELECTION, {}, "UTC")
    assert result.recommendation["code"] == "review_decline"

    totals(monkeypatch, current=100, previous=100)
    ranking(monkeypatch, [{"key": "A", "value": 60, "share": 60.0}])
    result = facts.build_facts(
        CTX, AnalyticsQuery(kind="recommendation", metric="ventas", dimension="producto"),
        SELECTION, {}, "UTC")
    assert result.recommendation["code"] == "review_concentration"
    assert result.recommendation["evidence"]["top_share"] == 60.0


def test_recommendation_is_localized(monkeypatch):
    totals(monkeypatch, current=100, previous=100)
    result = facts.build_facts(CTX, AnalyticsQuery(kind="recommendation", metric="ventas"),
                               SELECTION, {}, "UTC", locale="en")
    assert result.recommendation["label"] == "No relevant deviation is observed."
