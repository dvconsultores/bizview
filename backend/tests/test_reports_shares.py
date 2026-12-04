"""Feature 065: totals in the view payloads, dual metrics and the custom comparison range."""
from datetime import date

import pytest
import yaml

from tests.conftest import reauth, signed_in
from tests.test_runner import origin as origin  # fixture
from tests.test_runner import pg_source as pg_source  # fixture
from tests.test_vibe_reporting import (  # fixtures and helpers of the vibe-reporting suite
    SELECTION,
    apply,
    lock,
    run_worker_requests,
)
from tests.test_vibe_reporting import workspace as workspace

REPORT = "reports/ventas/report.yaml"


@pytest.fixture
def shares_workspace(workspace, superuser):
    """The vibe-reporting workspace with a dual ranking, a table and `compare: custom` enabled."""
    path = workspace / REPORT
    data = yaml.safe_load(path.read_text(encoding="utf-8"))
    data["compare"]["allowed"] = ["none", "previous_period", "previous_year", "custom"]
    data["appearance"] = {"text_size": "muy_grande"}
    for view in data["views"]:
        if view.get("id") == "productos":
            view.pop("metric", None)
            view["metrics"] = ["net_sales", "orders"]
    data["views"].append({
        "id": "detalle", "type": "table", "dimensions": ["product"],
        "metrics": ["net_sales", "orders", "avg_ticket"], "limit": 50,
    })
    path.write_text(yaml.safe_dump(data, sort_keys=False, allow_unicode=True), encoding="utf-8")
    lock(workspace)
    c = signed_in("root@example.com")
    apply(c)
    r = reauth(c).post("/api/integrations/ventas-prueba/run", json={"kind": "full"})
    assert r.status_code == 202, r.text
    run_worker_requests()
    return c


def _ranking(body: dict) -> dict:
    return next(view for view in body["views"] if view.get("id") == "productos")


def _table(body: dict) -> dict:
    return next(view for view in body["views"] if view.get("id") == "detalle")


def test_report_appearance_is_sent_to_the_client(shares_workspace):
    body = shares_workspace.get("/api/reports/ventas").json()
    assert body["appearance"] == {"text_size": "muy_grande"}


def test_ranking_payload_carries_the_grand_total_and_previous_total(shares_workspace):
    body = shares_workspace.get(f"/api/reports/ventas/data?{SELECTION}").json()
    ranking = _ranking(body)
    # Origin, 27-28 Sep: 10.50 + 4.25 - 3 = 11.75 over two products.
    assert ranking["total"]["net_sales"] == 11.75
    assert ranking["total"]["orders"] == 1
    # No rows in the comparison range: a count aggregates as 0, a sum as NULL.
    assert ranking["previous_total"] == {"net_sales": None, "orders": 0.0}
    assert sum(item["share"] or 0 for item in ranking["items"]) == pytest.approx(100.0)


def test_a_cross_filter_changes_the_total(shares_workspace):
    body = shares_workspace.get(
        f"/api/reports/ventas/data?{SELECTION}&filter.product=P1").json()
    ranking = _ranking(body)
    assert ranking["total"]["net_sales"] == 7.5
    assert [item["share"] for item in ranking["items"]] == [pytest.approx(100.0)]


def test_table_payload_carries_totals_and_additivity(shares_workspace):
    body = shares_workspace.get(f"/api/reports/ventas/data?{SELECTION}").json()
    table = _table(body)
    assert table["total"] == {"net_sales": 11.75, "orders": 1, "avg_ticket": 11.75}
    kinds = {column["id"]: column for column in table["columns"]}
    assert kinds["net_sales"]["additive"] is True
    assert kinds["orders"]["additive"] is True
    assert kinds["avg_ticket"]["additive"] is False       # a formula is derived, never shared


def test_ranking_shows_both_metrics_and_both_shares(shares_workspace):
    body = shares_workspace.get(f"/api/reports/ventas/data?{SELECTION}").json()
    ranking = _ranking(body)
    assert ranking["metric"] == "net_sales" and ranking["secondary"] == "orders"
    assert ranking["secondary_label"] == "Pedidos"
    items = {item["key"]: item for item in ranking["items"]}
    assert items["P1"]["value"] == 7.5
    # One sale document (A1) over both products, counted once per product row.
    assert items["P1"]["secondary_value"] == 1
    assert items["P2"]["secondary_value"] == 1
    assert items["P1"]["secondary_share"] == pytest.approx(100.0)


def test_custom_comparison_range_feeds_previous_figures(shares_workspace):
    query = (f"{SELECTION}&compare=custom&compare_from=2026-09-27&compare_to=2026-09-28")
    body = shares_workspace.get(f"/api/reports/ventas/data?{query}").json()
    assert body["selection"]["compare"] == "custom"
    assert body["selection"]["previous"] == {"from": "2026-09-27", "to": "2026-09-28"}
    kpis = {item["metric"]: item for item in body["views"][0]["items"]}
    assert kpis["net_sales"]["previous"] == 11.75
    assert _ranking(body)["previous_total"]["net_sales"] == 11.75


def test_empty_comparison_range_has_no_previous_figure(shares_workspace):
    query = (f"{SELECTION}&compare=custom&compare_from=2025-01-01&compare_to=2025-01-02")
    body = shares_workspace.get(f"/api/reports/ventas/data?{query}").json()
    kpis = {item["metric"]: item for item in body["views"][0]["items"]}
    assert kpis["net_sales"]["previous"] is None
    # The card reads `previous === null` to print «Sin datos en el período de comparación».
    assert kpis["net_sales"]["change"]["pct"] is None


def test_custom_comparison_needs_both_dates(shares_workspace):
    r = shares_workspace.get(f"/api/reports/ventas/data?{SELECTION}&compare=custom")
    assert r.status_code == 422, r.text
    assert "comparación personalizada" in r.json()["error"]["message"]


def test_a_custom_comparison_longer_than_three_years_is_refused(shares_workspace):
    r = shares_workspace.get(
        f"/api/reports/ventas/data?{SELECTION}&compare=custom"
        "&compare_from=2020-01-01&compare_to=2026-01-01")
    assert r.status_code == 422
    assert "3 años" in r.json()["error"]["message"]


def test_the_previous_year_alias_uses_the_same_engine_path(shares_workspace):
    body = shares_workspace.get(
        f"/api/reports/ventas/data?{SELECTION}&compare=same_period_previous_year").json()
    assert body["selection"]["compare"] == "previous_year"


def test_periods_custom_comparison_is_validated_without_a_report():
    from app.engine import periods
    sel = periods.resolve("mtd", "custom", date(2026, 12, 1),
                          compare_custom=(date(2026, 11, 1), date(2026, 11, 30)))
    assert sel.compare == "custom"
    assert (sel.previous.start.isoformat(), sel.previous.end.isoformat()) == (
        "2026-11-01", "2026-11-30")
    with pytest.raises(periods.PeriodError):
        periods.resolve("mtd", "custom", date(2026, 12, 1))
    with pytest.raises(periods.PeriodError):
        periods.resolve("mtd", "custom", date(2026, 12, 1),
                        compare_custom=(date(2026, 11, 30), date(2026, 11, 1)))


# --- Feature 067: the payload facts the table dialog needs -------------------------------------


def _trend(body: dict) -> dict:
    return next(view for view in body["views"] if view.get("id") == "tendencia")


def test_definition_states_additivity_and_the_shares_switch(shares_workspace):
    body = shares_workspace.get("/api/reports/ventas").json()
    assert body["metrics"]["net_sales"]["additive"] is True
    assert body["metrics"]["orders"]["additive"] is True
    assert body["metrics"]["avg_ticket"]["additive"] is False
    assert body["interactions"]["data_table_shares"] is True


def test_the_shares_switch_can_turn_the_columns_off(workspace, superuser):
    path = workspace / REPORT
    data = yaml.safe_load(path.read_text(encoding="utf-8"))
    data["interactions"] = {"data_table_shares": False}
    path.write_text(yaml.safe_dump(data, sort_keys=False, allow_unicode=True), encoding="utf-8")
    lock(workspace)
    c = signed_in("root@example.com")
    apply(c)
    assert c.get("/api/reports/ventas").json()["interactions"]["data_table_shares"] is False


def test_trend_payload_carries_its_total(shares_workspace):
    body = shares_workspace.get(f"/api/reports/ventas/data?{SELECTION}").json()
    trend = _trend(body)
    assert trend["total"] == {"net_sales": 11.75}
    # The buckets add up to the same selection total the dialog prints.
    assert sum(point["value"] or 0 for point in trend["points"]) == pytest.approx(11.75)


def test_an_untouched_list_has_no_row_count(shares_workspace):
    body = shares_workspace.get(f"/api/reports/ventas/data?{SELECTION}").json()
    assert "row_count" not in _ranking(body)
    assert "row_count" not in _table(body)


@pytest.fixture
def truncated_workspace(workspace, superuser):
    """Feature 067: a ranking cut at one row, so the caption has a denominator to print."""
    path = workspace / REPORT
    data = yaml.safe_load(path.read_text(encoding="utf-8"))
    for view in data["views"]:
        if view.get("id") == "productos":
            view["limit"] = 1
    path.write_text(yaml.safe_dump(data, sort_keys=False, allow_unicode=True), encoding="utf-8")
    lock(workspace)
    c = signed_in("root@example.com")
    apply(c)
    r = reauth(c).post("/api/integrations/ventas-prueba/run", json={"kind": "full"})
    assert r.status_code == 202, r.text
    run_worker_requests()
    return c


def test_a_truncated_ranking_reports_the_selection_size(truncated_workspace):
    body = truncated_workspace.get(f"/api/reports/ventas/data?{SELECTION}").json()
    ranking = _ranking(body)
    assert ranking["truncated"] is True
    assert len(ranking["items"]) == 1
    assert ranking["row_count"] == 2          # two products in the selection, one drawn
    assert ranking["total"]["net_sales"] == 11.75


# --- Feature 067: the table dialog asks for the complete, paged result ---------------------------


def _table_payload(client, extra: str = "") -> dict:
    body = client.get(f"/api/reports/ventas/data?{SELECTION}&table=1&view=productos{extra}").json()
    return body["table"]


def test_the_table_dialog_ignores_the_views_limit(truncated_workspace):
    table = _table_payload(truncated_workspace)
    assert table["row_count"] == 2                  # the selection's rows, not the view's limit 1
    assert len(table["items"]) == 2
    assert table["page"] == 1 and table["size"] == 50 and table["dir"] == "desc"
    assert table["total"]["net_sales"] == 11.75
    assert table["items"][0]["key"] == "P1"         # the primary metric descending by default


def test_the_table_dialog_pages(truncated_workspace):
    table = _table_payload(truncated_workspace, "&size=1&page=2")
    assert table["row_count"] == 2
    assert len(table["items"]) == 1
    assert table["items"][0]["key"] == "P2"
    assert table["items"][0]["value"] == 4.25


def test_the_table_dialog_searches_and_subtotals(truncated_workspace):
    table = _table_payload(truncated_workspace, "&q=P2")
    assert table["row_count"] == 1
    assert [item["key"] for item in table["items"]] == ["P2"]
    assert table["subtotal"]["net_sales"] == 4.25


def test_the_table_dialog_sorts_by_metric_and_share(truncated_workspace):
    by_metric = _table_payload(truncated_workspace, "&sort=net_sales&dir=asc")
    share = _table_payload(truncated_workspace, "&sort=__share_net_sales&dir=asc")
    assert [item["value"] for item in by_metric["items"]] == [4.25, 7.5]
    assert [item["key"] for item in share["items"]] == [item["key"] for item in by_metric["items"]]
    assert share["items"][0]["share"] == pytest.approx((4.25 / 11.75) * 100)


def test_the_table_dialog_refuses_a_view_that_is_not_a_ranking_or_table(truncated_workspace):
    r = truncated_workspace.get(
        f"/api/reports/ventas/data?{SELECTION}&table=1&view=resumen")
    assert r.status_code == 422, r.text


def test_the_table_dialog_accepts_a_view_index(truncated_workspace):
    # The report declares resumen, tendencia, productos: index 2 is the ranking.
    body = truncated_workspace.get(
        f"/api/reports/ventas/data?{SELECTION}&table=1&view_index=2").json()
    assert body["table"]["row_count"] == 2


# --- Feature 067: the dialog follows the active cross-filters, like the card it belongs to --------


def test_the_table_follows_several_values_of_one_dimension(truncated_workspace):
    query = (f"{SELECTION}&table=1&view=productos"
             "&filter.product=P1&filter.product=P2")
    table = truncated_workspace.get(f"/api/reports/ventas/data?{query}").json()["table"]
    assert table["row_count"] == 2
    assert {item["key"] for item in table["items"]} == {"P1", "P2"}
    assert table["total"]["net_sales"] == 11.75


def test_the_owner_table_keeps_every_value_of_its_dimension(truncated_workspace):
    # Feature 063b: the card whose dimension was clicked keeps its unfiltered-by-own-dimension data.
    query = (f"{SELECTION}&table=1&view=productos&filter.product=P1"
             "&source.product=productos&component=productos")
    table = truncated_workspace.get(f"/api/reports/ventas/data?{query}").json()["table"]
    assert table["row_count"] == 2
    assert [item["key"] for item in table["items"]] == ["P1", "P2"]
    assert table["total"]["net_sales"] == 11.75


def test_another_cards_table_is_narrowed_by_the_filter(truncated_workspace):
    query = (f"{SELECTION}&table=1&view=productos&filter.product=P1"
             "&source.product=otra-tarjeta&component=productos")
    table = truncated_workspace.get(f"/api/reports/ventas/data?{query}").json()["table"]
    assert table["row_count"] == 1
    assert [item["key"] for item in table["items"]] == ["P1"]
    assert table["total"]["net_sales"] == 7.5
