"""Deterministic analytics-question parser (feature 076).

It is intentionally separate from the Feature 069 command parser: it returns an analytics query or
`None`, never a dashboard action. The report vocabulary is the only source of metric/dimension ids.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field

from app.analytics import catalogue
from app.analytics.schema import AnalyticsQuery
from app.voice import matcher

_KINDS = (
    ("recommendation", re.compile(r"\b(recomienda|recomiendame|recomiéndame|recomendacion|"
                                  r"recomendaciones|que deberia|what should|recommend)\b")),
    ("summary", re.compile(r"\b(resumen|resumir|summary|summarize)\b")),
    ("trend", re.compile(r"\b(tendencia|evolucion\w*|evolution|trend|over time)\b")),
    ("comparison", re.compile(r"\b(compar\w*|versus|vs|crecimiento|growth)\b")),
    ("ranking", re.compile(r"\b(ranking|top|bottom|mejores|mejor|peores|peor|best|worst|"
                           r"quien|who)\b")),
    ("average", re.compile(r"\b(promedio|media|average|mean)\b")),
    ("total", re.compile(r"\b(total|totales|cuanto|cuanta|how much|suma|sum)\b")),
)
_UNRELATED = re.compile(
    r"\b(descarga|download|correo|email|envia|send|autoriza|authorize|configura|settings|"
    r"crea|create|elimina|delete|exporta|export|abre|open|cierra|close|"
    r"maximiza|maximize)\b")
_FILTER_REQUEST = re.compile(
    r"\b(filtra|filtrar|filter|filtered|filtrado|muestra|mostrar|show|"
    r"solo|sólo|only|focus|enfoca|enfocado|dame|give|what|cuanto|cuánto)\b")
_REQUEST = re.compile(
    r"\b(dime|dame|cuanto|cuánto|how much|what|total|suma|sum|necesito|quiero|"
    r"ventas de|sales of|tell me|por|by)\b")

_DEFERRED = re.compile(
    r"\b(pronostico|pronóstico|forecast|predice|prediccion|predicción|futuro|future|"
    r"proximo mes|próximo mes|next month|por que|por qué|why|causa|cause|motivo|reason)\b")
_STOP = {"el", "la", "los", "las", "de", "del", "por", "en", "un", "una", "the", "of", "by",
         "for", "in", "a", "an", "me", "my", "que", "what", "was", "is", "were", "are"}


@dataclass
class ParseResult:
    query: AnalyticsQuery | None = None
    choices: list[dict] = field(default_factory=list)
    reason: str | None = None


def _tokens(text: str) -> list[str]:
    return [token for token in matcher.fold(text).split() if token]


def _norm(token: str) -> str:
    return token[:-1] if len(token) > 3 and token.endswith("s") else token


def _label_score(question: list[str], label: str) -> float:
    wanted = [_norm(token) for token in _tokens(label) if token not in _STOP]
    asked = {_norm(token) for token in question}
    if not wanted:
        return 0.0
    present = sum(1 for token in wanted if token in asked)
    if present == len(wanted):
        return 0.95
    if present and present / len(wanted) >= 0.5:
        return 0.8
    return present / len(wanted) * 0.6


def _best(question: list[str], items: list[tuple[str, tuple[str, ...]]],
          kind: str, base: dict | None = None) -> tuple[str | None, list[dict]]:
    scored = sorted(((max([_label_score(question, label) for label in labels]
                          + [_label_score(question, item_id)]), item_id, labels[0])
                     for item_id, labels in items), reverse=True)
    if not scored or scored[0][0] < 0.8:
        return None, []
    top_score = scored[0][0]
    ties = [item for item in scored if top_score - item[0] < 0.08][:3]
    if len(ties) > 1:
        return None, [{"id": f"{kind}:{item_id}", "kind": kind, "label": label,
                       "value": item_id,
                       "query": {**(base or {}), kind: item_id}}
                      for _, item_id, label in ties]
    return scored[0][1], []


def _dimension_choices(items: list[tuple[str, tuple[str, ...]]], metric: str) -> list[dict]:
    return [{"id": f"dimension:{item_id}", "kind": "dimension", "label": labels[0],
             "value": item_id, "query": {"kind": "ranking", "metric": metric,
                                          "dimension": item_id}}
            for item_id, labels in items[:3]]


def parse_question(text: str, definition: dict) -> ParseResult:
    folded = matcher.fold(text)
    tokens = _tokens(text)
    if not folded:
        return ParseResult(reason="empty")
    if _UNRELATED.search(folded):
        return ParseResult(reason="mixed_request")
    if _DEFERRED.search(folded):
        return ParseResult(reason="not_supported")
    kind = next((name for name, pattern in _KINDS if pattern.search(folded)), None)

    metrics = []
    for mid, spec in (definition.get("metrics") or {}).items():
        spec = spec or {}
        metrics.append((mid, (spec.get("label") or mid, spec.get("label_en") or mid,
                              *catalogue.metric_aliases(mid, spec))))
    dimensions = []
    for did, spec in (definition.get("dimensions") or {}).items():
        spec = spec or {}
        dimensions.append((did, (spec.get("label") or did, spec.get("label_en") or did,
                                 *catalogue.dimension_aliases(did, spec))))
    default_metric = next((mid for mid, spec in (definition.get("metrics") or {}).items()
                           if (spec or {}).get("format") == "currency"), None)
    if default_metric is None:
        default_metric = next(iter(definition.get("metrics") or {}), None)
    if kind is None:
        # A request that names a metric without a computation word ("dime las ventas de…") is a
        # total of that metric. The service still resolves the entity and the period. This check
        # comes before the filter-request branch on purpose: "dame las ventas" names a metric,
        # while "filtra por Jesús" names only a value.
        metric, metric_choices = _best(tokens, metrics, "metric", {"kind": "total"})
        if metric is not None and _REQUEST.search(folded):
            if metric_choices:
                return ParseResult(choices=metric_choices, reason="ambiguous_metric")
            kind = "total"
            dimension, _ = _best(tokens, dimensions, "dimension",
                                 {"kind": "ranking", "metric": metric})
            if dimension is not None and re.search(r"\b(por|by)\b", folded):
                kind = "ranking"
        elif _FILTER_REQUEST.search(folded):
            return ParseResult(reason="filter_request")
        else:
            return ParseResult(reason="unsupported")
    metric, metric_choices = _best(tokens, metrics, "metric", {"kind": kind})
    if metric_choices:
        return ParseResult(choices=metric_choices, reason="ambiguous_metric")
    if metric is None and default_metric is not None and kind != "summary":
        metric = default_metric
    if metric is None and kind != "summary":
        return ParseResult(reason="unknown_metric")

    dimension = None
    if kind == "ranking":
        dimension, dimension_choices = _best(
            tokens, dimensions, "dimension", {"kind": "ranking", "metric": metric})
        if dimension_choices:
            return ParseResult(choices=dimension_choices, reason="ambiguous_dimension")
        if dimension is None:
            return ParseResult(choices=_dimension_choices(dimensions, metric),
                               reason="missing_dimension")
    elif kind == "average":
        dimension, dimension_choices = _best(
            tokens, dimensions, "dimension", {"kind": "average", "metric": metric})
        if dimension_choices:
            return ParseResult(choices=dimension_choices, reason="ambiguous_dimension")

    direction = "bottom" if re.search(r"\b(peor|peores|bottom|worst|menor)\b", folded) else "top"
    limit = 5
    match = re.search(r"\b(?:top|bottom|los|las)?\s*(\d{1,2})\b", folded)
    if match:
        limit = max(1, min(10, int(match.group(1))))

    query = AnalyticsQuery(kind=kind, metric=metric, dimension=dimension,
                           direction=direction, limit=limit)
    return ParseResult(query=query)
