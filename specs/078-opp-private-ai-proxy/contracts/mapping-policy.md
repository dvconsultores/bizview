# Contract — mapping policy (`x-opp` and `privacy/mapping.json`)

## Entities

```json
{"type": "PERSON", "value": "Ana Ruiz"}
```

- `type`: `^[A-Z][A-Z0-9_]{0,31}$`. BizView derives it from the field name through the product's
  personal-data heuristic: `EMAIL`, `PHONE`, `DOCUMENT_ID`, `PERSON`, `CHAT_ID`, `PAYMENT`,
  `BIRTH_DATE`, `PAYLOAD`, else `VALUE`; fixed slots use `REPORT`, `SOURCE`, `NOTES`, `TABLE`,
  `FIELD`, `QUESTION`, `ANALYSIS`.
- `value`: non-empty, ≤ 2000 characters. Empty/whitespace values are skipped, never declared.
- Same value + same type = one entity (case-insensitive). Same value + different types = refused
  (`conflicting_entity`).
- A declared value that occurs inside a JSON property name of the body is refused locally
  (`value_in_property_name`); OPP would answer `masking_failed` and forward nothing.

## Data blocks (client capability; no surface sends one today)

```json
{"name": {"fields": {"field": {"action": "mask", "type": "PERSON"}},
          "rows": [{"field": "Ana Ruiz"}]}}
```

- Block name `^[A-Za-z0-9_-]{1,64}$`; flat scalar rows; every row field declared.
- Actions `mask` (optional type), `keep`, `drop`.
- Markers `{{opp:data:NAME}}` only in strings; a marker in a cell is refused; a declared block that
  no marker references is refused; a marker that names no block is refused.

## The string `x-opp`

`{"entities": [...], "data": {...}}`, only the keys that have content, merged at the root of the
chat body. Size is checked first against `OPP_MAX_BODY_BYTES` (default 1 048 576).

## `privacy/mapping.json`

Project data, versioned with the applied workspace version. Schema and defaults:
[`data-model.md`](../data-model.md). Rules enforced by `app/ai/privacy.py::parse_mapping`:

- `version` must be `1`;
- surfaces restricted to `analysis`, `query`, `structure`; slots restricted to the fixed vocabulary
  of each surface;
- slot `action` is `mask` or `keep`; slot `type` only with `mask`, matching the entity grammar;
- unknown surface, slot, action or type refuses the request.

## Defaults (the safe direction)

| Surface | Slot | Default |
|---|---|---|
| analysis | `report_title` | mask `REPORT` |
| analysis | `ranking_keys` | mask (type from the dimension) |
| analysis | `table_dimension_cells` | mask (type from the column) |
| analysis | `filter_values` | mask (type from the dimension) |
| analysis | `metric_labels`, `view_labels` | keep |
| analysis | `question`, `previous_analysis` | keep (residual risk) |
| query | `report_title` | mask `REPORT` |
| query | `labels` | keep |
| structure | `source_name` | mask `SOURCE` |
| structure | `enum_values` | mask `VALUE` |
| structure | `notes`, `table_names`, `field_names` | keep |

A skeleton can only relax to `keep`. It cannot turn a mask into `drop` (a data-block action) or
invent a slot.

## What BizView cannot mask

Free text typed by a reader, an earlier answer's prose, amounts/dates (OPP keeps figures by design)
and anything the product never sees. Declaring a whole free-text field is possible per project
(`question`/`previous_analysis` → `mask`) at the cost of the model losing that text.
