"""Feature 078: the mapping of the two analytics AI surfaces.

The result analysis of 077 sends the bounded context of one fetched result; the query fallback of
076 sends a names-only catalogue. Both are built by product code, so the sensitive values are the
ones the product already knows: ranking keys, dimension cells of a table, filter values and the
report title. Each is declared to OPP with a type; the answer comes back with the values restored
before `parse_model_output` runs.

The project's `privacy/mapping.json` (applied with the workspace version) may change a slot from
`mask` to `keep`, never the other way around: the deterministic default is already the safe one.
"""
from __future__ import annotations

import json
from typing import Any

from app.ai import privacy

#: The skeleton travels inside the project (feature 078), so it is part of the applied version.
MAPPING_PATH = "privacy/mapping.json"


def mapping_for(version, report_id: str) -> dict[str, dict[str, privacy.FieldRule]]:
    """The project skeleton that owns this report, read from the applied version.

    A version applied before 078 has no file: the deterministic defaults apply, so an existing
    installation keeps working without a migration or a re-apply.
    """
    artifacts = getattr(version, "artifacts", None) or {}
    entry = (artifacts.get("reports") or {}).get(report_id) or {}
    slug = entry.get("project") or "principal"
    projects = getattr(version, "projects", None) or {}
    tree = (projects.get(slug) or {}).get("tree") or {}
    text = tree.get(MAPPING_PATH)
    if not isinstance(text, str) or not text.strip():
        return {}
    return privacy.parse_mapping(text)


def _rules(version, report_id: str, surface: str) -> dict[str, privacy.FieldRule]:
    return privacy.rules_for(mapping_for(version, report_id), surface)


def analysis_plan(version, report_id: str, context: dict, *, question: str | None = None,
                  previous_analysis: dict | None = None) -> privacy.Plan:
    """Every value of the analysis context OPP has to mask, typed."""
    rules = _rules(version, report_id, "analysis")
    plan = privacy.Plan("analysis", report_id)

    title = rules["report_title"]
    if title.action == "mask":
        plan.add((context.get("report") or {}).get("title"), title.type or "REPORT")

    views = context.get("views") or []
    ranking = rules["ranking_keys"]
    if ranking.action == "mask":
        for view in views:
            if not isinstance(view, dict) or view.get("type") != "ranking":
                continue
            label_type = ranking.type or privacy.type_for(
                str(view.get("dimension") or view.get("dimension_label") or ""))
            for item in view.get("items") or []:
                if isinstance(item, dict):
                    plan.add(item.get("key"), label_type)

    cells = rules["table_dimension_cells"]
    if cells.action == "mask":
        for view in views:
            if not isinstance(view, dict) or view.get("type") != "table":
                continue
            dimensions = {str(col.get("id")) for col in view.get("columns") or []
                          if isinstance(col, dict) and col.get("kind") != "metric"}
            for row in view.get("rows") or []:
                if not isinstance(row, dict):
                    continue
                for column, value in row.items():
                    if str(column) in dimensions:
                        plan.add(value, cells.type or privacy.type_for(str(column)))

    filters = rules["filter_values"]
    if filters.action == "mask":
        for item in context.get("filters") or []:
            if not isinstance(item, dict):
                continue
            for value in item.get("values") or []:
                plan.add(value, filters.type or privacy.type_for(str(item.get("dimension") or "")))

    applied = rules["question"]
    if applied.action == "mask":
        plan.add(question, applied.type or "QUESTION")

    previous = rules["previous_analysis"]
    if previous.action == "mask" and previous_analysis:
        plan.add(json.dumps(previous_analysis, ensure_ascii=False, sort_keys=True),
                 previous.type or "ANALYSIS")
    return plan


def query_plan(catalog: dict[str, Any]) -> privacy.Plan:
    """The mapping of the 076 fallback: its catalogue is names only, so the title is the one value
    the product knows could identify the customer."""
    rules = privacy.rules_for({}, "query")
    report = catalog.get("report") or {}
    plan = privacy.Plan("query", str(report.get("id") or "report"))
    title = rules["report_title"]
    if title.action == "mask":
        plan.add(report.get("title"), title.type or "REPORT")
    return plan
