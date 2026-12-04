"""Broad natural-language voice commands and the hard safety boundary (feature 069)."""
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


def test_a_valid_dimension_or_period_is_an_anchor():
    assert parser.is_control_utterance("diciembre", parse_context())
    assert parser.is_control_utterance("filtra por biológicos forte", parse_context())
    assert parser.is_control_utterance("vendedor", parse_context())


def test_default_today_is_the_parser_context():
    assert parse_context().today == date(2026, 12, 3)
