"""Feature 078: the mapping of the analytics AI surfaces, with the project policy.

The result analysis of 077 sends the bounded context of one fetched result; the query fallback of
076 sends a names-only catalogue. The project's `privacy/mapping.json` decides what is masked,
kept or dropped; a project with no readable policy refuses the analysis (fail closed).

Feature 078 amendment: the analysis is project-scoped. The policy is read from the applied
workspace version **and** from `projects/<slug>/privacy/mapping.json` (the deployed project's own
file), in the product skeleton shape or in a generated mapping shape.
"""
from __future__ import annotations

import copy
import json

from app.ai import privacy

#: The file the product renders into every package and the deployed project may carry.
MAPPING_PATH = "privacy/mapping.json"


def project_slug(version, report_id: str) -> str | None:
    """The project that owns this report in the applied version, if the version knows it."""
    artifacts = getattr(version, "artifacts", None) or {}
    entry = (artifacts.get("reports") or {}).get(report_id) or {}
    slug = entry.get("project")
    return slug if isinstance(slug, str) and slug else None


def _version_text(version, slug: str | None) -> str | None:
    if not slug:
        return None
    projects = getattr(version, "projects", None) or {}
    tree = (projects.get(slug) or {}).get("tree") or {}
    text = tree.get(MAPPING_PATH)
    return text if isinstance(text, str) and text.strip() else None


def _disk_text(slug: str | None) -> str | None:
    """`projects/<slug>/privacy/mapping.json` on disk: the file the deployment ships."""
    if not slug or slug == "principal":
        return None
    from app.projects import fs

    try:
        text = fs.read_text(slug, MAPPING_PATH)
    except (FileNotFoundError, OSError, ValueError):
        return None
    except fs.ProjectPathError:
        return None
    return text if text.strip() else None


def _workspace_text() -> str | None:
    """A legacy (v1) workspace keeps its project files at the workspace root."""
    from pathlib import Path

    from app.config import get_settings

    root = Path(get_settings().workspace_path)
    try:
        text = (root / MAPPING_PATH).read_text(encoding="utf-8")
    except OSError:
        return None
    return text if text.strip() else None


def mapping_text(version, report_id: str) -> str | None:
    """The policy text of this report's project.

    Order: the deployed `projects/<slug>/privacy/mapping.json`, then the applied version's copy,
    then (legacy v1 workspaces) `<workspace>/privacy/mapping.json`."""
    slug = project_slug(version, report_id)
    return _disk_text(slug) or _version_text(version, slug) or _workspace_text()


def policy_for(version, report_id: str) -> privacy.Policy:
    """The validated project policy. Missing, unreadable or incomplete fails closed."""
    text = mapping_text(version, report_id)
    if text is None:
        raise privacy.MappingRefused("mapping_missing")
    policy = privacy.parse_policy(text)
    if not (policy.slots.get("analysis") or policy.fields or policy.dimensions
            or policy.metrics):
        raise privacy.MappingRefused("mapping_incomplete")
    return policy


def _column_rule(policy: privacy.Policy, name: str,
                 fallback: privacy.FieldRule) -> privacy.FieldRule:
    return policy.column(name) or fallback


def analysis_plan(policy: privacy.Policy, scope: str, context: dict, *,
                  question: str | None = None,
                  previous_analysis: dict | None = None) -> privacy.Plan:
    """Every value of the analysis context OPP has to mask, typed, per the project policy."""
    rules = privacy.rules_for(policy.slots, "analysis")
    plan = privacy.Plan("analysis", scope)

    title = rules["report_title"]
    if title.action == "mask":
        plan.add((context.get("report") or {}).get("title"), title.type or "REPORT")

    labels = rules["view_labels"]
    if labels.action == "mask":
        for view in context.get("views") or []:
            if isinstance(view, dict):
                plan.add(view.get("label"), labels.type or "VIEW")
                plan.add(view.get("title"), labels.type or "VIEW")

    views = context.get("views") or []
    ranking = rules["ranking_keys"]
    for view in views:
        if not isinstance(view, dict) or view.get("type") != "ranking":
            continue
        dimension = str(view.get("dimension") or view.get("dimension_label") or "")
        rule = _column_rule(policy, dimension, ranking)
        if rule.action != "mask":
            continue
        label_type = rule.type or privacy.type_for(dimension)
        for item in view.get("items") or []:
            if isinstance(item, dict):
                plan.add(item.get("key"), label_type)

    cells = rules["table_dimension_cells"]
    for view in views:
        if not isinstance(view, dict) or view.get("type") != "table":
            continue
        for column in view.get("columns") or []:
            if not isinstance(column, dict) or column.get("kind") == "metric":
                continue
            name = str(column.get("id") or "")
            rule = _column_rule(policy, name, cells)
            if rule.action != "mask":
                continue
            for row in view.get("rows") or []:
                if isinstance(row, dict) and name in row:
                    plan.add(row.get(name), rule.type or privacy.type_for(name))

    filters = rules["filter_values"]
    for item in context.get("filters") or []:
        if not isinstance(item, dict):
            continue
        name = str(item.get("dimension") or "")
        rule = _column_rule(policy, name, filters)
        if rule.action != "mask":
            continue
        for value in item.get("values") or []:
            plan.add(value, rule.type or privacy.type_for(name))

    metrics = rules["metric_labels"]
    if metrics.action == "mask":
        for view in views:
            if not isinstance(view, dict) or view.get("type") != "kpis":
                continue
            for item in view.get("items") or []:
                if isinstance(item, dict):
                    plan.add(item.get("label"), metrics.type or "METRIC")

    applied = rules["question"]
    if applied.action == "mask":
        plan.add(question, applied.type or "QUESTION")

    previous = rules["previous_analysis"]
    if previous.action == "mask" and previous_analysis:
        plan.add(json.dumps(previous_analysis, ensure_ascii=False, sort_keys=True),
                 previous.type or "ANALYSIS")
    return plan


def apply_drops(context: dict, policy: privacy.Policy) -> dict:
    """A copy of the context with every column/dimension/metric the policy drops removed.

    Dropping happens before the prompt is built: the value is not sent, not merely masked."""
    document = copy.deepcopy(context)

    def dropped(name: str) -> bool:
        rule = policy.column(name)
        return rule is not None and rule.action == "drop"

    views = []
    for view in document.get("views") or []:
        if not isinstance(view, dict):
            continue
        kind = view.get("type")
        if kind in ("kpis", "trend", "ranking") and dropped(str(view.get("metric") or "")):
            continue
        if kind == "ranking" and dropped(str(view.get("dimension") or "")):
            continue
        if kind == "kpis":
            view["items"] = [item for item in view.get("items") or []
                             if not (isinstance(item, dict)
                                     and dropped(str(item.get("metric") or "")))]
        if kind == "table":
            keep = [col for col in view.get("columns") or []
                    if isinstance(col, dict) and not dropped(str(col.get("id") or ""))]
            if not keep:
                continue
            view["columns"] = keep
            ids = {str(col.get("id")) for col in keep}
            view["rows"] = [{key: value for key, value in row.items() if key in ids}
                            for row in view.get("rows") or [] if isinstance(row, dict)]
        views.append(view)
    document["views"] = views
    document["filters"] = [item for item in document.get("filters") or []
                           if not (isinstance(item, dict)
                                   and dropped(str(item.get("dimension") or "")))]
    return document


def query_plan(catalog: dict) -> privacy.Plan:
    """The mapping of the 076 fallback: its catalogue is names only, so the title is the one value
    the product knows could identify the customer."""
    rules = privacy.rules_for({}, "query")
    report = catalog.get("report") or {}
    plan = privacy.Plan("query", str(report.get("id") or "report"))
    title = rules["report_title"]
    if title.action == "mask":
        plan.add(report.get("title"), title.type or "REPORT")
    return plan
