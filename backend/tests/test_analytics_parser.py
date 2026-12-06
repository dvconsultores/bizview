from datetime import date

import pytest

from app.analytics import parser

DEFINITION = {
    "metrics": {
        "ventas": {"label": "Ventas netas", "label_en": "Net sales"},
        "margen": {"label": "Margen", "label_en": "Margin"},
    },
    "dimensions": {
        "vendedor": {"label": "Vendedor", "label_en": "Seller"},
        "marca": {"label": "Marca", "label_en": "Brand"},
    },
}


@pytest.mark.parametrize("text,kind,metric,dimension", [
    ("¿Cuál fue el total de ventas este mes?", "total", "ventas", None),
    ("What was the average sales by brand?", "average", "ventas", "marca"),
    ("top 5 sellers by net sales", "ranking", "ventas", "vendedor"),
    ("¿cuál es la tendencia del margen?", "trend", "margen", None),
    ("resumen del mes", "summary", None, None),
    ("recomienda sobre ventas", "recommendation", "ventas", None),
])
def test_supported_questions(text, kind, metric, dimension):
    result = parser.parse_question(text, DEFINITION)
    assert result.query is not None, result.reason
    assert result.query.kind == kind
    assert result.query.metric == metric
    assert result.query.dimension == dimension


def test_unsupported_or_free_text_is_not_an_analytics_query():
    assert parser.parse_question("descarga el pdf", DEFINITION).query is None
    assert parser.parse_question("mándame un correo", DEFINITION).query is None


def test_mixed_actions_and_deferred_questions_have_stable_reasons():
    mixed = parser.parse_question("total de ventas y descarga el pdf", DEFINITION)
    assert mixed.query is None and mixed.reason == "mixed_request"
    forecast = parser.parse_question("pronóstico de ventas del próximo mes", DEFINITION)
    assert forecast.query is None and forecast.reason == "not_supported"
    cause = parser.parse_question("¿por qué bajaron las ventas?", DEFINITION)
    assert cause.query is None and cause.reason == "not_supported"


def test_entity_total_is_not_refused_by_voice_parser():
    from app.voice import parser as voice_parser

    ctx = voice_parser.ParseContext(
        today=date(2026, 12, 6), timezone="America/Bogota", locale="es",
        report_id="ventas",
        metrics=(voice_parser.DimensionName(id="ventas", label="Ventas netas"),))
    parsed = voice_parser.parse("dime las ventas de Jesús Castellano de febrero 2026", ctx)
    assert parsed is not None and parsed.reason == "analytics_question"


def test_filter_request_is_recognized_without_refusal():
    result = parser.parse_question("filtra por Jesús Castellano", DEFINITION)
    assert result.query is None and result.reason == "filter_request"


def test_ranking_without_a_dimension_offers_choices():
    result = parser.parse_question("top de ventas", DEFINITION)
    assert result.query is None
    assert result.reason == "missing_dimension"
    assert {choice["value"] for choice in result.choices} == {"vendedor", "marca"}
