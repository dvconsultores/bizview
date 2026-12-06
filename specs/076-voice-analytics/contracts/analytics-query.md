# Contract — analytics query and answer

## 1. Closed query document

The deterministic parser and the model fallback both produce a candidate query. The server
validates it against the current report definition and the user's access; the model is never
trusted.

```jsonc
{
  "kind": "total | average | ranking | comparison | trend | summary | recommendation",
  "metric": "declared metric id",
  "dimension": "declared dimension id | null",
  "direction": "top | bottom",
  "limit": 5,
  "period": "today | yesterday | last_7_days | mtd | last_month | qtd | ytd |
             last_12_months | custom | null",
  "from": "YYYY-MM-DD | null",
  "to": "YYYY-MM-DD | null",
  "compare": "none | previous_period | previous_year | custom | null",
  "compare_from": "YYYY-MM-DD | null",
  "compare_to": "YYYY-MM-DD | null",
  "filters": [{"dimension": "declared dimension id", "values": ["..."]}]
}
```

Rules enforced by `app/analytics/schema.py`:

1. `kind` is closed; there is no analytics `action`, no download/email/theme/authoring and no
   `forecast`/`cause` in the MVP.
2. `metric` is required for total/average/ranking/comparison/trend/recommendation and optional only
   for summary.
3. `dimension` is required for ranking, optional for average/recommendation, and absent otherwise.
4. `direction` only applies to ranking; `limit` only applies to ranking and is 1..10, default 5.
5. `from`/`to` only with `period="custom"`; both required; `from <= to`; at most 1 098 days.
6. `compare_from`/`compare_to` only with `compare="custom"`; both required; `from <= to`.
7. `filters` ≤ 8 dimensions, ≤ 50 values per dimension, each ≤ 200 characters.
8. In the MVP, the query's period/compare/filters must equal the server-validated current
   selection; a mismatch is a clarification/refusal (`scope_mismatch`), never a silent override.
9. Unknown fields, ids, periods or combinations are rejected with a machine reason.
10. The model's output is only a candidate; the server recomputes every fact from the engine.

## 2. Query resolution

`app/analytics/service.py`:

1. loads the access-checked report with `reports_api.report_context`;
2. parses the browser's `selection` with `engine.selection`; invalid input is `422`;
3. checks metric exists in `ctx.definition.metrics`;
4. checks dimension exists in `ctx.definition.dimensions`;
5. checks period/compare are in the report's allowed lists (the engine already does; the analytics
   layer repeats the check for a clear refusal);
6. checks filters use declared dimensions and the current selection values;
7. rejects more than 10 ranking rows, more than 5000 grouping values, or a query outside the current
   scope.

No analytics service may build SQL text. It calls `engine.aggregate` and existing public engine
helpers only. A new parameterised engine helper is allowed only if it uses declared metric/dimension
ids internally and cannot accept SQL.

## 3. Calculation contract

| Kind | Result |
|---|---|
| `total` | one fact: metric aggregate over the current range |
| `comparison` | one fact: current, previous, change pct/new; requires a selected comparison; absent → clarification/refusal `no_comparison` |
| `ranking` | `items`: dimension key/label, value, share, previous/change when available; ordered top/bottom; limit |
| `average` | one fact + `method`: `mean_by_dimension` or `mean_by_bucket` |
| `trend` | points at the selection grain; first/last/min/max; at least 2 buckets |
| `summary` | up to 3 metric facts with current/previous/change |
| `recommendation` | one deterministic rule with `code`, `label`, `evidence` |

A null metric is `null`, never `0`. An empty filtered selection is `answered` with
`caveats: ["no_data"]`, not an invented value. A partial current range carries
`caveats: ["partial_period"]`. A missing comparison carries `caveats: ["no_comparison"]`. A direct
report row cap carries `caveats: ["truncated"]`.

## 4. Closed answer shape

```jsonc
{
  "status": "answered | clarification | refused | error",
  "kind": "total | average | ranking | comparison | trend | summary | recommendation",
  "engine": "parser | model | none",
  "scope": {
    "report": {"id": "...", "title": "..."},
    "selection": {"period": "...", "current": {"from": "...", "to": "..."},
                  "compare": "...", "previous": {"from": "...", "to": "..."},
                  "partial": false, "grain": "day"},
    "filters": [{"dimension": "...", "label": "...", "values": ["..."]}],
    "metric": {"id": "...", "label": "...", "format": "...", "better": "..."} | null,
    "dimension": {"id": "...", "label": "..."} | null,
    "data_version": "...", "updated_at": "..."
  },
  "headline": "...",
  "facts": [{
    "metric": "...", "label": "...", "format": "...", "better": "...",
    "value": 0, "previous": null, "change_pct": null, "change_new": false,
    "dimension": null, "key": null, "share": null
  }],
  "method": "aggregate | mean_by_dimension | mean_by_bucket",
  "recommendation": {"code": "...", "label": "...", "evidence": {}} | null,
  "caveats": ["partial_period", "no_comparison", "empty_result", "truncated"],
  "choices": [{"id": "metric:ventas", "kind": "metric", "label": "Ventas", "value": "ventas"}],
  "message": "...",
  "data_version": "...",
  "duration_ms": 0,
  "remaining": {"questions": 0, "month": "YYYY-MM-01"}
}
```

`headline`, fact labels, `message` and choices are server-localized (`es`/`en`). The model never
writes any of them. `facts` are aggregates and dimension labels already visible in the report; no
raw row, source record or user identity is included.

## 5. Clarification and refusal

- **Clarification** (`status="clarification"`): `choices` has 1–3 items, no `facts`; `message` asks
  which metric/dimension/period. A choice sends `choice_id` plus the original question/scope to the
  JSON ask route; the server validates the choice against the catalogue and recomputes.
- **Refusal** (`status="refused"`): no facts; one of `unsupported`, `scope_mismatch`,
  `no_data` (when no answer is possible), `out_of_scope`, `inaccessible`, `not_supported`
  (forecast/cause), `mixed_request`. A refused request never applies anything.
- **Error** (`status="error"`): no partial answer; `message` is localized; code is stable.
- **No answer** may contain a fabricated value, a model sentence or a row.

## 6. Model envelope (fallback only)

```json
{"classification": "analytics_question",
 "query": {"kind": "...", "metric": "...", "dimension": "...", "direction": "...",
           "limit": 5, "period": "...", "compare": "...", "filters": []}}
```

or exactly:

```json
{"classification": "unsupported"}
```

The prompt contains the question and the names-only catalogue; it does not contain figures, rows,
dimension values, identities or credentials. Any other classification, extra field, unknown id,
invalid limit or malformed JSON is rejected. A prompt-injection attempt cannot add tools or free
text because the parser accepts only the envelope and the server revalidates.
