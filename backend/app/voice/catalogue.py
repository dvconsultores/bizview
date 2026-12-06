"""The names-only catalogue sent to the model fallback (feature 069).

Constitution VIII and the brief: the model sees what the dashboard *offers*, never what it
contains. No dimension values, no figures, no rows, no identities — the catalogue is built from
the dashboard catalogue and the report definition, and a test captures the request to prove it.
"""
from __future__ import annotations

from app.analytics import catalogue as analytics_catalogue
from app.voice.parser import ComponentName, DashboardName, DimensionName

MAX_COMPONENTS = 60


def components_of(definition: dict) -> list[ComponentName]:
    """The layout's components (id + title), in layout order; views-only reports fall back."""
    out: list[ComponentName] = []
    layout = definition.get("layout")
    web = layout.get("web") if isinstance(layout, dict) else None
    raw = web.get("components") if isinstance(web, dict) else None
    if isinstance(raw, list):
        for item in raw:
            if not isinstance(item, dict):
                continue
            component_id = item.get("id")
            if not isinstance(component_id, str):
                continue
            title = item.get("title") or item.get("title_en") or component_id
            out.append(ComponentName(id=component_id, title=str(title),
                                     title_en=item.get("title_en")))
    if not out:
        for view in definition.get("views") or []:
            if isinstance(view, dict) and isinstance(view.get("id"), str):
                title = view.get("title") or view.get("id")
                out.append(ComponentName(id=view["id"], title=str(title)))
    return out[:MAX_COMPONENTS]


def metrics_of(definition: dict) -> list[DimensionName]:
    return [DimensionName(id=metric_id, label=(spec or {}).get("label") or metric_id,
                          label_en=(spec or {}).get("label_en"))
            for metric_id, spec in (definition.get("metrics") or {}).items()]


def dimensions_of(definition: dict) -> list[DimensionName]:
    out: list[DimensionName] = []
    for dimension_id, spec in (definition.get("dimensions") or {}).items():
        spec = spec or {}
        label = spec.get("label") or dimension_id
        out.append(DimensionName(id=dimension_id, label=str(label),
                                 label_en=spec.get("label_en")))
    return out


def dashboards_of(items: list[dict]) -> list[DashboardName]:
    out: list[DashboardName] = []
    for item in items:
        code = item.get("code")
        if not isinstance(code, str):
            continue
        out.append(DashboardName(code=code, title=str(item.get("name") or code),
                                 report_id=_report_id(item.get("path")),
                                 title_en=item.get("name_en")))
    return out


def _report_id(path: object) -> str | None:
    if isinstance(path, str) and path.startswith("/r/"):
        return path[3:]
    return None


def report_names(definition: dict) -> dict:
    """The names of one report: what it offers, never what it contains."""
    return {
        "id": definition.get("id"),
        "title": definition.get("title"),
        "periods": (definition.get("periods") or {}).get("allowed") or [],
        "comparisons": (definition.get("compare") or {}).get("allowed") or [],
        "dimensions": [{"id": item.id, "label": item.label}
                       for item in dimensions_of(definition)],
        "components": [{"id": item.id, "title": item.title}
                       for item in components_of(definition)],
    }


def build(*, dashboards: list[DashboardName], definition: dict | None,
          definitions: dict[str, dict] | None = None, locale: str, today: str,
          timezone: str, version: str | None = None) -> dict:
    report = report_names(definition) if definition is not None else None
    by_report = definitions or {}
    reports = []
    seen = set()
    for dashboard in dashboards:
        if dashboard.report_id is None or dashboard.report_id in seen:
            continue
        target = by_report.get(dashboard.report_id)
        if target is None:
            continue
        seen.add(dashboard.report_id)
        name = report_names(target)
        name["dashboard"] = dashboard.code
        reports.append(name)
    return {
        "dashboards": [{"id": item.code, "title": item.title} for item in dashboards],
        "report": report,
        "reports": reports,
        # Feature 076 amendment: the capability map of the dashboard on screen travels with the
        # command. It is names-only (metrics, dimensions, aliases, periods), so the model can
        # classify an analytics question without ever seeing a value or a figure.
        "analytics": (analytics_catalogue.build(
            definition, locale=locale, today=today, timezone=timezone, version=version)
            if definition is not None else None),
        "today": today,
        "timezone": timezone,
        "locale": locale,
    }
