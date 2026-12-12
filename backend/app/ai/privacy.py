"""Feature 078: the mapping policy of every outbound AI request.

OPP masks only what the caller declares. This module is the single place a request says what is
sensitive: it holds the typed entities, the data blocks and the fixed slot vocabulary the product
uses, validates all of it before any network call, and refuses the request when a mapping is
missing or invalid (fail closed).

Two layers:

* **The skeleton** (`privacy/mapping.json` inside a project, rendered into every authoring pack)
  declares, per slot, whether a field is `mask`, `keep` or `drop` and which entity type a masked
  value carries. A project that has no skeleton keeps the deterministic defaults below.
* **The plan** is one request's instantiation: the actual values found in the payload, typed.

Nothing here ever logs a value: reasons are short codes and an `AIError` detail only.
"""
from __future__ import annotations

import json
import re
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass, field
from typing import Any

from app.ai import AIError

#: OPP's own contract (`README.md`, branch `main`): `^[A-Z][A-Z0-9_]{0,31}$`.
ENTITY_TYPE_RE = re.compile(r"^[A-Z][A-Z0-9_]{0,31}$")
#: A data block name as OPP accepts it.
BLOCK_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
#: The message marker OPP expands; the block it names must be declared.
MARKER_RE = re.compile(r"\{\{opp:data:([A-Za-z0-9_-]{1,64})\}\}")
ACTIONS = frozenset({"mask", "keep", "drop"})
#: The OPP default request ceiling; the same default the deployment passes to the container.
DEFAULT_MAX_BODY_BYTES = 1_048_576

SURFACES = ("analysis", "query", "structure", "connection")

#: The fixed slot vocabulary of every surface. A skeleton may only name these.
ANALYSIS_SLOTS = ("report_title", "ranking_keys", "table_dimension_cells", "filter_values",
                  "metric_labels", "view_labels", "question", "previous_analysis")
STRUCTURE_SLOTS = ("source_name", "notes", "enum_values", "table_names", "field_names")
QUERY_SLOTS = ("report_title", "labels")
CONNECTION_SLOTS: tuple[str, ...] = ()
SLOTS = {"analysis": ANALYSIS_SLOTS, "query": QUERY_SLOTS, "structure": STRUCTURE_SLOTS,
         "connection": CONNECTION_SLOTS}

#: The deterministic default: what a project or source with no skeleton gets.
DEFAULT_ACTIONS: dict[str, dict[str, tuple[str, str | None]]] = {
    "analysis": {
        # A report may be titled after the customer it belongs to.
        "report_title": ("mask", "REPORT"),
        # Ranking keys and dimension cells are data values: a customer, a seller, a product.
        "ranking_keys": ("mask", "VALUE"),
        "table_dimension_cells": ("mask", "VALUE"),
        # Filter values are chosen data values too.
        "filter_values": ("mask", "VALUE"),
        # Authored metadata: labels do not identify a row.
        "metric_labels": ("keep", None),
        "view_labels": ("keep", None),
        # Free text typed by the reader or produced by an earlier answer. OPP cannot detect a
        # value nobody declared, so these stay as they are (documented limitation) unless the
        # project's skeleton masks them explicitly.
        "question": ("keep", None),
        "previous_analysis": ("keep", None),
    },
    "query": {
        "report_title": ("mask", "REPORT"),
        "labels": ("keep", None),
    },
    "structure": {
        "source_name": ("mask", "SOURCE"),
        "notes": ("keep", None),
        "enum_values": ("mask", "VALUE"),
        "table_names": ("keep", None),
        "field_names": ("keep", None),
    },
    "connection": {},
}


class MappingRefused(AIError):
    """A mapping that cannot be built or sent. Carries a reason code, never a value."""

    def __init__(self, reason: str) -> None:
        super().__init__("provider_error", f"mapping:{reason}")


@dataclass(frozen=True)
class Entity:
    type: str
    value: str


@dataclass(frozen=True)
class FieldRule:
    action: str
    type: str | None = None


@dataclass(frozen=True)
class DataBlock:
    fields: dict[str, FieldRule]
    rows: tuple[dict[str, Any], ...]


@dataclass
class Plan:
    """One request's mapping: the surface, the owner and the declared values."""

    surface: str
    scope: str
    entities: list[Entity] = field(default_factory=list)
    data: dict[str, DataBlock] = field(default_factory=dict)

    def add(self, value: Any, type: str = "VALUE") -> None:
        """Declare one value. Empty, non-string and whitespace-only values are skipped: they
        cannot be sensitive and OPP rejects them."""
        if not isinstance(value, str):
            return
        text = value.strip()
        if not text:
            return
        # One placeholder per (type, value): the same customer in a ranking and in a filter is one
        # entity. Two *types* for one value are kept apart so `build_map` can refuse the conflict.
        if any(entity.type == type and entity.value.lower() == text.lower()
               for entity in self.entities):
            return
        self.entities.append(Entity(type=type, value=text))


def type_for(field: str, context: str | None = None) -> str:
    """The OPP entity type a field name suggests; `VALUE` when nothing does.

    Uses the product's one personal-data heuristic (`app.projects.personal`), so a `customer_name`
    dimension is declared `PERSON` and an unpaid invoice column is not mistaken for a person.
    """
    from app.projects import personal

    kind = personal.personal_kind(field, context=context)
    return {
        "email": "EMAIL",
        "phone": "PHONE",
        "document_id": "DOCUMENT_ID",
        "name": "PERSON",
        "chat_id": "CHAT_ID",
        "payment": "PAYMENT",
        "birth_date": "BIRTH_DATE",
        "payload": "PAYLOAD",
    }.get(kind or "", "VALUE")


# --- the skeleton (`privacy/mapping.json`) -------------------------------------------------

@dataclass(frozen=True)
class Policy:
    """A project's `privacy/mapping.json`, whatever shape it was written in.

    `slots` is the per-surface vocabulary; `fields` / `dimensions` / `metrics` are the per-column
    declarations an analyst's mapping may carry. A value is masked when any of them says so."""
    slots: dict[str, dict[str, FieldRule]] = field(default_factory=dict)
    fields: dict[str, FieldRule] = field(default_factory=dict)
    dimensions: dict[str, FieldRule] = field(default_factory=dict)
    metrics: dict[str, FieldRule] = field(default_factory=dict)
    always_drop: tuple[str, ...] = ()

    def column(self, name: str) -> FieldRule | None:
        """The declaration for a report column/dimension/metric id, if the file has one."""
        for table in (self.fields, self.dimensions, self.metrics):
            rule = table.get(name)
            if rule is None:
                rule = table.get(str(name).lower())
            if rule is not None:
                return rule
        return None


def _rule(rule: Any, *, slot: bool, allow_slot_drop: bool = False) -> FieldRule:
    if not isinstance(rule, dict):
        raise MappingRefused("skeleton_rule")
    action = rule.get("action")
    if action not in ACTIONS:
        raise MappingRefused("skeleton_action")
    label = rule.get("type")
    if label is not None and not ENTITY_TYPE_RE.match(str(label)):
        raise MappingRefused("skeleton_type")
    if action != "mask" and label is not None:
        raise MappingRefused("skeleton_type_without_mask")
    if slot and action == "drop":
        if not allow_slot_drop:
            # In the product skeleton a slot is a field of a request the product already composed;
            # it cannot be removed, and silently masking would hide a policy mistake.
            raise MappingRefused("skeleton_action")
        # The generated mapping files of the first deployments use `drop` for table names;
        # masking is the safe equivalent (the value still never reaches the provider).
        action = "mask"
        label = label or "VALUE"
    return FieldRule(action=action, type=label)


def _slots(document: dict, surface: str) -> dict[str, FieldRule]:
    entry = document.get(surface)
    if not isinstance(entry, dict):
        raise MappingRefused("skeleton_surface")
    parsed: dict[str, FieldRule] = {}
    for slot, rule in entry.items():
        if slot not in SLOTS[surface]:
            # Generated mapping files may carry a future slot name. Ignoring it cannot hide a
            # value the product already masks by default, and refusing would break an otherwise
            # valid policy.
            continue
        parsed[slot] = _rule(rule, slot=True, allow_slot_drop=True)
    return parsed


def _column_map(document: dict, key: str) -> dict[str, FieldRule]:
    entry = document.get(key)
    if entry is None:
        return {}
    if not isinstance(entry, dict):
        raise MappingRefused(f"skeleton_{key}")
    parsed: dict[str, FieldRule] = {}
    for name, rule in entry.items():
        if not isinstance(name, str) or not name.strip():
            raise MappingRefused(f"skeleton_{key}")
        parsed[name.strip().lower()] = _rule(rule, slot=False)
    return parsed


def parse_policy(text: str) -> Policy:
    """Read a project's privacy mapping, in either the product skeleton or a generated file.

    Two shapes are accepted:

    * the product skeleton (`surfaces.<surface>.slots`), rendered by BizView into every package;
    * a generated mapping (`analysis` / `structure` / `query` at the top level plus `fields`,
      `dimensions` and `metrics`), like the R2BOX document.

    Anything malformed or incomplete raises `MappingRefused`: a policy that cannot be read is not
    a policy, and the caller must fail closed instead of sending values.
    """
    if not text.strip():
        return Policy()
    try:
        document = json.loads(text)
    except ValueError:
        raise MappingRefused("skeleton_not_json") from None
    if not isinstance(document, dict):
        raise MappingRefused("skeleton_not_object")
    if document.get("version", 1) != 1:
        raise MappingRefused("skeleton_version")

    if "surfaces" in document:
        surfaces = document.get("surfaces")
        if not isinstance(surfaces, dict):
            raise MappingRefused("skeleton_surfaces")
        slots: dict[str, dict[str, FieldRule]] = {}
        for surface, entry in surfaces.items():
            if surface not in SLOTS:
                raise MappingRefused("skeleton_unknown_surface")
            if not isinstance(entry, dict):
                raise MappingRefused("skeleton_surface")
            declared = entry.get("slots", {})
            if not isinstance(declared, dict):
                raise MappingRefused("skeleton_slots")
            parsed: dict[str, FieldRule] = {}
            for slot, rule in declared.items():
                if slot not in SLOTS[surface]:
                    raise MappingRefused("skeleton_unknown_slot")
                parsed[slot] = _rule(rule, slot=True)
            slots[surface] = parsed
        return Policy(slots=slots)

    slots = {}
    for surface in SLOTS:
        if surface in document:
            slots[surface] = _slots(document, surface)
    fields = _column_map(document, "fields")
    dimensions = _column_map(document, "dimensions")
    metrics = _column_map(document, "metrics")
    if not slots and not fields and not dimensions and not metrics:
        raise MappingRefused("skeleton_shape")
    always_drop = document.get("always_drop") or []
    if not isinstance(always_drop, list) or any(not isinstance(item, str) for item in always_drop):
        raise MappingRefused("skeleton_shape")
    return Policy(slots=slots, fields=fields, dimensions=dimensions, metrics=metrics,
                  always_drop=tuple(always_drop))


def parse_mapping(text: str) -> dict[str, dict[str, FieldRule]]:
    """The slots a project's `privacy/mapping.json` declares (kept for older callers)."""
    return parse_policy(text).slots


def rules_for(mapping: dict[str, dict[str, FieldRule]], surface: str) -> dict[str, FieldRule]:
    """Every slot of a surface: the project's declaration over the deterministic default."""
    defaults = DEFAULT_ACTIONS[surface]
    declared = mapping.get(surface, {})
    return {slot: declared.get(slot, FieldRule(*defaults[slot])) for slot in SLOTS[surface]}


# --- the request-scoped plan ----------------------------------------------------------------

_plan: ContextVar[Plan | None] = ContextVar("bizview_opp_plan", default=None)


@contextmanager
def scope(plan: Plan) -> Iterator[Plan]:
    """Bind one plan to the request that is about to call the provider."""
    token = _plan.set(plan)
    try:
        yield plan
    finally:
        _plan.reset(token)


def current() -> Plan | None:
    return _plan.get()


def require() -> Plan:
    plan = _plan.get()
    if plan is None:
        raise MappingRefused("missing_policy")
    return plan


# --- validation and the exact `x-opp` object ------------------------------------------------

def _scalar(value: Any) -> bool:
    return value is None or isinstance(value, (str, int, float, bool))


def _strings(node: Any) -> Iterator[str]:
    if isinstance(node, str):
        yield node
    elif isinstance(node, dict):
        for item in node.values():
            yield from _strings(item)
    elif isinstance(node, (list, tuple)):
        for item in node:
            yield from _strings(item)


def _keys(node: Any) -> Iterator[str]:
    if isinstance(node, dict):
        for key, value in node.items():
            yield str(key)
            yield from _keys(value)
    elif isinstance(node, (list, tuple)):
        for item in node:
            yield from _keys(item)


def _keys_of_embedded_json(node: Any) -> Iterator[str]:
    """Property names of a JSON document carried as a *string*.

    Every surface sends its payload as the text of one message. OPP would replace a declared value
    inside those property names (the text is just a string to it), corrupting the JSON the model
    reads; the value is not restored in the request. Refusing such a declaration keeps the prompt
    well formed.
    """
    for text in _strings(node):
        stripped = text.strip()
        if not stripped:
            continue
        start = min([i for i in (stripped.find("{"), stripped.find("[")) if i >= 0],
                    default=-1)
        if start < 0:
            continue
        end = max(stripped.rfind("}"), stripped.rfind("]"))
        if end <= start:
            continue
        try:
            parsed = json.loads(stripped[start:end + 1])
        except ValueError:
            continue
        yield from _keys(parsed)


def build_map(plan: Plan, body: dict, *, max_body_bytes: int = DEFAULT_MAX_BODY_BYTES) -> dict:
    """Validate the plan against the body and return the exact `x-opp` object.

    Every rule here runs before the network call: a mapping error must cost the provider nothing.
    """
    if plan.surface not in SURFACES:
        raise MappingRefused("unknown_surface")
    if not plan.scope:
        raise MappingRefused("missing_scope")

    entities: list[dict[str, str]] = []
    seen: dict[str, str] = {}
    for entity in plan.entities:
        label, value = entity.type, entity.value
        if not ENTITY_TYPE_RE.match(label):
            raise MappingRefused("entity_type")
        if not isinstance(value, str) or not value.strip():
            raise MappingRefused("entity_value")
        if len(value) > 2000:
            raise MappingRefused("entity_too_long")
        key = value.lower()
        previous = seen.get(key)
        if previous is not None:
            if previous != label:
                raise MappingRefused("conflicting_entity")
            continue
        seen[key] = label
        entities.append({"type": label, "value": value})

    data: dict[str, dict[str, Any]] = {}
    for name, block in plan.data.items():
        if not BLOCK_RE.match(name):
            raise MappingRefused("block_name")
        fields: dict[str, dict[str, str]] = {}
        for field_name, rule in block.fields.items():
            if not field_name:
                raise MappingRefused("block_field")
            if rule.action not in ACTIONS:
                raise MappingRefused("block_action")
            if rule.type is not None and not ENTITY_TYPE_RE.match(rule.type):
                raise MappingRefused("block_type")
            if rule.action != "mask" and rule.type is not None:
                raise MappingRefused("block_type_without_mask")
            fields[field_name] = ({"action": "mask", "type": rule.type}
                                  if rule.action == "mask" and rule.type
                                  else {"action": rule.action})
        rows: list[dict[str, Any]] = []
        for row in block.rows:
            if not isinstance(row, dict):
                raise MappingRefused("block_row")
            for field_name, value in row.items():
                if field_name not in fields:
                    raise MappingRefused("block_undeclared_field")
                if not _scalar(value):
                    raise MappingRefused("block_value")
            rows.append(dict(row))
        data[name] = {"fields": fields, "rows": rows}

    markers = [m.group(1) for text in _strings(body) for m in MARKER_RE.finditer(text)]
    for name in markers:
        if name not in data:
            raise MappingRefused("unknown_block")
    for name, block in plan.data.items():
        if name not in markers:
            raise MappingRefused("unused_block")
        for row in block.rows:
            for value in row.values():
                if isinstance(value, str) and MARKER_RE.search(value):
                    raise MappingRefused("marker_in_block")

    for key in (*_keys(body), *_keys_of_embedded_json(body)):
        lowered = key.lower()
        for value in seen:
            if value and value in lowered:
                raise MappingRefused("value_in_property_name")

    x_opp: dict[str, Any] = {}
    if entities:
        x_opp["entities"] = entities
    if data:
        x_opp["data"] = data

    if len(json.dumps({**body, "x-opp": x_opp}, ensure_ascii=False,
                      default=str).encode("utf-8")) > max_body_bytes:
        raise MappingRefused("request_too_large")
    return x_opp
