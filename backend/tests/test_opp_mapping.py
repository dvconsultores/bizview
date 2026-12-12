"""Feature 078: the mapping policy — the exact `x-opp` object and every refusal (no database)."""
import json
from types import SimpleNamespace

import pytest

from app.ai import AIError, privacy
from app.analytics import privacy as analysis_privacy
from app.sources import privacy as structure_privacy

pytestmark = pytest.mark.nodatabase

BODY = {"model": "deepseek-chat",
        "messages": [{"role": "user", "content": "Resume para Ana Ruiz, cliente de ACME."}],
        "max_tokens": 100}


def plan(*entities) -> privacy.Plan:
    p = privacy.Plan("analysis", "report-1")
    for value, label in entities:
        p.add(value, label)
    return p


def test_the_exact_x_opp_object_is_root_level():
    x_opp = privacy.build_map(plan(("Ana Ruiz", "PERSON")), BODY)
    assert x_opp == {"entities": [{"type": "PERSON", "value": "Ana Ruiz"}]}


def test_one_value_declared_twice_with_one_type_is_one_entity():
    p = privacy.Plan("analysis", "r")
    p.add("Ana Ruiz", "PERSON")
    p.add("ana ruiz", "PERSON")
    p.add("Ana Ruiz", "PERSON")
    assert privacy.build_map(p, BODY)["entities"] == [
        {"type": "PERSON", "value": "Ana Ruiz"}]


def test_one_value_under_two_types_is_refused():
    with pytest.raises(AIError):
        privacy.build_map(plan(("Ana", "PERSON"), ("ana", "CUSTOMER")), BODY)


@pytest.mark.parametrize("label", ["person", "PERSON-1", "1PERSON", "", "PERSON VALUE"])
def test_entity_types_follow_opps_contract(label):
    with pytest.raises(AIError):
        privacy.build_map(plan(("Ana", label)), BODY)


def test_empty_and_whitespace_values_are_not_declared():
    p = privacy.Plan("analysis", "r")
    for value in ("", "   ", None, 4, ["x"]):
        p.add(value)
    assert privacy.build_map(p, BODY) == {}


def test_a_value_inside_a_json_property_name_is_refused_before_the_network():
    with pytest.raises(AIError):
        privacy.build_map(plan(("messages", "VALUE")), BODY)


def test_a_value_that_is_a_key_of_the_embedded_json_is_refused():
    # The payload travels as the text of one message; masking a key there would corrupt it and
    # OPP would not restore the request.
    embedded = json.dumps({"context": {"views": [{"type": "ranking"}]}})
    body = {"messages": [{"role": "user", "content": embedded}]}
    with pytest.raises(AIError):
        privacy.build_map(plan(("views", "VALUE")), body)


def test_a_value_that_is_a_key_of_json_inside_prose_is_refused():
    prompt = "Escaneo de la fuente (JSON):\n" + json.dumps({"tables": [{"id": "t"}]})
    body = {"messages": [{"role": "user", "content": prompt}]}
    with pytest.raises(AIError):
        privacy.build_map(plan(("tables", "VALUE")), body)


def test_marker_without_a_block_is_refused():
    body = {"messages": [{"role": "user", "content": "{{opp:data:payroll}}"}]}
    with pytest.raises(AIError):
        privacy.build_map(privacy.Plan("analysis", "r"), body)


def test_a_block_that_no_marker_references_is_refused():
    block = privacy.DataBlock(fields={"name": privacy.FieldRule("mask", "PERSON")},
                              rows=({"name": "Ana"},))
    p = privacy.Plan("analysis", "r", data={"payroll": block})
    with pytest.raises(AIError):
        privacy.build_map(p, BODY)


def test_an_empty_block_is_sent_as_declared():
    block = privacy.DataBlock(fields={"name": privacy.FieldRule("mask", "PERSON")}, rows=())
    body = {"messages": [{"role": "user", "content": "{{opp:data:payroll}}"}]}
    x_opp = privacy.build_map(privacy.Plan("analysis", "r", data={"payroll": block}), body)
    assert x_opp["data"]["payroll"]["rows"] == []


def test_undeclared_block_fields_are_refused():
    block = privacy.DataBlock(fields={"name": privacy.FieldRule("keep")},
                              rows=({"name": "Ana", "salary": 10},))
    body = {"messages": [{"role": "user", "content": "{{opp:data:b}}"}]}
    with pytest.raises(AIError):
        privacy.build_map(privacy.Plan("analysis", "r", data={"b": block}), body)


@pytest.mark.parametrize("value", [{"a": 1}, [1], object()])
def test_block_cells_must_be_scalar(value):
    block = privacy.DataBlock(fields={"name": privacy.FieldRule("keep")}, rows=({"name": value},))
    body = {"messages": [{"role": "user", "content": "{{opp:data:b}}"}]}
    with pytest.raises(AIError):
        privacy.build_map(privacy.Plan("analysis", "r", data={"b": block}), body)


def test_a_marker_inside_a_cell_is_refused():
    block = privacy.DataBlock(fields={"name": privacy.FieldRule("keep")},
                              rows=({"name": "{{opp:data:other}}"},))
    body = {"messages": [{"role": "user", "content": "{{opp:data:b}}"}]}
    with pytest.raises(AIError):
        privacy.build_map(privacy.Plan("analysis", "r", data={"b": block}), body)


def test_block_name_must_match_opps_contract():
    block = privacy.DataBlock(fields={"a": privacy.FieldRule("keep")}, rows=())
    body = {"messages": [{"role": "user", "content": "{{opp:data:a b}}"}]}
    with pytest.raises(AIError):
        privacy.build_map(privacy.Plan("analysis", "r", data={"a b": block}), body)


def test_block_actions_are_mask_keep_drop():
    block = privacy.DataBlock(fields={"a": privacy.FieldRule("delete")}, rows=())
    body = {"messages": [{"role": "user", "content": "{{opp:data:b}}"}]}
    with pytest.raises(AIError):
        privacy.build_map(privacy.Plan("analysis", "r", data={"b": block}), body)


def test_an_oversized_request_is_refused_before_the_proxy():
    p = privacy.Plan("analysis", "r")
    p.add("x" * 100, "VALUE")
    with pytest.raises(AIError):
        privacy.build_map(p, BODY, max_body_bytes=64)


def test_a_plan_without_a_surface_or_scope_is_refused():
    with pytest.raises(AIError):
        privacy.build_map(privacy.Plan("nope", "r"), BODY)
    with pytest.raises(AIError):
        privacy.build_map(privacy.Plan("analysis", ""), BODY)


def test_the_scope_binds_and_clears_the_plan():
    p = privacy.Plan("analysis", "r")
    with privacy.scope(p):
        assert privacy.require() is p
    with pytest.raises(AIError):
        privacy.require()


# --- the skeleton -------------------------------------------------------------------------

def test_the_skeleton_overrides_a_default_slot():
    mapping = privacy.parse_mapping(json.dumps(
        {"version": 1, "surfaces": {"analysis": {"slots": {
            "report_title": {"action": "keep"},
            "ranking_keys": {"action": "mask", "type": "CUSTOMER"}}}}}))
    rules = privacy.rules_for(mapping, "analysis")
    assert rules["report_title"] == privacy.FieldRule("keep", None)
    assert rules["ranking_keys"] == privacy.FieldRule("mask", "CUSTOMER")
    assert rules["filter_values"].action == "mask"       # untouched default


@pytest.mark.parametrize("document", [
    "not json",
    "[]",
    json.dumps({"version": 2}),
    json.dumps({"version": 1, "surfaces": {"nope": {}}}),
    json.dumps({"version": 1, "surfaces": {"analysis": {"slots": {"nope": {"action": "mask"}}}}}),
    json.dumps({"version": 1, "surfaces": {"analysis": {"slots": {"ranking_keys":
                                                                  {"action": "drop"}}}}}),
    json.dumps({"version": 1, "surfaces": {"analysis": {"slots": {"ranking_keys":
                                                                  {"action": "mask",
                                                                   "type": "lowercase"}}}}}),
    json.dumps({"version": 1, "surfaces": {"analysis": {"slots": {"ranking_keys":
                                                                  {"action": "keep",
                                                                   "type": "PERSON"}}}}}),
])
def test_a_skeleton_that_cannot_be_read_is_a_refusal(document):
    with pytest.raises(AIError):
        privacy.parse_mapping(document)


def test_the_empty_skeleton_keeps_the_defaults():
    assert privacy.rules_for(privacy.parse_mapping(""), "analysis") == \
        privacy.rules_for({}, "analysis")
    assert privacy.rules_for({}, "analysis") == {
        slot: privacy.FieldRule(*value) for slot, value in privacy.DEFAULT_ACTIONS[
            "analysis"].items()}


# --- the analysis plan --------------------------------------------------------------------

CONTEXT = {
    "report": {"id": "ventas", "title": "Ventas ACME"},
    "filters": [{"dimension": "cliente", "label": "Cliente", "values": ["ACME"]}],
    "views": [
        {"type": "ranking", "dimension": "cliente", "items": [
            {"key": "ACME", "value": 10}, {"key": "Globex", "value": 5}]},
        {"type": "table", "columns": [{"id": "cliente", "kind": "dimension"},
                                      {"id": "monto", "kind": "metric"}],
         "rows": [{"cliente": "ACME", "monto": 10}]},
        {"type": "trend", "points": [{"bucket": "2026-01-01", "value": 3}]},
    ],
}


def version(tree: str | None = None) -> SimpleNamespace:
    projects = {"p1": {"tree": {"privacy/mapping.json": tree} if tree else {}}}
    return SimpleNamespace(artifacts={"reports": {"ventas": {"project": "p1"}}},
                           projects=projects)


def test_the_analysis_plan_declares_keys_cells_filters_and_the_title():
    plan = analysis_privacy.analysis_plan(privacy.parse_policy(""), "ventas", CONTEXT)
    values = {e.value for e in plan.entities}
    assert values == {"Ventas ACME", "ACME", "Globex"}
    kinds = {e.value: e.type for e in plan.entities}
    assert kinds["Ventas ACME"] == "REPORT"
    # ACME appears twice (ranking + filter) and is declared once.
    assert sum(1 for e in plan.entities if e.value == "ACME") == 1


def test_a_project_skeleton_can_keep_the_title():
    tree = json.dumps({"version": 1, "surfaces": {"analysis": {"slots": {
        "report_title": {"action": "keep"}}}}})
    plan = analysis_privacy.analysis_plan(privacy.parse_policy(tree), "ventas", CONTEXT)
    assert all(e.value != "Ventas ACME" for e in plan.entities)


def test_a_broken_skeleton_refuses_the_analysis():
    with pytest.raises(AIError):
        analysis_privacy.policy_for(version("{"), "ventas")


def test_the_query_plan_masks_only_the_title():
    catalog = {"report": {"id": "ventas", "title": "Ventas ACME"},
               "metrics": [{"id": "monto", "label": "Monto"}], "dimensions": []}
    plan = analysis_privacy.query_plan(catalog)
    assert [e.value for e in plan.entities] == ["Ventas ACME"]


def test_a_personal_dimension_gets_a_typed_placeholder():
    p = privacy.Plan("analysis", "r")
    p.add("ana@example.com", privacy.type_for("customer_email"))
    assert p.entities[0].type == "EMAIL"
    assert privacy.type_for("customer_name") == "PERSON"
    assert privacy.type_for("amount") == "VALUE"


# --- the structure plan -------------------------------------------------------------------

SCAN = {"source": "Origen ERP", "kind": "rest", "notes": "sin devoluciones",
        "tables": [{"id": "v1/orders", "name": "orders",
                    "fields": [{"name": "customer_name"}, {"name": "total"}]}],
        "endpoints": [{"path": "v1/orders",
                       "formats": {"status": {"enum": ["draft", "paid"]},
                                   "created": {"format": "iso8601"}}}]}


def test_the_structure_plan_declares_the_source_name_and_enums():
    plan = structure_privacy.structure_plan(SCAN)
    values = {e.value for e in plan.entities}
    assert {"Origen ERP", "draft", "paid"} <= values
    # Table and field names stay: they are the answer's vocabulary, and they are metadata.
    assert "orders" not in values and "customer_name" not in values


def test_the_starter_pack_carries_a_parseable_skeleton():
    from bizview_cli import starter

    files = starter.render(name="Ventas de prueba", lang="es", kind="integration",
                           source="Origen ERP")
    mapping = privacy.parse_mapping(files["privacy/mapping.json"])
    assert mapping["analysis"]["ranking_keys"] == privacy.FieldRule("mask", "VALUE")
    assert mapping["structure"]["source_name"] == privacy.FieldRule("mask", "SOURCE")


def test_the_rendered_package_marks_the_personal_fields():
    from app.projects.starter import _privacy_mapping

    document = {"tables": [{"id": "public.clientes", "fields": [
        {"name": "nombre", "personal": True, "semantic": "name"},
        {"name": "email", "personal": True, "semantic": "text"},
        {"name": "monto", "personal": False, "semantic": "amount"}]}]}
    skeleton = json.loads(_privacy_mapping(document))
    rows = {row["field"]: row for row in skeleton["fields"]}
    assert rows["nombre"] == {"table": "public.clientes", "field": "nombre",
                              "action": "mask", "type": "PERSON"}
    assert rows["email"]["type"] == "EMAIL"
    assert rows["monto"] == {"table": "public.clientes", "field": "monto", "action": "keep"}
    assert skeleton["version"] == 1


def test_a_structure_plan_without_a_source_still_gets_a_scope():
    plan = structure_privacy.structure_plan({})
    assert plan.scope == "source:-"
    assert plan.entities == []
