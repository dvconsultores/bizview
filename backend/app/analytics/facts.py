"""Deterministic facts for analytics questions (feature 076).

Every number comes from the existing report engine. The caller passes an access-checked
`engine.Context`, a validated `AnalyticsQuery` and the selection the browser is showing.
"""
from __future__ import annotations

from dataclasses import dataclass, field

from app.analytics.schema import AnalyticsQuery
from app.engine import periods
from app.engine import report as engine


class FactsError(ValueError):
    def __init__(self, reason: str, detail: str | None = None) -> None:
        self.reason = reason
        self.detail = detail
        super().__init__(reason)


@dataclass
class Facts:
    facts: list[dict] = field(default_factory=list)
    method: str = "aggregate"
    caveats: list[str] = field(default_factory=list)
    series: list[dict] = field(default_factory=list)
    recommendation: dict | None = None


def _metric(ctx, mid: str) -> dict:
    spec = (ctx.definition.get("metrics") or {}).get(mid)
    if not isinstance(spec, dict):
        raise FactsError("unknown_metric", mid)
    return spec


def _label(spec: dict, locale: str) -> str:
    if locale == "en":
        return spec.get("label_en") or spec.get("label") or ""
    return spec.get("label") or ""


def _fact(mid: str, spec: dict, value, *, previous=None, change_pct=None,
          change_new=False, dimension=None, key=None, share=None, locale="es") -> dict:
    return {"metric": mid, "label": _label(spec, locale) or mid,
            "format": spec.get("format") or "number", "better": spec.get("better") or "higher",
            "value": value, "previous": previous, "change_pct": change_pct,
            "change_new": change_new, "dimension": dimension, "key": key, "share": share}


def _aggregate(ctx, mid: str, rng, filters: dict, tz: str) -> float | None:
    return engine.aggregate(ctx, [mid], rng, filters, tz)[0].get(mid)


def _change(current, previous) -> tuple[float | None, bool]:
    if previous is None:
        return None, False
    result = periods.change(current, previous)
    return result.get("pct"), bool(result.get("new"))


def build_facts(ctx, query: AnalyticsQuery, sel: periods.Selection, filters: dict,
                tz: str, locale: str = "es") -> Facts:
    mid = query.metric
    if query.kind != "summary" and not mid:
        raise FactsError("unknown_metric", "missing metric")
    if mid is not None:
        spec = _metric(ctx, mid)
    else:
        spec = {}
    dimensions = ctx.definition.get("dimensions") or {}
    if query.dimension is not None and query.dimension not in dimensions:
        raise FactsError("unknown_dimension", query.dimension)

    if query.kind == "total":
        value = _aggregate(ctx, mid, sel.current, filters, tz)
        previous = _aggregate(ctx, mid, sel.previous, filters, tz) if sel.previous else None
        pct, new = _change(value, previous)
        share = None
        # One named entity: its weight over the unfiltered dashboard is the percentage the
        # ranking shows, and it is what the answer can state for a plain total question.
        if len(filters) == 1 and sum(len(values) for values in filters.values()) == 1:
            whole = _aggregate(ctx, mid, sel.current, {}, tz)
            if whole and value is not None:
                share = round(value / whole * 100, 1)
        return Facts([_fact(mid, spec, value, previous=previous, change_pct=pct,
                            change_new=new, share=share, locale=locale)],
                     caveats=["partial_period"] if sel.partial else [])

    if query.kind == "comparison":
        if sel.previous is None:
            raise FactsError("no_comparison")
        value = _aggregate(ctx, mid, sel.current, filters, tz)
        previous = _aggregate(ctx, mid, sel.previous, filters, tz)
        pct, new = _change(value, previous)
        return Facts([_fact(mid, spec, value, previous=previous, change_pct=pct,
                            change_new=new, locale=locale)],
                     caveats=["partial_period"] if sel.partial else [])

    if query.kind == "ranking":
        if query.dimension is None:
            raise FactsError("missing_dimension")
        view = {"id": "analytics", "type": "ranking", "metric": mid,
                "dimension": query.dimension, "limit": query.limit}
        data = engine.view_ranking(ctx, view, sel, filters, tz)
        facts = []
        for item in data.get("items") or []:
            change = item.get("change") or {}
            facts.append(_fact(mid, spec, item.get("value"), previous=item.get("previous"),
                               change_pct=change.get("pct"), change_new=bool(change.get("new")),
                               dimension=query.dimension, key=item.get("key"),
                               share=item.get("share"), locale=locale))
        caveats = ["partial_period"] if sel.partial else []
        if data.get("truncated"):
            caveats.append("truncated")
        if not facts:
            caveats.append("no_data")
        return Facts(facts, caveats=caveats)

    if query.kind == "average":
        if query.dimension:
            view = {"id": "analytics", "type": "ranking", "metric": mid,
                    "dimension": query.dimension, "limit": 5000}
            data = engine.view_ranking(ctx, view, sel, filters, tz)
            values = [item.get("value") for item in data.get("items") or []
                      if item.get("value") is not None]
            method = "mean_by_dimension"
            caveats = ["partial_period"] if sel.partial else []
            if data.get("truncated"):
                caveats.append("truncated")
        else:
            view = {"id": "analytics", "type": "trend", "metric": mid, "grain": sel.grain}
            data = engine.view_trend(ctx, view, sel, filters, tz)
            values = [point.get("value") for point in data.get("points") or []
                      if point.get("value") is not None]
            method = "mean_by_bucket"
            caveats = ["partial_period"] if sel.partial else []
        if not values:
            caveats.append("no_data")
            return Facts([], method=method, caveats=caveats)
        value = sum(values) / len(values)
        return Facts([_fact(mid, spec, value, locale=locale)], method=method, caveats=caveats)

    if query.kind == "trend":
        view = {"id": "analytics", "type": "trend", "metric": mid, "grain": sel.grain}
        data = engine.view_trend(ctx, view, sel, filters, tz)
        points = data.get("points") or []
        values = [p.get("value") for p in points if p.get("value") is not None]
        caveats = ["partial_period"] if sel.partial else []
        if len(values) < 2:
            caveats.append("insufficient_history")
        value = values[-1] if values else None
        first = values[0] if values else None
        pct, new = _change(value, first)
        return Facts([_fact(mid, spec, value, previous=first, change_pct=pct,
                            change_new=new, locale=locale)],
                     method="aggregate", caveats=caveats, series=points)

    if query.kind == "summary":
        mids = [query.metric] if query.metric else list(ctx.definition.get("metrics") or {})[:3]
        facts = []
        for metric_id in mids[:3]:
            metric_spec = _metric(ctx, metric_id)
            value = _aggregate(ctx, metric_id, sel.current, filters, tz)
            previous = (_aggregate(ctx, metric_id, sel.previous, filters, tz)
                        if sel.previous else None)
            pct, new = _change(value, previous)
            facts.append(_fact(metric_id, metric_spec, value, previous=previous,
                               change_pct=pct, change_new=new, locale=locale))
        return Facts(facts, caveats=["partial_period"] if sel.partial else [])

    if query.kind == "recommendation":
        value = _aggregate(ctx, mid, sel.current, filters, tz)
        previous = _aggregate(ctx, mid, sel.previous, filters, tz) if sel.previous else None
        pct, new = _change(value, previous)
        direction = (spec.get("better") or "higher")
        top_key = top_share = None
        if query.dimension:
            view = {"id": "analytics", "type": "ranking", "metric": mid,
                    "dimension": query.dimension, "limit": 10}
            data = engine.view_ranking(ctx, view, sel, filters, tz)
            items = data.get("items") or []
            if items:
                top_key, top_share = items[0].get("key"), items[0].get("share")
        recommendation = _recommendation(mid, pct, direction, locale,
                                         top_key=top_key, top_share=top_share)
        return Facts([_fact(mid, spec, value, previous=previous, change_pct=pct,
                            change_new=new, locale=locale)],
                     caveats=["partial_period"] if sel.partial else [],
                     recommendation=recommendation)

    raise FactsError("unsupported", query.kind)


def _recommendation(mid: str, pct: float | None, better: str, locale: str, *,
                    top_key=None, top_share=None) -> dict:
    """Deterministic MVP rule: 5% adverse change, then a 50% concentration check."""
    if pct is None:
        return {"code": "no_action",
                "label": ("No hay una variación suficiente para recomendar." if locale == "es"
                          else "There is not enough change to recommend anything."),
                "evidence": {"metric": mid}}
    bad = (better == "higher" and pct <= -5) or (better == "lower" and pct >= 5)
    if bad:
        return {"code": "review_decline",
                "label": ("Revisa la evolución de esta métrica." if locale == "es"
                          else "Review this metric's movement."),
                "evidence": {"metric": mid, "change_pct": pct}}
    if top_share is not None and top_share >= 50:
        return {"code": "review_concentration",
                "label": ("Revisa la concentración en el primer grupo." if locale == "es"
                          else "Review the concentration in the top group."),
                "evidence": {"metric": mid, "change_pct": pct, "top_key": top_key,
                             "top_share": top_share}}
    return {"code": "no_action",
            "label": ("No se observa una desviación relevante." if locale == "es"
                      else "No relevant deviation is observed."),
            "evidence": {"metric": mid, "change_pct": pct}}
