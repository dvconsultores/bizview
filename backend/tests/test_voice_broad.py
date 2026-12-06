"""Broad natural-language voice commands and the hard safety boundary (feature 069)."""
from dataclasses import replace
from datetime import date

import pytest

from app.voice import parser
from app.voice.parser import ParseContext
from tests.test_voice_parser import parse_context


def _doc(phrase: str, ctx: ParseContext | None = None) -> dict:
    parsed = parser.parse(phrase, ctx or parse_context())
    assert parsed is not None, phrase
    return parsed.to_document()


@pytest.mark.parametrize("phrase,expected", [
    ("genera 2026", {"action": "set", "period": "custom",
                     "from": "2026-01-01", "to": "2026-12-31"}),
    ("año 2025", {"action": "set", "period": "custom",
                  "from": "2025-01-01", "to": "2025-12-31"}),
    ("diciembre de 2026", {"action": "set", "period": "custom",
                           "from": "2026-12-01", "to": "2026-12-31"}),
    ("último trimestre", {"action": "set", "period": "custom",
                          "from": "2026-07-01", "to": "2026-09-30"}),
    ("genera diciembre comparado octubre", {
        "action": "set", "period": "custom", "compare": "custom",
        "from": "2026-12-01", "to": "2026-12-31",
        "compare_from": "2026-10-01", "compare_to": "2026-10-31"}),
    ("compara 2026 frente a 2025", {
        "action": "set", "period": "custom", "compare": "custom",
        "from": "2026-01-01", "to": "2026-12-31",
        "compare_from": "2025-01-01", "compare_to": "2025-12-31"}),
    ("diciembre en comparación con octubre", {
        "action": "set", "period": "custom", "compare": "custom",
        "from": "2026-12-01", "to": "2026-12-31",
        "compare_from": "2026-10-01", "compare_to": "2026-10-31"}),
    ("diciembre respecto a octubre", {
        "action": "set", "period": "custom", "compare": "custom",
        "from": "2026-12-01", "to": "2026-12-31",
        "compare_from": "2026-10-01", "compare_to": "2026-10-31"}),
    ("diciembre comparado al año pasado", {
        "action": "set", "period": "custom", "compare": "previous_year",
        "from": "2026-12-01", "to": "2026-12-31"}),
    ("dame diciembre", {"action": "set", "period": "custom",
                        "from": "2026-12-01", "to": "2026-12-31"}),
    ("muéstrame la tabla de productos", {"action": "table", "component": "c2"}),
])
def test_broad_period_and_comparison_phrases(phrase: str, expected: dict):
    assert _doc(phrase) == expected


@pytest.mark.parametrize("phrase,expected", [
    ("filtra por biológicos forte", [
        {"dimension": "__value__", "values": ["biologicos forte"]}]),
    ("filtra por biologicos fuerte", [
        {"dimension": "__value__", "values": ["biologicos fuerte"]}]),
    ("filtra por favor biológicos forte", [
        {"dimension": "__value__", "values": ["biologicos forte"]}]),
    ("muestra únicamente el cliente Biológicos Forte", [
        {"dimension": "cliente", "values": ["biologicos forte"]}]),
    ("aplica marca Reveex", [{"dimension": "marca", "values": ["reveex"]}]),
    ("dame el vendedor Jesús Castellano", [
        {"dimension": "vendedor", "values": ["jesus castellano"]}]),
    ("pon marca Reveex y vendedor Jesús", [
        {"dimension": "marca", "values": ["reveex"]},
        {"dimension": "vendedor", "values": ["jesus"]}]),
    ("filtra por marca reveex y calbos", [
        {"dimension": "marca", "values": ["reveex", "calbos"]}]),
    ("filtra por marca reveex y vendedor jesus", [
        {"dimension": "marca", "values": ["reveex"]},
        {"dimension": "vendedor", "values": ["jesus"]}]),
    ("filtra por reveex, calbos", [
        {"dimension": "__value__", "values": ["reveex"]},
        {"dimension": "__value__", "values": ["calbos"]}]),
    ("quita el filtro de marca", [{"dimension": "marca", "values": []}]),
])
def test_broad_filter_forms(phrase: str, expected: list[dict]):
    document = _doc(phrase)
    assert document["action"] in ("filter", "unfilter")
    assert document["filters"] == expected


@pytest.mark.parametrize("phrase", [
    "cocina un bistec", "cook a steak", "dime un chiste", "what is the weather",
    "envía un correo", "descarga el PDF", "crea un tablero", "cambia la contraseña",
    "borra todos los datos",
])
def test_unrelated_requests_are_refused(phrase: str):
    parsed = parser.parse(phrase, parse_context())
    assert parsed is not None and parsed.action == "refused"
    assert not parser.is_control_utterance(phrase, parse_context())


@pytest.mark.parametrize("phrase", [
    "filtra por Jesús y envía un correo",
    "genera 2026 y cocina un bistec",
    "diciembre y dime un chiste",
])
def test_mixed_allowed_and_forbidden_requests_are_refused_atomically(phrase: str):
    parsed = parser.parse(phrase, parse_context())
    assert parsed is not None and parsed.action == "refused"
    assert not parser.is_control_utterance(phrase, parse_context())


def test_arbitrary_speech_has_no_control_anchor():
    for phrase in ["hola", "gracias", "una receta de pasta", "cuál es la capital de Francia"]:
        assert not parser.is_control_utterance(phrase, parse_context())


@pytest.mark.parametrize("phrase", [
    "dame las ventas totales del año",
    "give me total sales for the year",
    "¿Quién es el mejor vendedor?",
    "who is the best seller?",
    "¿qué vendedor vendió más?",
    "what seller sold the most?",
    "dame el promedio de ventas",
    "give me the average sales",
    "muéstrame el ranking de vendedores",
    "dame la tendencia del trimestre",
    "dame el pronóstico de ventas",
    "give me a summary of the period",
    "dame una recomendación",
    "dime la causa de la caída",
])
def test_analytics_questions_are_refused_without_a_model_anchor(phrase: str):
    parsed = parser.parse(phrase, parse_context())
    assert parsed is not None and parsed.action == "refused", phrase
    assert not parser.is_control_utterance(phrase, parse_context()), phrase


def test_soft_filters_naming_a_dimension_survive_the_analytics_guard():
    for phrase, expected in [
        ("dame el vendedor Jesús Castellano",
         [{"dimension": "vendedor", "values": ["jesus castellano"]}]),
        ("pon marca Reveex", [{"dimension": "marca", "values": ["reveex"]}]),
        ("muestra únicamente el cliente Biológicos Forte",
         [{"dimension": "cliente", "values": ["biologicos forte"]}]),
        ("filtra por vendedor Juan", [{"dimension": "vendedor", "values": ["juan"]}]),
        ("dame el cliente Total", [{"dimension": "cliente", "values": ["total"]}]),
    ]:
        parsed = parser.parse(phrase, parse_context())
        assert parsed is not None and parsed.action == "filter", phrase
        assert parsed.filters == expected, phrase


def test_an_explicit_filter_keeps_a_value_named_like_an_analytics_term():
    parsed = parser.parse("filtra por producto Total", parse_context())
    assert parsed is not None and parsed.action == "filter"
    assert parsed.filters == [{"dimension": "producto", "values": ["total"]}]


def test_dashboard_open_survives_the_analytics_guard():
    parsed = parser.parse("muéstrame ventas por marca", parse_context(report_id="margen"))
    assert parsed is not None
    assert parsed.to_document() == {"action": "open", "dashboard": "ventas-marca"}

    same = parser.parse("muéstrame ventas por marca", parse_context(report_id="ventas-marca"))
    assert same is not None and same.action == "refused" and same.reason == "already_open"


def test_component_titles_with_analytics_words_keep_component_actions():
    ctx = replace(parse_context(), components=(
        parser.ComponentName("c3", "Totales por región", "Totals by region"),
        parser.ComponentName("c4", "Ranking de vendedores", "Seller ranking"),
    ))
    assert _doc("muéstrame la tabla de totales por región", ctx) == {
        "action": "table", "component": "c3"}
    assert _doc("amplía ranking de vendedores", ctx) == {
        "action": "maximize", "component": "c4"}
    assert _doc("cierra totales por región", ctx) == {"action": "close"}


def test_dashboard_title_with_analytics_words_still_opens():
    ctx = replace(parse_context(), dashboards=(
        parser.DashboardName("totales", "Totales por región", "totales"),))
    assert _doc("abre totales por región", ctx) == {
        "action": "open", "dashboard": "totales"}


def test_a_mixed_filter_and_analytics_request_is_refused_atomically():
    phrase = "filtra por vendedor Juan y dame el total de ventas"
    parsed = parser.parse(phrase, parse_context())
    assert parsed is not None and parsed.action == "refused"
    assert not parser.is_control_utterance(phrase, parse_context())


def test_a_valid_dimension_or_period_is_an_anchor():
    assert parser.is_control_utterance("diciembre", parse_context())
    assert parser.is_control_utterance("filtra por biológicos forte", parse_context())
    assert parser.is_control_utterance("vendedor", parse_context())


def test_default_today_is_the_parser_context():
    assert parse_context().today == date(2026, 12, 3)
