"""Feature 078: the mapping of the structure-generation surface (052/071).

The scan of a source is structure, never a row value, but it still carries the customer's source
name, the free-text notes an operator wrote, and the enum values a REST endpoint repeats across
records. Those are declared to OPP before the scan reaches the provider; the provider's answer
comes back with them restored, so the pack it produces keeps the real names.
"""
from __future__ import annotations

from typing import Any

from app.ai import privacy


def structure_plan(scan: dict[str, Any]) -> privacy.Plan:
    """Every value of one source's scan OPP has to mask, typed."""
    rules = privacy.rules_for({}, "structure")
    plan = privacy.Plan("structure", f"source:{scan.get('source') or '-'}")

    source = rules["source_name"]
    if source.action == "mask":
        plan.add(scan.get("source"), source.type or "SOURCE")

    notes = rules["notes"]
    if notes.action == "mask":
        plan.add(scan.get("notes"), notes.type or "NOTES")

    enums = rules["enum_values"]
    if enums.action == "mask":
        for endpoint in scan.get("endpoints") or []:
            if not isinstance(endpoint, dict):
                continue
            formats = endpoint.get("formats")
            if not isinstance(formats, dict):
                continue
            for spec in formats.values():
                if isinstance(spec, dict):
                    for value in spec.get("enum") or []:
                        plan.add(value, enums.type or "VALUE")

    names = rules["table_names"]
    if names.action == "mask":
        for table in scan.get("tables") or []:
            if isinstance(table, dict):
                plan.add(table.get("name"), names.type or "TABLE")
                plan.add(table.get("id"), names.type or "TABLE")

    fields = rules["field_names"]
    if fields.action == "mask":
        for table in scan.get("tables") or []:
            if not isinstance(table, dict):
                continue
            for field in table.get("fields") or []:
                if isinstance(field, dict):
                    plan.add(field.get("name"), fields.type or "FIELD")
    return plan
