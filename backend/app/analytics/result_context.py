"""Feature 077: build the bounded, privacy-safe context an AI may read, and validate its answer.

The context is composed by product code from (a) the report definition — labels, formats, units,
currency — and (b) the already-fetched dashboard result payload the reader is looking at. It never
contains credentials, hidden rows, non-visible views, internal identifiers or anything outside the
active result scope. The AI is asked only to interpret; every number stays a server-composed value.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

from app.analytics.schema import (
    ResultAnalysis,
    parse_analysis,
)

_POLICY_FILE = Path(__file__).parent / "prompts" / "result_analysis.md"
POLICY = _POLICY_FILE.read_text(encoding="utf-8")

_FENCE = re.compile(r"^```(?:json)?\s*|\s*```$", re.IGNORECASE)

# Bounds: a prompt must stay far below provider context windows and the installation's own
# analytics limit (`app.analytics.limits.MAX_BYTES`). Views are prioritised, then capped.
MAX_CONTEXT_BYTES = 24_000
MAX_VIEWS = 8
MAX_KPI_ITEMS = 12
MAX_RANKING_ITEMS = 10
MAX_TABLE_ROWS = 10
MAX_TABLE_COLUMNS = 12
MAX_TREND_POINTS = 12

_VIEW_PRIORITY = {"kpis": 0, "ranking": 1, "trend": 2, "table": 3}

_PERIOD_LABELS = {
    "es": {"today": "hoy", "yesterday": "ayer", "last_7_days": "los últimos 7 días",
           "mtd": "este mes", "last_month": "el mes pasado", "qtd": "este trimestre",
           "ytd": "este año", "last_12_months": "los últimos 12 meses"},
    "en": {"today": "today", "yesterday": "yesterday", "last_7_days": "the last 7 days",
           "mtd": "this month", "last_month": "last month", "qtd": "this quarter",
           "ytd": "this year", "last_12_months": "the last 12 months"},
}


def _label(spec: dict, locale: str) -> str:
    spec = spec or {}
    if locale == "en":
        return spec.get("label_en") or spec.get("label") or ""
    return spec.get("label") or ""


def _fmt(value, fmt: str, currency: str, locale: str) -> str:
    """A human-readable value for evidence citations; mirrors answer._fmt.

    A report metric may declare `format: text`, and its value is then a string: it is returned
    as-is instead of reaching the numeric formatting (which would raise on `abs(str)`).
    """
    if value is None:
        return "—"
    if fmt == "text" or isinstance(value, bool) or not isinstance(value, (int, float)):
        return str(value)
    if fmt == "percent":
        text = f"{value:.1f}".rstrip("0").rstrip(".")
        return f"{text} %"
    if fmt == "integer":
        text = f"{round(value):,}"
        if locale == "es":
            text = text.replace(",", ".")
        return text
    if abs(value) >= 1_000_000:
        text = f"{value / 1_000_000:.1f}".rstrip("0").rstrip(".")
        if locale == "es":
            text = text.replace(".", ",")
            return f"{text} {currency}" if fmt == "currency" else text
        return f"{text} M {currency}" if fmt == "currency" else f"{text} M"
    text = f"{value:,.2f}".rstrip("0").rstrip(".")
    if locale == "es":
        text = text.replace(",", "_").replace(".", ",").replace("_", ".")
    return f"{text} {currency}" if fmt == "currency" else text


def _period_label(selection: dict, locale: str) -> str:
    preset = selection.get("period")
    names = _PERIOD_LABELS.get(locale, _PERIOD_LABELS["es"])
    if preset in names:
        return names[preset]
    current = selection.get("current") or {}
    return f"{current.get('from', '')} - {current.get('to', '')}"


def _visible_view_ids(ctx) -> set[str] | None:
    """The view ids a declared web layout actually shows, or `None` when every view is visible.

    A report with a `layout.web` renders only its bound components; a report without one renders
    every declared view as a default card. This keeps hidden (unbound) views out of the AI context.
    """
    layout = ctx.definition.get("layout") if isinstance(ctx.definition, dict) else None
    web = layout.get("web") if isinstance(layout, dict) else None
    components = web.get("components") if isinstance(web, dict) else None
    if not components:
        return None
    ids = {component.get("view") for component in components
           if isinstance(component, dict) and isinstance(component.get("view"), str)}
    return ids or None


def _selection_doc(sel, locale: str) -> dict:
    selected = sel.to_json()
    selected["period_label"] = _period_label(selected, locale)
    return selected


def scope_document(ctx, sel, filters: dict, locale: str) -> dict:
    """The reader-visible scope: report, selection and filters (no values travel on from here)."""
    definition = ctx.definition
    title = (definition.get("title_en") or definition.get("title")) if locale == "en" \
        else definition.get("title")
    return {
        "report": {"id": definition.get("id"), "title": title,
                   "currency": definition.get("currency") or "USD"},
        "selection": _selection_doc(sel, locale),
        "filters": [{"dimension": dim,
                     "label": _label((definition.get("dimensions") or {}).get(dim) or {}, locale)
                     or dim,
                     "values": values}
                    for dim, values in sorted(filters.items())],
    }


def _kpi_view(view: dict, currency: str, locale: str) -> dict:
    items = []
    for item in (view.get("items") or [])[:MAX_KPI_ITEMS]:
        entry = {"metric": item.get("metric"), "label": _label(item, locale) or item.get("metric"),
                 "format": item.get("format") or "number",
                 "better": item.get("better") or "higher", "value": item.get("value"),
                 "value_text": _fmt(item.get("value"), item.get("format") or "number",
                                    currency, locale),
                 "previous": item.get("previous")}
        change = item.get("change")
        if isinstance(change, dict) and change.get("pct") is not None:
            entry["change_pct"] = change.get("pct")
        elif item.get("change_pct") is not None:
            entry["change_pct"] = item.get("change_pct")
        if item.get("error"):
            entry["error"] = (item["error"].get("message")
                              if isinstance(item["error"], dict) else None)
        items.append(entry)
    return {"type": "kpis", "label": _label(view, locale), "items": items}


def _trend_view(view: dict, currency: str, locale: str) -> dict:
    points = [p for p in (view.get("points") or [])]
    sampled = _sample(points, MAX_TREND_POINTS)
    return {"type": "trend", "metric": view.get("metric"), "label": _label(view, locale),
            "format": view.get("format") or "number", "grain": view.get("grain"),
            "points": [{"bucket": p.get("bucket"), "value": p.get("value"),
                        "value_text": _fmt(p.get("value"), view.get("format") or "number",
                                           currency, locale)}
                       for p in sampled]}


def _ranking_view(view: dict, currency: str, locale: str) -> dict:
    items = []
    for item in (view.get("items") or [])[:MAX_RANKING_ITEMS]:
        entry = {"key": item.get("key"), "value": item.get("value"),
                 "value_text": _fmt(item.get("value"), view.get("format") or "number",
                                    currency, locale)}
        if item.get("share") is not None:
            entry["share"] = item.get("share")
        change = item.get("change")
        if isinstance(change, dict) and change.get("pct") is not None:
            entry["change_pct"] = change.get("pct")
        items.append(entry)
    doc = {"type": "ranking", "metric": view.get("metric"), "label": _label(view, locale),
           "dimension": view.get("dimension"),
           "dimension_label": _label({"label": view.get("dimension_label"),
                                      "label_en": view.get("dimension_label_en")}, locale),
           "format": view.get("format") or "number", "items": items}
    if view.get("truncated"):
        doc["truncated"] = True
    return doc


def _table_view(view: dict, currency: str, locale: str) -> dict:
    columns = []
    for col in (view.get("columns") or [])[:MAX_TABLE_COLUMNS]:
        columns.append({"id": col.get("id"), "label": _label(col, locale) or col.get("id"),
                        "kind": col.get("kind"), "format": col.get("format")})
    rows = []
    allowed = {column.get("id") for column in columns if column.get("id")}
    for row in (view.get("rows") or [])[:MAX_TABLE_ROWS]:
        if isinstance(row, dict):
            rows.append({key: value for key, value in row.items() if key in allowed})
    doc = {"type": "table", "title": _label(view, locale), "columns": columns, "rows": rows}
    if view.get("truncated"):
        doc["truncated"] = True
    return doc


def _sample(points: list, limit: int) -> list:
    if len(points) <= limit:
        return points
    if limit < 1:
        return []
    out = [points[0]]
    if limit > 1:
        step = (len(points) - 1) / (limit - 1)
        for i in range(1, limit - 1):
            out.append(points[round(i * step)])
        out.append(points[-1])
    return out


def _view_doc(vdef: dict, view: dict, currency: str, locale: str) -> dict | None:
    if not isinstance(view, dict):
        return None
    if view.get("error"):
        error = view.get("error")
        message = error.get("message") if isinstance(error, dict) else None
        return {"type": vdef.get("type") if isinstance(vdef, dict) else view.get("type"),
                "error": message}
    kind = view.get("type")
    if kind == "kpis":
        return _kpi_view(view, currency, locale)
    if kind == "trend":
        return _trend_view(view, currency, locale)
    if kind == "ranking":
        return _ranking_view(view, currency, locale)
    if kind == "table":
        return _table_view(view, currency, locale)
    return None


def _caveats_and_errors(ctx, views: list[tuple[dict, dict]], sel, locale: str) -> tuple[list, list]:
    caveats: list[str] = []
    errors: list[str] = []
    if sel.partial:
        caveats.append("partial_period")
    for _vdef, view in views:
        if not isinstance(view, dict):
            continue
        if view.get("error"):
            error = view.get("error")
            errors.append(error.get("message") if isinstance(error, dict) else str(error))
            continue
        if view.get("empty"):
            errors.append((view.get("empty") or {}).get("message")
                          if isinstance(view.get("empty"), dict) else str(view.get("empty")))
            continue
        if view.get("truncated"):
            caveats.append("truncated")
    return caveats, errors


def build_context(ctx, payload: dict | None, sel, filters: dict, result_version: str,
                  locale: str) -> dict:
    """The bounded, privacy-safe representation of one fetched result for the AI.

    Only the primary `views` array of the standard dashboard payload is read (never `source_views`,
    `ignore_views`, the table-dialog payload, `freshness` beyond the version, or error cards'
    internal references). Views are prioritised KPI → ranking → trend → table and capped.
    """
    definition = ctx.definition
    currency = definition.get("currency") or "USD"
    scope = scope_document(ctx, sel, filters, locale)
    visible = _visible_view_ids(ctx)
    vdefs = [v for v in (definition.get("views") or [])
             if isinstance(v, dict) and v.get("type") in _VIEW_PRIORITY]
    payload_views = (payload or {}).get("views") if isinstance(payload, dict) else None
    if not isinstance(payload_views, list):
        payload_views = []

    # Pair each declared view with the payload view of the same id when the payload carries one,
    # falling back to the declaration order only for views without an id. This keeps a reordered
    # or reshaped payload from borrowing another card's label.
    by_id = {view.get("id"): view for view in payload_views
             if isinstance(view, dict) and isinstance(view.get("id"), str)}
    paired: list[tuple[dict, dict]] = []
    for index, vdef in enumerate(vdefs):
        declared_id = vdef.get("id")
        view = by_id[declared_id] if declared_id in by_id else (
            payload_views[index] if index < len(payload_views) else {})
        if not isinstance(view, dict):
            view = {}
        view_id = declared_id or view.get("id")
        if visible is not None and view_id not in visible:
            continue
        paired.append((vdef, view))

    # Prioritise the views that carry the most interpretive value, then cap by count and bytes.
    paired.sort(key=lambda entry: _VIEW_PRIORITY.get(entry[0].get("type"), 9))

    caveats, errors = _caveats_and_errors(ctx, paired, sel, locale)
    context = {
        "report": scope["report"],
        "selection": scope["selection"],
        "filters": scope["filters"],
        "metrics": {mid: {"label": _label(spec, locale) or mid,
                          "format": (spec or {}).get("format") or "number",
                          "better": (spec or {}).get("better") or "higher"}
                    for mid, spec in (definition.get("metrics") or {}).items()},
        "dimensions": {did: {"label": _label(spec, locale) or did}
                       for did, spec in (definition.get("dimensions") or {}).items()},
        "views": [],
        "caveats": caveats,
        "errors": errors,
        "result_version": result_version,
    }

    size = len(json.dumps(context, ensure_ascii=False))
    for vdef, view in paired[:MAX_VIEWS]:
        doc = _view_doc(vdef, view, currency, locale)
        if doc is None:
            continue
        addition = len(json.dumps(doc, ensure_ascii=False)) + 1
        if size + addition > MAX_CONTEXT_BYTES:
            if "truncated" not in context["caveats"]:
                context["caveats"].append("truncated")
            break
        context["views"].append(doc)
        size += addition
    return context


def system_prompt() -> str:
    return POLICY


def user_prompt(context: dict, question: str | None, previous_analysis: dict | None,
                locale: str) -> str:
    document = {"context": context, "question": question or None,
                "previous_analysis": previous_analysis or None, "locale": locale}
    return json.dumps(document, ensure_ascii=False, sort_keys=True)


def parse_model_output(text: str, *, result_version: str) -> ResultAnalysis:
    """Strip fences and validate the provider's JSON against the closed schema."""
    cleaned = _FENCE.sub("", (text or "").strip()).strip()
    if not cleaned:
        raise ValueError("empty")
    try:
        data = json.loads(cleaned)
    except ValueError as exc:
        raise ValueError("not_json") from exc
    if not isinstance(data, dict):
        raise ValueError("not_an_object")
    # The result_version is server-controlled: whatever the provider echoed is replaced with the
    # version the request was bound to, so a stale answer can never be mislabelled.
    data["result_version"] = result_version
    return parse_analysis(data)


def empty_analysis(result_version: str, locale: str) -> ResultAnalysis:
    """A server-generated analysis when the fetched result has no visible data (no model call)."""
    if locale == "en":
        summary = "There is insufficient visible data in this dashboard result to analyze."
        limitations = ["The fetched result contains no visible values to interpret."]
    else:
        summary = ("La información visible de este resultado es insuficiente "
                   "para analizarla.")
        limitations = ["El resultado consultado no contiene valores visibles para interpretar."]
    return ResultAnalysis(summary=summary, limitations=limitations, result_version=result_version)


_CAVEAT_TEXTS = {
    "es": {
        "partial_period": "El período incluye el día de hoy y las cifras todavía pueden cambiar.",
        "truncated": ("El resultado se truncó para el análisis; "
                      "las cifras ausentes no se evaluaron."),
    },
    "en": {
        "partial_period": "The period includes today, so the figures may still change.",
        "truncated": "The result was truncated for analysis; absent figures were not evaluated.",
    },
}


def caveat_limitations(codes: list[str], locale: str) -> list[str]:
    """Server-owned disclosure of partial/truncated results (FR-014), independent of the model.

    The model is told about these caveats too, but the product guarantees the reader sees them even
    when a provider answer omits them.
    """
    texts = _CAVEAT_TEXTS.get(locale, _CAVEAT_TEXTS["es"])
    seen: set[str] = set()
    out: list[str] = []
    for code in codes:
        text = texts.get(code)
        if text and text not in seen:
            seen.add(text)
            out.append(text)
    return out
