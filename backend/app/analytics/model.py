"""Structured analytics-query fallback (feature 076).

The model chooses among report names only; it never receives figures, rows or values and never
writes the answer. Its output is a candidate validated by the closed schema.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

from app.ai import AIError, get_provider
from app.ai import privacy as opp_privacy
from app.analytics.privacy import query_plan
from app.analytics.schema import AnalyticsError, AnalyticsQuery
from app.config import Settings

_FENCE = re.compile(r"^```(?:json)?\s*|\s*```$", re.IGNORECASE)
_POLICY_FILE = Path(__file__).parent / "prompts" / "agent.md"

POLICY = _POLICY_FILE.read_text(encoding="utf-8")

SYSTEM = POLICY + """

---

Eres el planificador de consultas de este producto. La política anterior describe el
comportamiento del agente; tú no ves cifras ni ejecutas herramientas. Tu única salida es el
objeto JSON que se describe a continuación.

Eres el intérprete de preguntas analíticas de un panel de indicadores. Recibes una
pregunta y un catálogo de NOMBRES: métricas, dimensiones, períodos y comparaciones del reporte
actual. No recibes cifras, filas, valores ni identidades, y no debes inventarlos.

Devuelve SOLO un objeto JSON, sin Markdown ni explicación:
{"classification":"analytics_question","query":{
  "kind":"total|average|ranking|comparison|trend|summary|recommendation",
  "metric":"id del catálogo o null",
  "dimension":"id del catálogo o null",
  "direction":"top|bottom",
  "limit":5,
  "period":null,
  "compare":null,
  "filters":[]}}
o exactamente:
{"classification":"unsupported"}

Reglas:
- Usa sólo ids del catálogo.
- No cambies el período, la comparación ni los filtros: la pregunta se responde con el estado
  actual del panel. Devuelve esos campos como null/[].
- Una pregunta de pronóstico, causa, recomendación libre, descarga, correo, ajustes o autoría no es
  una analytics_question: devuelve unsupported.
- No añadas campos, comentarios ni bloques Markdown."""


def _prompt(question: str, catalogue: dict, locale: str) -> str:
    return json.dumps({"question": question, "catalogue": catalogue, "locale": locale},
                      ensure_ascii=False, sort_keys=True)


def fallback(question: str, catalogue: dict, *, locale: str,
             settings: Settings) -> AnalyticsQuery | None:
    try:
        provider = get_provider(settings)
    except AIError as exc:
        raise AnalyticsError("model_unavailable", exc.code) from None
    try:
        with opp_privacy.scope(query_plan(catalogue)):
            reply = provider.complete(_prompt(question, catalogue, locale), system=SYSTEM,
                                      max_tokens=400, effort="low")
    except AIError as exc:
        raise AnalyticsError("model_unavailable", exc.code) from None
    text = _FENCE.sub("", (reply.text or "").strip()).strip()
    if not text:
        return None
    try:
        data = json.loads(text)
    except ValueError:
        raise AnalyticsError("model_invalid", "not_json") from None
    if not isinstance(data, dict):
        raise AnalyticsError("model_invalid", "not_an_object")
    classification = data.get("classification")
    if classification == "unsupported":
        return None
    if classification != "analytics_question":
        raise AnalyticsError("model_invalid", "missing_classification")
    query = data.get("query")
    if not isinstance(query, dict):
        raise AnalyticsError("model_invalid", "missing_query")
    try:
        return AnalyticsQuery.model_validate(query)
    except ValueError as exc:
        raise AnalyticsError("model_invalid", str(exc)) from None
