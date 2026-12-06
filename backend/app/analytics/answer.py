"""Server-generated analytics answer wording and scope (feature 076).

No model prose: every sentence here is built from validated facts and localized templates.
"""
from __future__ import annotations

from app.analytics.schema import AnalyticsQuery
from app.engine import periods


def _fmt(value, fmt: str, currency: str, locale: str) -> str:
    if value is None:
        return "—"
    if fmt == "percent":
        text = f"{value:.1f}".rstrip("0").rstrip(".")
        if locale == "es":
            text = text.replace(".", ",")
        return f"{text} %"
    if fmt == "integer":
        text = f"{round(value):,}"
    elif abs(value) >= 1_000_000:
        text = f"{value / 1_000_000:.1f}".rstrip("0").rstrip(".")
        text = text.replace(".", ",") if locale == "es" else f"{text} M"
        return text if fmt != "currency" else f"{text} {currency}"
    else:
        text = f"{value:,.2f}".rstrip("0").rstrip(".")
        if locale == "es":
            text = text.replace(",", "_").replace(".", ",").replace("_", ".")
    return f"{text} {currency}" if fmt == "currency" else text


def _period_label(selection: dict, locale: str) -> str:
    preset = selection.get("period")
    names = {
        "es": {"today": "hoy", "yesterday": "ayer", "last_7_days": "los últimos 7 días",
               "mtd": "este mes", "last_month": "el mes pasado", "qtd": "este trimestre",
               "ytd": "este año", "last_12_months": "los últimos 12 meses"},
        "en": {"today": "today", "yesterday": "yesterday", "last_7_days": "the last 7 days",
               "mtd": "this month", "last_month": "last month", "qtd": "this quarter",
               "ytd": "this year", "last_12_months": "the last 12 months"},
    }
    if preset in names[locale]:
        return names[locale][preset]
    current = selection.get("current") or {}
    return f"{current.get('from', '')} - {current.get('to', '')}"


def _label(spec: dict, locale: str) -> str:
    if locale == "en":
        return spec.get("label_en") or spec.get("label") or ""
    return spec.get("label") or ""


def _scope(ctx, sel: periods.Selection, filters: dict, query: AnalyticsQuery | None,
           locale: str) -> dict:
    definition = ctx.definition
    metric = None
    dimension = None
    if query and query.metric:
        spec = (definition.get("metrics") or {}).get(query.metric) or {}
        metric = {"id": query.metric, "label": _label(spec, locale) or query.metric,
                  "format": spec.get("format") or "number",
                  "better": spec.get("better") or "higher"}
    if query and query.dimension:
        spec = (definition.get("dimensions") or {}).get(query.dimension) or {}
        dimension = {"id": query.dimension, "label": _label(spec, locale) or query.dimension}
    selected = sel.to_json()
    selected["period_label"] = _period_label(selected, locale)
    return {
        "report": {"id": definition.get("id"),
                   "title": ((definition.get("title_en") or definition.get("title"))
                             if locale == "en" else definition.get("title")),
                   "currency": definition.get("currency") or "USD"},
        "selection": selected,
        "filters": [{"dimension": dim,
                     "label": _label((definition.get("dimensions") or {}).get(dim) or {}, locale)
                     or dim,
                     "values": values}
                    for dim, values in sorted(filters.items())],
        "metric": metric,
        "dimension": dimension,
        "data_version": str(getattr(ctx.version, "checksum", "") or
                            getattr(ctx.version, "id", "") or ""),
    }


def _headline(facts: list[dict], method: str, locale: str, currency: str,
              entity: str | None = None) -> str:
    if not facts:
        return ("No hay datos para esta selección." if locale == "es"
                else "No data for this selection.")
    first = facts[0]
    prefix = f"{entity} — " if entity else ""
    label = first["label"]
    value = _fmt(first.get("value"), first.get("format", "number"), currency, locale)
    if method == "mean_by_dimension":
        return (f"{prefix}Promedio de {label} por grupo: {value}." if locale == "es"
                else f"{prefix}Average {label} per group: {value}.")
    if method == "mean_by_bucket":
        return (f"{prefix}Promedio de {label} por período: {value}." if locale == "es"
                else f"{prefix}Average {label} per period: {value}.")
    if first.get("dimension") and first.get("key") is not None:
        return f"{prefix}{label}: {first['key']} — {value}."
    if first.get("share") is not None:
        share = _fmt(first["share"], "percent", currency, locale)
        return f"{prefix}{label}: {value} ({share})."
    return f"{prefix}{label}: {value}."


def answered(*, ctx, sel: periods.Selection, filters: dict, query: AnalyticsQuery, facts,
             method: str, caveats: list[str], series: list[dict], recommendation: dict | None,
             locale: str, duration_ms: int, remaining: dict, engine: str = "parser") -> dict:
    scope = _scope(ctx, sel, filters, query, locale)
    entity = None
    if len(filters) == 1:
        dimension, values = next(iter(filters.items()))
        if len(values) == 1:
            label = _label((ctx.definition.get("dimensions") or {}).get(dimension) or {}, locale)
            entity = f"{label or dimension}: {values[0]}"
    return {
        "status": "answered",
        "kind": query.kind,
        "engine": engine,
        "scope": scope,
        "headline": _headline(facts, method, locale,
                              ctx.definition.get("currency") or "USD", entity=entity),
        "facts": facts,
        "method": method,
        "series": series,
        "recommendation": recommendation,
        "caveats": caveats,
        "choices": [],
        "message": None,
        "data_version": scope["data_version"],
        "duration_ms": duration_ms,
        "remaining": remaining,
    }


def clarification(*, message: str, choices: list[dict], engine: str = "parser",
                  duration_ms: int = 0, remaining: dict | None = None) -> dict:
    return {"status": "clarification", "kind": None, "engine": engine, "scope": None,
            "headline": None, "facts": [], "method": None, "series": [], "recommendation": None,
            "caveats": [], "choices": choices[:3], "message": message, "data_version": None,
            "duration_ms": duration_ms, "remaining": remaining or {}}


def refused(*, reason: str, message: str, engine: str = "none", duration_ms: int = 0,
            remaining: dict | None = None) -> dict:
    return {"status": "refused", "kind": None, "engine": engine, "scope": None,
            "headline": None, "facts": [], "method": None, "series": [], "recommendation": None,
            "caveats": [], "choices": [], "message": message, "data_version": None,
            "duration_ms": duration_ms, "remaining": remaining or {}, "error": reason}


def error(*, code: str, message: str, duration_ms: int = 0,
          remaining: dict | None = None) -> dict:
    return {"status": "error", "kind": None, "engine": "none", "scope": None,
            "headline": None, "facts": [], "method": None, "series": [], "recommendation": None,
            "caveats": [], "choices": [], "message": message, "data_version": None,
            "duration_ms": duration_ms, "remaining": remaining or {}, "error": code}
