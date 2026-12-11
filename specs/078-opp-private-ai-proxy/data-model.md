# Data model — the privacy skeleton and the mapping plan

No new table and no migration. There are two plain-data structures: the skeleton a project carries
and the plan one request builds from it.

## 1. Privacy skeleton — `privacy/mapping.json`

A project file (allowed by `bizview_cli/layout.py`, imported with the project, stored in
`workspace_version.projects.<slug>.tree`, rendered into every authoring package).

```json
{
  "version": 1,
  "surfaces": {
    "analysis": {
      "slots": {
        "report_title":         {"action": "mask", "type": "REPORT"},
        "ranking_keys":         {"action": "mask", "type": "VALUE"},
        "table_dimension_cells":{"action": "mask", "type": "VALUE"},
        "filter_values":        {"action": "mask", "type": "VALUE"},
        "metric_labels":        {"action": "keep"},
        "view_labels":          {"action": "keep"},
        "question":             {"action": "keep"},
        "previous_analysis":    {"action": "keep"}
      }
    },
    "query":     {"slots": {"report_title": {"action": "mask", "type": "REPORT"},
                            "labels": {"action": "keep"}}},
    "structure": {"slots": {"source_name": {"action": "mask", "type": "SOURCE"},
                            "notes": {"action": "keep"},
                            "enum_values": {"action": "mask", "type": "VALUE"},
                            "table_names": {"action": "keep"},
                            "field_names": {"action": "keep"}}}
  },
  "fields": [
    {"table": "public.clientes", "field": "nombre",  "action": "mask", "type": "PERSON"},
    {"table": "public.ventas",   "field": "monto",   "action": "keep"}
  ]
}
```

Rules:

- `version` must be `1`. `surfaces` may name only `analysis`, `query`, `structure` and only the
  slots listed above.
- `action` in a slot is `mask` or `keep`; `type` is required exactly when the action is `mask` and
  must match `^[A-Z][A-Z0-9_]{0,31}$`. `drop` is a data-block action and is refused here.
- `fields[]` documents the source structure for the author and the auditor; the runtime slots are
  what the AI surfaces read. The renderer derives `action: mask` from the pack's `personal` flag or
  a personal field name (`email`, `phone`, `document_id`, `name`, `payment`, `birth_date`,
  `payload`), and `keep` otherwise.
- Missing file, empty file or a version applied before 078: the deterministic defaults of
  `app/ai/privacy.DEFAULT_ACTIONS` apply. There is no migration and no re-apply requirement.
- Malformed file: `MappingRefused` (an `AIError` with `provider_error`), before any provider call.

## 2. Mapping plan — one request

| Field | Type | Meaning |
|---|---|---|
| `surface` | `analysis` \| `query` \| `structure` \| `connection` | which feature is sending |
| `scope` | string | report id, `source:<name>`, or `installation` |
| `entities` | `Entity[]` (`type`, `value`) | values OPP must replace everywhere in the body |
| `data` | `{name: DataBlock}` | optional flat tables (`fields`, `rows`) |

Builders:

| Surface | Builder | Declares |
|---|---|---|
| analysis | `app/analytics/privacy.py::analysis_plan` | report title, ranking keys, table dimension cells, filter values; question/previous when the skeleton masks them |
| query | `app/analytics/privacy.py::query_plan` | report title |
| structure | `app/sources/privacy.py::structure_plan` | source name, notes (when masked), REST enum values, table/field names (when masked) |
| connection | `app/ai/service.py` | nothing (the prompt is a constant) |

## 3. `x-opp` wire object

Built by `app/ai/privacy.py::build_map` and merged at the root of the body, never inside
`messages`:

```json
{
  "entities": [{"type": "PERSON", "value": "Ana Ruiz"}],
  "data": {
    "payroll": {
      "fields": {"name": {"action": "mask", "type": "PERSON"},
                 "salary": {"action": "keep"},
                 "national_id": {"action": "drop"}},
      "rows": [{"name": "Ana Ruiz", "salary": 5200, "national_id": "X-000"}]
    }
  }
}
```

Validation before the network call: surface and scope present; type grammar; non-empty values;
case-insensitive dedupe per type and conflict across types; block name grammar; actions in
`mask|keep|drop`; scalar cells; every row field declared; markers reference a declared block;
declared blocks are referenced; no marker inside a cell; no declared value inside a JSON property
name; serialized body within `OPP_MAX_BODY_BYTES`.

## 4. State

None. OPP is memory-only (`128`-byte stream hold-back per field), and BizView keeps no mapping
between requests. A lost request is retried by the reader, never by a second provider path.
