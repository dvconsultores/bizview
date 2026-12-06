"""Feature 076 benchmark: 60 Spanish + 40 English questions.

The table is deliberately explicit: it is the regression contract for the deterministic parser's
supported vocabulary. A phrase that stops being recognised fails here before it fails a reader.
"""
import pytest

from app.analytics import parser

DEFINITION = {
    "metrics": {
        "ventas": {"label": "Ventas netas", "label_en": "Net sales"},
        "pedidos": {"label": "Pedidos", "label_en": "Orders"},
    },
    "dimensions": {
        "producto": {"label": "Producto", "label_en": "Product"},
        "vendedor": {"label": "Vendedor", "label_en": "Seller"},
    },
}

ES = [
    ("total de ventas netas", "total", "ventas", None),
    ("cuánto es el total de ventas netas", "total", "ventas", None),
    ("suma de ventas netas", "total", "ventas", None),
    ("total de pedidos", "total", "pedidos", None),
    ("cuánto es el total de pedidos", "total", "pedidos", None),
    ("suma de pedidos", "total", "pedidos", None),
    ("promedio de ventas netas", "average", "ventas", None),
    ("media de ventas netas", "average", "ventas", None),
    ("promedio de pedidos", "average", "pedidos", None),
    ("media de pedidos", "average", "pedidos", None),
    ("promedio de ventas netas por producto", "average", "ventas", "producto"),
    ("media de pedidos por producto", "average", "pedidos", "producto"),
    ("top 5 productos por ventas netas", "ranking", "ventas", "producto"),
    ("mejores productos por ventas netas", "ranking", "ventas", "producto"),
    ("peores productos por ventas netas", "ranking", "ventas", "producto"),
    ("ranking de productos por pedidos", "ranking", "pedidos", "producto"),
    ("top 3 productos por pedidos", "ranking", "pedidos", "producto"),
    ("bottom 3 productos por pedidos", "ranking", "pedidos", "producto"),
    ("ventas netas comparadas con el mes pasado", "comparison", "ventas", None),
    ("pedidos versus el mes pasado", "comparison", "pedidos", None),
    ("ventas netas comparado con el mes pasado", "comparison", "ventas", None),
    ("pedidos comparados con el mes pasado", "comparison", "pedidos", None),
    ("tendencia de ventas netas", "trend", "ventas", None),
    ("evolución de pedidos", "trend", "pedidos", None),
    ("tendencia de pedidos", "trend", "pedidos", None),
    ("evolución de ventas netas", "trend", "ventas", None),
    ("resumen del mes", "summary", None, None),
    ("resumen de ventas netas", "summary", "ventas", None),
    ("resumen de pedidos", "summary", "pedidos", None),
    ("recomienda sobre ventas netas", "recommendation", "ventas", None),
    ("recomienda sobre pedidos", "recommendation", "pedidos", None),
    ("qué debería hacer con ventas netas", "recommendation", "ventas", None),
    ("qué debería hacer con pedidos", "recommendation", "pedidos", None),
    ("dame el total de ventas netas", "total", "ventas", None),
    ("dame el total de pedidos", "total", "pedidos", None),
    ("dame el promedio de ventas netas", "average", "ventas", None),
    ("dame el promedio de pedidos", "average", "pedidos", None),
    ("dame el top 5 de productos por ventas netas", "ranking", "ventas", "producto"),
    ("dame el top 5 de productos por pedidos", "ranking", "pedidos", "producto"),
    ("compara ventas netas con el mes pasado", "comparison", "ventas", None),
    ("compara pedidos con el mes pasado", "comparison", "pedidos", None),
    ("cómo evolucionaron las ventas netas", "trend", "ventas", None),
    ("cómo evolucionaron los pedidos", "trend", "pedidos", None),
    ("hazme un resumen de ventas netas", "summary", "ventas", None),
    ("hazme un resumen de pedidos", "summary", "pedidos", None),
    ("recomiéndame sobre ventas netas", "recommendation", "ventas", None),
    ("recomiéndame sobre pedidos", "recommendation", "pedidos", None),
    ("cuál es el total de ventas netas", "total", "ventas", None),
    ("cuál es el total de pedidos", "total", "pedidos", None),
    ("cuál es el promedio de ventas netas", "average", "ventas", None),
    ("cuál es el promedio de pedidos", "average", "pedidos", None),
    ("cuáles son los mejores productos por ventas netas", "ranking", "ventas", "producto"),
    ("cuáles son los peores productos por pedidos", "ranking", "pedidos", "producto"),
    ("muéstrame la tendencia de ventas netas", "trend", "ventas", None),
    ("muéstrame la evolución de pedidos", "trend", "pedidos", None),
    ("dame un resumen del mes", "summary", None, None),
    ("recomienda algo sobre ventas netas", "recommendation", "ventas", None),
    ("dime el total de ventas netas", "total", "ventas", None),
    ("dime el promedio de pedidos", "average", "pedidos", None),
    ("dime el top 5 de productos por pedidos", "ranking", "pedidos", "producto"),
]

EN = [
    ("total net sales", "total", "ventas", None),
    ("what is the total net sales", "total", "ventas", None),
    ("total orders", "total", "pedidos", None),
    ("what is the total orders", "total", "pedidos", None),
    ("average net sales", "average", "ventas", None),
    ("average orders", "average", "pedidos", None),
    ("average net sales by product", "average", "ventas", "producto"),
    ("mean orders by product", "average", "pedidos", "producto"),
    ("top 5 products by net sales", "ranking", "ventas", "producto"),
    ("best products by orders", "ranking", "pedidos", "producto"),
    ("worst 3 products by orders", "ranking", "pedidos", "producto"),
    ("bottom 3 products by orders", "ranking", "pedidos", "producto"),
    ("ranking products by net sales", "ranking", "ventas", "producto"),
    ("net sales compared with last month", "comparison", "ventas", None),
    ("orders vs last month", "comparison", "pedidos", None),
    ("net sales versus last month", "comparison", "ventas", None),
    ("orders compared with last month", "comparison", "pedidos", None),
    ("trend of net sales", "trend", "ventas", None),
    ("trend of orders", "trend", "pedidos", None),
    ("net sales over time", "trend", "ventas", None),
    ("orders over time", "trend", "pedidos", None),
    ("summary of the month", "summary", None, None),
    ("summary of net sales", "summary", "ventas", None),
    ("summary of orders", "summary", "pedidos", None),
    ("recommend about net sales", "recommendation", "ventas", None),
    ("recommend about orders", "recommendation", "pedidos", None),
    ("what should I do about net sales", "recommendation", "ventas", None),
    ("what should I do about orders", "recommendation", "pedidos", None),
    ("show total net sales", "total", "ventas", None),
    ("show total orders", "total", "pedidos", None),
    ("show average net sales", "average", "ventas", None),
    ("show average orders", "average", "pedidos", None),
    ("show top 5 products by net sales", "ranking", "ventas", "producto"),
    ("show bottom 3 products by orders", "ranking", "pedidos", "producto"),
    ("compare net sales with last month", "comparison", "ventas", None),
    ("compare orders with last month", "comparison", "pedidos", None),
    ("show trend of net sales", "trend", "ventas", None),
    ("show summary of orders", "summary", "pedidos", None),
    ("recommend something about net sales", "recommendation", "ventas", None),
    ("give me the total net sales", "total", "ventas", None),
]


@pytest.mark.parametrize("text,kind,metric,dimension", ES + EN)
def test_benchmark_questions(text, kind, metric, dimension):
    result = parser.parse_question(text, DEFINITION)
    assert result.query is not None, f"{text}: {result.reason}"
    assert result.query.kind == kind
    assert result.query.metric == metric
    assert result.query.dimension == dimension


def test_benchmark_has_sixty_spanish_and_forty_english_questions():
    assert len(ES) == 60
    assert len(EN) == 40
