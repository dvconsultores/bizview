"""The deterministic parser's contract (feature 069): 60 Spanish + 40 English phrases.

`today` is fixed to 2026-12-03 (a Thursday) in America/Bogota, so the relative dates are
reproducible: this week starts Monday 2026-11-30; December is the current month; January is the
most recent January; "últimos 12 meses" ends on 30 November 2026.
"""
from dataclasses import replace
from datetime import date

import pytest

from app.voice import parser

TODAY = date(2026, 12, 3)

DASHBOARDS = (
    parser.DashboardName("ventas-marca", "Ventas por marca", "ventas-marca",
                        title_en="Sales by brand"),
    parser.DashboardName("margen", "Margen", "margen", title_en="Margin"),
)
DIMENSIONS = (
    parser.DimensionName("marca", "Marca", "Brand"),
    parser.DimensionName("producto", "Producto", "Product"),
    parser.DimensionName("cliente", "Cliente", "Customer"),
    parser.DimensionName("vendedor", "Vendedor", "Seller"),
)
COMPONENTS = (
    parser.ComponentName("c1", "Clientes por monto", "Customers by amount"),
    parser.ComponentName("c2", "Productos", "Products"),
)


def parse_context(*, report_id: str | None = "ventas-marca") -> parser.ParseContext:
    return parser.ParseContext(
        today=TODAY, timezone="America/Bogota", locale="es", dashboards=DASHBOARDS,
        report_id=report_id, report_title="Ventas por marca",
        dimensions=DIMENSIONS, components=COMPONENTS,
        periods_allowed=("today", "yesterday", "last_7_days", "mtd", "last_month", "qtd",
                         "ytd", "last_12_months", "custom"),
        comparisons_allowed=("none", "previous_period", "previous_year", "custom"),
    )


SPANISH = [
    # --- period words (1-20)
    ("hoy", {"action": "set", "period": "today"}),
    ("ayer", {"action": "set", "period": "yesterday"}),
    ("esta semana", {"action": "set", "period": "custom",
                     "from": "2026-11-30", "to": "2026-12-03"}),
    ("este mes", {"action": "set", "period": "mtd"}),
    ("mes pasado", {"action": "set", "period": "last_month"}),
    ("mes anterior", {"action": "set", "period": "last_month"}),
    ("este trimestre", {"action": "set", "period": "qtd"}),
    ("trimestre en curso", {"action": "set", "period": "qtd"}),
    ("este año", {"action": "set", "period": "ytd"}),
    ("año en curso", {"action": "set", "period": "ytd"}),
    ("año pasado", {"action": "set", "period": "custom",
                    "from": "2025-01-01", "to": "2025-12-31"}),
    ("últimos 7 días", {"action": "set", "period": "last_7_days"}),
    ("últimos 12 meses", {"action": "set", "period": "last_12_months"}),
    ("diciembre", {"action": "set", "period": "custom",
                   "from": "2026-12-01", "to": "2026-12-31"}),
    ("noviembre", {"action": "set", "period": "custom",
                   "from": "2026-11-01", "to": "2026-11-30"}),
    ("enero", {"action": "set", "period": "custom",
               "from": "2026-01-01", "to": "2026-01-31"}),
    ("del 1 al 15 de noviembre", {"action": "set", "period": "custom",
                                  "from": "2026-11-01", "to": "2026-11-15"}),
    ("entre el 1 y el 15 de noviembre", {"action": "set", "period": "custom",
                                         "from": "2026-11-01", "to": "2026-11-15"}),
    ("del 1 de noviembre al 15 de diciembre", {"action": "set", "period": "custom",
                                               "from": "2026-11-01", "to": "2026-12-15"}),
    ("del 1 al 15 de enero", {"action": "set", "period": "custom",
                              "from": "2026-01-01", "to": "2026-01-15"}),
    # --- comparison words (21-32)
    ("comparado con el mes pasado", {"action": "set", "compare": "previous_period"}),
    ("versus el mes anterior", {"action": "set", "compare": "previous_period"}),
    ("contra el año pasado", {"action": "set", "compare": "previous_year"}),
    ("vs el año anterior", {"action": "set", "compare": "previous_year"}),
    ("comparado con noviembre", {"action": "set", "compare": "custom",
                                 "compare_from": "2026-11-01",
                                 "compare_to": "2026-11-30"}),
    ("mismo trimestre del año pasado", {"action": "set", "compare": "previous_year"}),
    ("compara con el año anterior", {"action": "set", "compare": "previous_year"}),
    ("sin comparación", {"action": "set", "compare": "none"}),
    ("no compares", {"action": "set", "compare": "none"}),
    ("ventas por marca de diciembre comparado con el mes pasado",
     {"action": "set", "period": "custom", "from": "2026-12-01", "to": "2026-12-31",
      "compare": "previous_period"}),
    ("ventas por marca del año en curso", {"action": "set", "period": "ytd"}),
    ("ventas por marca comparado con el año pasado",
     {"action": "set", "compare": "previous_year"}),
    # --- filters (33-46)
    ("filtra por reveex", {"action": "filter",
                           "filters": [{"dimension": "__value__", "values": ["reveex"]}]}),
    ("filtra por reveex y calbos", {"action": "filter",
                                    "filters": [
                                        {"dimension": "__value__", "values": ["reveex"]},
                                        {"dimension": "__value__", "values": ["calbos"]}]}),
    ("filtra por marca reveex", {"action": "filter",
                                 "filters": [{"dimension": "marca", "values": ["reveex"]}]}),
    ("filtra por la marca reveex", {"action": "filter",
                                    "filters": [{"dimension": "marca",
                                                 "values": ["reveex"]}]}),
    ("filtra marca reveex y calbos", {"action": "filter",
                                      "filters": [{"dimension": "marca",
                                                   "values": ["reveex", "calbos"]}]}),
    ("solo el vendedor Jesús Castellano",
     {"action": "filter", "filters": [{"dimension": "vendedor",
                                       "values": ["jesus castellano"]}]}),
    ("solo vendedor jesus castellano",
     {"action": "filter", "filters": [{"dimension": "vendedor",
                                       "values": ["jesus castellano"]}]}),
    ("solo el cliente Biológicos Forte",
     {"action": "filter", "filters": [{"dimension": "cliente",
                                       "values": ["biologicos forte"]}]}),
    ("quita el filtro de marca", {"action": "unfilter",
                                  "filters": [{"dimension": "marca", "values": []}]}),
    ("quita el filtro de vendedor", {"action": "unfilter",
                                     "filters": [{"dimension": "vendedor", "values": []}]}),
    ("quita reveex", {"action": "unfilter",
                      "filters": [{"dimension": "__value__", "values": ["reveex"]}]}),
    ("limpia todo", {"action": "clear"}),
    ("limpia los filtros", {"action": "clear"}),
    ("clear all", {"action": "clear"}),
    ("borra los filtros", {"action": "clear"}),
    # --- cards, table, navigation (47-58)
    ("amplía clientes por monto", {"action": "maximize", "component": "c1"}),
    ("amplia la tarjeta clientes por monto", {"action": "maximize", "component": "c1"}),
    ("maximiza productos", {"action": "maximize", "component": "c2"}),
    ("muéstrame la tabla de productos", {"action": "table", "component": "c2"}),
    ("ver como tabla productos", {"action": "table", "component": "c2"}),
    ("siguiente", {"action": "next"}),
    ("anterior", {"action": "previous"}),
    ("cierra", {"action": "close"}),
    ("cierra la tarjeta", {"action": "close"}),
    ("muéstrame la tabla de clientes por monto", {"action": "table", "component": "c1"}),
    ("la siguiente tarjeta", {"action": "next"}),
    # --- refused (59-60)
    ("descarga el PDF", {"action": "refused"}),
    ("envíalo por correo", {"action": "refused"}),
]

ENGLISH = [
    ("today", {"action": "set", "period": "today"}),
    ("yesterday", {"action": "set", "period": "yesterday"}),
    ("this week", {"action": "set", "period": "custom",
                   "from": "2026-11-30", "to": "2026-12-03"}),
    ("this month", {"action": "set", "period": "mtd"}),
    ("last month", {"action": "set", "period": "last_month"}),
    ("this quarter", {"action": "set", "period": "qtd"}),
    ("last quarter", {"action": "set", "period": "custom",
                      "from": "2026-07-01", "to": "2026-09-30"}),
    ("this year", {"action": "set", "period": "ytd"}),
    ("last year", {"action": "set", "period": "custom",
                   "from": "2025-01-01", "to": "2025-12-31"}),
    ("last 7 days", {"action": "set", "period": "last_7_days"}),
    ("last 12 months", {"action": "set", "period": "last_12_months"}),
    ("december", {"action": "set", "period": "custom",
                  "from": "2026-12-01", "to": "2026-12-31"}),
    ("november", {"action": "set", "period": "custom",
                  "from": "2026-11-01", "to": "2026-11-30"}),
    ("january", {"action": "set", "period": "custom",
                 "from": "2026-01-01", "to": "2026-01-31"}),
    ("from November 1 to 15", {"action": "set", "period": "custom",
                               "from": "2026-11-01", "to": "2026-11-15"}),
    ("from January 1 to December 15", {"action": "set", "period": "custom",
                                       "from": "2026-01-01", "to": "2026-12-15"}),
    ("compared with last month", {"action": "set", "compare": "previous_period"}),
    ("versus the previous month", {"action": "set", "compare": "previous_period"}),
    ("compared with November", {"action": "set", "compare": "custom",
                                "compare_from": "2026-11-01",
                                "compare_to": "2026-11-30"}),
    ("same quarter last year", {"action": "set", "compare": "previous_year"}),
    ("no comparison", {"action": "set", "compare": "none"}),
    ("Sales by brand for December compared with last month",
     {"action": "set", "period": "custom", "from": "2026-12-01", "to": "2026-12-31",
      "compare": "previous_period"}),
    ("filter by reveex", {"action": "filter",
                          "filters": [{"dimension": "__value__", "values": ["reveex"]}]}),
    ("filter by reveex and calbos", {"action": "filter",
                                     "filters": [
                                         {"dimension": "__value__", "values": ["reveex"]},
                                         {"dimension": "__value__", "values": ["calbos"]}]}),
    ("filter by brand reveex", {"action": "filter",
                                "filters": [{"dimension": "marca", "values": ["reveex"]}]}),
    ("only the seller Jesus Castellano",
     {"action": "filter", "filters": [{"dimension": "vendedor",
                                       "values": ["jesus castellano"]}]}),
    ("remove the brand filter", {"action": "unfilter",
                                 "filters": [{"dimension": "marca", "values": []}]}),
    ("remove reveex", {"action": "unfilter",
                       "filters": [{"dimension": "__value__", "values": ["reveex"]}]}),
    ("clear all", {"action": "clear"}),
    ("maximize customers by amount", {"action": "maximize", "component": "c1"}),
    ("show the table of products", {"action": "table", "component": "c2"}),
    ("open sales by brand", {"action": "open", "dashboard": "ventas-marca"}),
    ("open margin", {"action": "open", "dashboard": "margen"}),
    ("next", {"action": "next"}),
    ("previous", {"action": "previous"}),
    ("close", {"action": "close"}),
    ("download the PDF", {"action": "refused"}),
    ("send it by email", {"action": "refused"}),
    ("switch to dark theme", {"action": "refused"}),
    ("create a dashboard", {"action": "refused"}),
]


def _doc(phrase: str, *, report_id: str | None = "ventas-marca") -> dict:
    result = parser.parse(phrase, parse_context(report_id=report_id))
    assert result is not None, phrase
    return result.to_document()


@pytest.mark.parametrize("phrase,expected", SPANISH)
def test_spanish_phrases(phrase: str, expected: dict):
    expected = dict(expected)
    if expected["action"] == "open":
        expected["dashboard"] = "ventas-marca"
    report_id = None if expected["action"] == "open" else "ventas-marca"
    assert _doc(phrase, report_id=report_id) == expected


@pytest.mark.parametrize("phrase,expected", ENGLISH)
def test_english_phrases(phrase: str, expected: dict):
    expected = dict(expected)
    report_id = None if expected["action"] == "open" else "ventas-marca"
    assert _doc(phrase, report_id=report_id) == expected


def test_the_table_has_the_size_the_brief_asks_for():
    assert len(SPANISH) == 60
    assert len(ENGLISH) == 40


@pytest.mark.parametrize("phrase", ["hazme un café", "cuéntame un chiste", "cocina un bistec",
                                     "cook a steak"])
def test_irrelevant_phrases_are_refused_without_the_model(phrase: str):
    parsed = parser.parse(phrase, parse_context())
    assert parsed is not None and parsed.action == "refused"


@pytest.mark.parametrize("phrase", ["¿cómo van las ventas?", "what is the weather",
                                   "cuánto vendimos ayer", "how are sales"])
def test_free_questions_are_refused_without_a_model_call(phrase: str):
    result = parser.parse(phrase, parse_context())
    assert result is not None and result.action == "refused"


def test_november_against_october_uses_presets_when_custom_comparison_is_not_allowed():
    ctx = replace(
        parse_context(),
        periods_allowed=("mtd", "last_month", "custom"),
        comparisons_allowed=("none", "previous_period", "previous_year"),
    )
    result = parser.parse("Genera noviembre contra octubre.", ctx)
    assert result is not None
    assert result.to_document() == {
        "action": "set", "period": "last_month", "compare": "previous_period",
    }


def test_a_report_that_allows_custom_comparison_keeps_the_exact_months():
    result = parser.parse("Genera noviembre contra octubre.", parse_context())
    assert result is not None
    assert result.to_document() == {
        "action": "set",
        "period": "custom", "from": "2026-11-01", "to": "2026-11-30",
        "compare": "custom", "compare_from": "2026-10-01", "compare_to": "2026-10-31",
    }


def test_a_plain_year_is_a_custom_year_period():
    result = parser.parse("genera 2026", parse_context())
    assert result is not None
    assert result.to_document() == {
        "action": "set", "period": "custom", "from": "2026-01-01", "to": "2026-12-31",
    }


def test_two_named_months_accept_comparado_without_con():
    result = parser.parse("genera diciembre comparado octubre", parse_context())
    assert result is not None
    assert result.to_document() == {
        "action": "set", "period": "custom", "compare": "custom",
        "from": "2026-12-01", "to": "2026-12-31",
        "compare_from": "2026-10-01", "compare_to": "2026-10-31",
    }


@pytest.mark.parametrize("phrase", ["filtra por jesus", "filtrame por jesus", "busca jesus"])
def test_any_filter_verb_keeps_the_value_for_local_matching(phrase: str):
    result = parser.parse(phrase, parse_context())
    assert result is not None and result.action == "filter"
    assert result.to_document()["filters"] == [{"dimension": "__value__", "values": ["jesus"]}]
