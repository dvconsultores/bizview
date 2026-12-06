"""The model fallback of the deterministic parser (feature 069).

One chat completion, a strict JSON instruction and the names-only catalogue of `catalogue.py`.
The answer is only a *candidate*: `schema.parse_document` plus the service's re-validation decide
what happens, and an unknown field, action, dashboard, dimension or component is rejected exactly
as if the parser had produced it.
"""
from __future__ import annotations

import json
import re

from app.ai import AIError, get_provider
from app.config import Settings
from app.voice.provider import VoiceError

_FENCE = re.compile(r"^```(?:json)?\s*|\s*```$", re.IGNORECASE)

SYSTEM = """Eres el clasificador de comandos de voz de un panel de indicadores. Recibes una frase
transcrita y un catálogo de NOMBRES: tableros, períodos, comparaciones, dimensiones y componentes.
No recibes valores, cifras ni filas, y no debes inventarlos.

Primero clasifica la frase como exactamente una de estas dos clases:
- dashboard_command: pide abrir un tablero, cambiar período o comparación, filtrar por una
  dimensión, quitar o limpiar filtros, ampliar/cerrar una tarjeta, abrir/cerrar una tabla, o ir a la
  tarjeta siguiente/anterior.
- analytics_question: pide un dato visible en el tablero actual (total, ventas, promedio, ranking,
  tendencia o el valor de una persona/producto), incluso si incluye un mes o año concreto.
- unsupported: cualquier otra cosa, incluidas preguntas libres, cocina, recetas, chistes, clima,
  noticias, descargas, correos, enlaces, temas, tamaños, administración, usuarios, fuentes,
  proyectos, ajustes, creación de tableros, contraseñas o cualquier mezcla de una orden de dashboard
  con una petición prohibida.

Devuelve SOLO un objeto JSON, sin Markdown ni explicación:
{"classification": "dashboard_command", "intent": {
  "action": "open|set|filter|unfilter|clear|maximize|close|table|next|previous",
  "dashboard": "id del catálogo",
  "period": "today|yesterday|last_7_days|mtd|last_month|qtd|ytd|last_12_months|custom",
  "from": "YYYY-MM-DD", "to": "YYYY-MM-DD",
  "compare": "none|previous_period|previous_year|same_period_previous_year|custom",
  "compare_from": "YYYY-MM-DD", "compare_to": "YYYY-MM-DD",
  "filters": [{"dimension": "id del catálogo", "values": ["lo que dijo la persona"]}],
  "component": "id del catálogo"}}
o exactamente:
{"classification": "analytics_question"}
o exactamente:
{"classification": "unsupported"}

Reglas:
- Si la frase mezcla una orden de dashboard con cualquier petición no permitida, clasifícala como
  unsupported y no devuelvas intent.
- "filters" solo con action=filter; nunca inventes valores: copia lo dicho.
- No añadas explicación, comentarios ni bloques Markdown."""


def _prompt(transcript: str, catalogue: dict, locale: str) -> str:
    return json.dumps({"transcript": transcript, "catalogue": catalogue, "locale": locale},
                      ensure_ascii=False, sort_keys=True)


def fallback(transcript: str, catalogue: dict, *, locale: str,
             settings: Settings) -> dict | None:
    """Return the model's candidate document, `None` for `unsupported`, or raise VoiceError."""
    try:
        provider = get_provider(settings)
    except AIError as exc:
        raise VoiceError("model_unavailable", exc.code) from None
    try:
        reply = provider.complete(_prompt(transcript, catalogue, locale), system=SYSTEM,
                                  max_tokens=400, effort="low")
    except AIError as exc:
        raise VoiceError("model_unavailable", exc.code) from None
    text = _FENCE.sub("", (reply.text or "").strip()).strip()
    if not text or text.lower() in ("unsupported", "no", "n/a", "none"):
        return None
    try:
        data = json.loads(text)
    except ValueError:
        raise VoiceError("model_invalid", "not_json") from None
    if not isinstance(data, dict):
        raise VoiceError("model_invalid", "not_an_object")
    classification = data.get("classification")
    if classification == "unsupported":
        return None
    if classification == "analytics_question":
        # The service answers this with the report engine and the map sent in the prompt; it is
        # not a dashboard intent and never passes through the command schema.
        return {"__analytics__": True}
    if classification != "dashboard_command":
        raise VoiceError("model_invalid", "missing_classification")
    intent = data.get("intent")
    if not isinstance(intent, dict):
        raise VoiceError("model_invalid", "missing_intent")
    return intent
