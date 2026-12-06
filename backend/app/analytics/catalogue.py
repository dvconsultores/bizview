"""The names-only catalogue sent to the analytics model (feature 076).

No figures, rows, dimension values, users or credentials: the model only chooses among the names
the report already offers.
"""
from __future__ import annotations

from app.engine import periods as engine_periods


def build(definition: dict, *, locale: str, today: str, timezone: str,
          selection: dict | None = None) -> dict:
    metrics = []
    for metric_id, spec in (definition.get("metrics") or {}).items():
        spec = spec or {}
        metrics.append({"id": metric_id, "label": spec.get("label") or metric_id,
                        "label_en": spec.get("label_en") or "",
                        "format": spec.get("format") or "number",
                        "better": spec.get("better") or "higher"})
    dimensions = []
    for dimension_id, spec in (definition.get("dimensions") or {}).items():
        spec = spec or {}
        dimensions.append({"id": dimension_id, "label": spec.get("label") or dimension_id,
                           "label_en": spec.get("label_en") or ""})
    return {
        "report": {"id": definition.get("id"), "title": definition.get("title"),
                   "title_en": definition.get("title_en") or ""},
        "metrics": metrics,
        "dimensions": dimensions,
        "periods": (definition.get("periods") or {}).get("allowed") or list(engine_periods.PRESETS),
        "comparisons": ((definition.get("compare") or {}).get("allowed")
                        or list(engine_periods.COMPARISONS)),
        "selection": selection or {},
        "today": today,
        "timezone": timezone,
        "locale": locale,
    }
