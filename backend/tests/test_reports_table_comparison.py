"""Feature 072: the comparison period inside tables («Ver como tabla» and table components)."""
import pytest
import yaml

from tests.conftest import reauth, signed_in, sql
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
PREV_ROW = ("PREV", 1, "sale", "2026-09-25T15:00:00Z", "5", "P3")


@pytest.fixture
def compare_workspace(workspace, superuser):
    """The vibe-reporting workspace plus a table view and a product sold only before the period."""
    sql("INSERT INTO origin_sales VALUES (:d, :l, :k, CAST(:t AS timestamptz), "
        "CAST(:a AS numeric), :p)", d=PREV_ROW[0], l=PREV_ROW[1], k=PREV_ROW[2],
        t=PREV_ROW[3], a=PREV_ROW[4], p=PREV_ROW[5])
    path = workspace / REPORT
    data = yaml.safe_load(path.read_text(encoding="utf-8"))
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


def _table(client, view: str = "detalle", extra: str = "") -> dict:
    body = client.get(
        f"/api/reports/ventas/data?{SELECTION}&table=1&view={view}{extra}").json()
    return body["table"]


def test_the_table_unions_both_periods(compare_workspace):
    table = _table(compare_workspace)
    rows = {row["product"]: row for row in table["rows"]}
    assert set(rows) == {"P1", "P2", "P3"}          # P3 sold only in the comparison period
    # P1: a new product (previous 0), P3: gone in the current period (current 0, -100 %).
    assert rows["P1"]["net_sales"] == pytest.approx(7.5)
    assert rows["P1"]["__previous_net_sales"] == 0
    assert rows["P1"]["__variation_net_sales"] is None
    assert rows["P3"]["net_sales"] == 0
    assert rows["P3"]["__previous_net_sales"] == pytest.approx(5)
    assert rows["P3"]["__variation_net_sales"] == pytest.approx(-100)
    assert rows["P3"]["__difference_net_sales"] == pytest.approx(-5)


def test_the_ranking_table_unions_and_carries_each_previous_metric(compare_workspace):
    table = _table(compare_workspace, "productos")
    items = {item["key"]: item for item in table["items"]}
    assert set(items) == {"P1", "P2", "P3"}
    assert items["P3"]["value"] == 0
    assert items["P3"]["previous"] == pytest.approx(5)
    assert items["P3"]["change"]["pct"] == pytest.approx(-100)
    assert items["P3"]["previous_by_metric"]["net_sales"] == pytest.approx(5)
    assert table["row_count"] == 3


def test_totals_come_from_each_period_and_not_from_the_rows(compare_workspace):
    table = _table(compare_workspace)
    assert table["total"]["net_sales"] == pytest.approx(11.75)
    assert table["previous_total"]["net_sales"] == pytest.approx(5)
    # Non-additive metrics are recomputed over the whole selection for each period.
    assert table["total"]["avg_ticket"] == pytest.approx(11.75)
    assert table["previous_total"]["avg_ticket"] == pytest.approx(5)
    assert table["previous_total"]["orders"] == 1


def test_comparison_none_adds_no_columns(compare_workspace):
    body = compare_workspace.get(
        f"/api/reports/ventas/data?{SELECTION}&table=1&view=detalle&compare=none").json()
    table = body["table"]
    assert "comparison" not in table and "comparison_available" not in table
    assert not any(key.startswith("__previous_") for key in table["rows"][0])


def test_the_readers_switch_keeps_the_control_but_drops_the_columns(compare_workspace):
    table = _table(compare_workspace, extra="&table_compare=0")
    assert table["comparison_available"]["mode"] == "previous_period"
    assert "comparison" not in table
    assert not any(key.startswith("__previous_") for key in table["rows"][0])


def test_a_view_can_opt_out_of_the_comparison(workspace, superuser):
    path = workspace / REPORT
    data = yaml.safe_load(path.read_text(encoding="utf-8"))
    data["views"].append({
        "id": "sin", "type": "table", "dimensions": ["product"],
        "metrics": ["net_sales"], "compare": False,
    })
    path.write_text(yaml.safe_dump(data, sort_keys=False, allow_unicode=True), encoding="utf-8")
    lock(workspace)
    c = signed_in("root@example.com")
    apply(c)
    r = reauth(c).post("/api/integrations/ventas-prueba/run", json={"kind": "full"})
    assert r.status_code == 202, r.text
    run_worker_requests()
    table = _table(c, "sin")
    assert "comparison" not in table and "comparison_available" not in table


def test_every_filter_applies_to_both_periods(compare_workspace):
    table = _table(compare_workspace, extra="&filter.product=P3")
    assert table["row_count"] == 1
    row = table["rows"][0]
    assert row["product"] == "P3"
    assert row["net_sales"] == 0 and row["__previous_net_sales"] == pytest.approx(5)
    assert table["total"]["net_sales"] in (0, None)
    assert table["previous_total"]["net_sales"] == pytest.approx(5)


def test_every_comparison_column_sorts(compare_workspace):
    table = _table(compare_workspace, extra="&sort=__variation_net_sales&dir=asc")
    assert table["rows"][0]["product"] == "P3"      # -100 % first, rows without a previous last
    table = _table(compare_workspace, extra="&sort=__previous_net_sales&dir=desc")
    assert table["rows"][0]["product"] == "P3"


def test_the_inline_table_limit_applies_after_the_union(workspace, superuser):
    sql("INSERT INTO origin_sales VALUES ('PREV', 1, 'sale', CAST('2026-09-25T15:00:00Z' "
        "AS timestamptz), CAST('5' AS numeric), 'P3')")
    path = workspace / REPORT
    data = yaml.safe_load(path.read_text(encoding="utf-8"))
    data["views"].append({
        "id": "detalle", "type": "table", "dimensions": ["product"],
        "metrics": ["net_sales"], "limit": 2,
    })
    path.write_text(yaml.safe_dump(data, sort_keys=False, allow_unicode=True), encoding="utf-8")
    lock(workspace)
    c = signed_in("root@example.com")
    apply(c)
    r = reauth(c).post("/api/integrations/ventas-prueba/run", json={"kind": "full"})
    assert r.status_code == 202, r.text
    run_worker_requests()
    body = c.get(f"/api/reports/ventas/data?{SELECTION}").json()
    table = next(view for view in body["views"] if view.get("id") == "detalle")
    assert table["truncated"] is True
    assert len(table["rows"]) == 2
    assert table["row_count"] == 3          # the union, not the current period, is the denominator
    assert {row["product"] for row in table["rows"]} == {"P1", "P2"}


def test_the_table_switch_is_part_of_the_cache_key(compare_workspace):
    on = compare_workspace.get(f"/api/reports/ventas/data?{SELECTION}")
    off = compare_workspace.get(f"/api/reports/ventas/data?{SELECTION}&table_compare=0")
    assert on.status_code == off.status_code == 200
    assert on.headers["etag"] != off.headers["etag"]
    table_on = next(v for v in on.json()["views"] if v.get("id") == "detalle")
    table_off = next(v for v in off.json()["views"] if v.get("id") == "detalle")
    assert "comparison" in table_on and "comparison" not in table_off


def test_the_direct_read_dialog_sorts_by_the_comparison_columns():
    """The BI-ready path pages the full payload it already read; the new columns sort there too."""
    from types import SimpleNamespace

    from app.engine import report as engine

    ctx = SimpleNamespace(metrics={"net_sales": {"label": "Ventas", "format": "currency"}},
                          dimensions={"product": {"label": "Producto"}})
    payload = {
        "views": [{
            "id": "productos", "type": "ranking", "metric": "net_sales",
            "dimension": "product", "label": "Ventas", "dimension_label": "Producto",
            "format": "currency", "total": {"net_sales": 11.75},
            "previous_total": {"net_sales": 5.0},
            "comparison": {"mode": "previous_period",
                           "previous": {"from": "2026-09-25", "to": "2026-09-26"}},
            "items": [
                {"key": "P1", "value": 7.5, "share": 63.8, "previous": 0,
                 "change": {"pct": None, "new": True},
                 "previous_by_metric": {"net_sales": 0}},
                {"key": "P3", "value": 0, "share": 0, "previous": 5,
                 "change": {"pct": -100, "new": False},
                 "previous_by_metric": {"net_sales": 5}},
            ],
        }],
    }
    view = {"id": "productos", "type": "ranking", "dimension": "product"}
    table = engine.dialog_table_from_payload(ctx, payload, view,
                                             sort="__variation_net_sales", direction="asc")
    assert [item["key"] for item in table["items"]] == ["P3", "P1"]
    assert table["items"][0]["previous_by_metric"]["net_sales"] == 5
