from datetime import date

import pytest

from app.analytics.schema import AnalyticsQuery, AnalyticsSelection


def test_total_query_defaults_to_the_current_scope():
    query = AnalyticsQuery(kind="total", metric="ventas")
    assert query.to_document() == {"kind": "total", "metric": "ventas",
                                   "direction": "top", "limit": 5, "filters": []}


def test_ranking_needs_a_dimension_and_a_bounded_limit():
    with pytest.raises(ValueError):
        AnalyticsQuery(kind="ranking", metric="ventas")
    with pytest.raises(ValueError):
        AnalyticsQuery(kind="ranking", metric="ventas", dimension="vendedor", limit=11)


def test_custom_dates_are_only_valid_with_custom_periods():
    with pytest.raises(ValueError):
        AnalyticsQuery(kind="total", metric="ventas", from_=date(2026, 1, 1))
    query = AnalyticsQuery(kind="total", metric="ventas", period="custom",
                           from_=date(2026, 1, 1), to=date(2026, 1, 31))
    assert query.from_ == date(2026, 1, 1)


def test_selection_pairs_carry_filters_and_dates():
    selection = AnalyticsSelection(period="mtd", compare="previous_period",
                                   filters={"marca": ["REVEEX"]})
    assert ("filter.marca", "REVEEX") in selection.pairs()
    assert ("period", "mtd") in selection.pairs()
