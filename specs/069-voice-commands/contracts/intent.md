# Contract — voice intent, catalogue and validation

## 1. Intent document (closed schema)

```jsonc
{
  "action": "open" | "set" | "filter" | "unfilter" | "clear" | "maximize" | "close" | "table"
          | "next" | "previous",
  "dashboard": "string",            // optional, dashboard code or report id
  "period": "today" | "yesterday" | "last_7_days" | "mtd" | "last_month" | "qtd" | "ytd"
          | "last_12_months" | "custom",
  "from": "YYYY-MM-DD",
  "to": "YYYY-MM-DD",
  "compare": "none" | "previous_period" | "previous_year" | "same_period_previous_year"
           | "custom",
  "compare_from": "YYYY-MM-DD",
  "compare_to": "YYYY-MM-DD",
  "filters": [ { "dimension": "string", "values": ["string"] } ],
  "component": "string"             // optional component id
}
```

Rules enforced by `app/voice/schema.py`:

1. `pydantic` model with `extra="forbid"` — an unknown key is a rejection, never ignored.
2. `from`/`to` are only valid with `period="custom"` and must both be present; `compare_from`/
   `compare_to` only with `compare="custom"` and both present.
3. `from <= to`; a custom period ≤ 1 098 days (the Parámetros limit, `MAX_CUSTOM_DAYS`).
4. `filters` only with `action="filter"`; `action="unfilter"` uses the same `filters` shape with
   either a dimension and no values (remove the dimension) or a dimension and values (remove those
   values).
5. `action="open"` requires `dashboard`; `action="maximize"|"table"|"close"|"next"|"previous"`
   may carry `component` (close ignores it); `action="set"` requires at least one of
   `period`/`compare`.
6. `values` ≤ 50 per dimension and each ≤ 200 characters; at most 8 dimensions per command.
7. Dates are ISO `YYYY-MM-DD` in the installation time zone.

## 2. Server re-validation (never trusts the model)

Before answering, `app/voice/service.py`:

- resolves `dashboard` in the **accessible** catalogue (`dashboards.visible_for` + report access)
  and rejects an unknown/inaccessible one as `refused` with reason `unknown_dashboard`;
- loads the report context (`report_context`) for the current dashboard or the named one;
- checks `period` and `compare` are in the report's `allowed` lists; when a preset is not allowed
  but `custom` is, it converts the preset to its explicit range (the user still gets the dates);
  otherwise `refused` with reason `period_not_allowed` / `compare_not_allowed`;
- checks each `dimension` exists in `definition.dimensions`; unknown → `refused`;
- checks each `component` exists in the layout's components; unknown → `refused`;
- matches every filter value locally (section 4); no match → `refused` with the searched labels;
  several → `ambiguous` with up to 5 choices; nothing is applied;
- rejects any action outside the allow-list, including a model answer such as
  `download`/`email`/`theme`/`create` → `refused` with the standard sentence.

`next`/`previous` are resolved against the layout order sent by the browser (`context.maximized`);
when no card is maximized the server answers `noop` (nothing to move) with a toast.

## 3. Catalogue sent to the model (names only)

```json
{
  "dashboards": [{"id": "ventas-marca", "title": "Ventas por marca"}],
  "report": {
    "id": "ventas-marca",
    "title": "Ventas por marca",
    "periods": ["today", "yesterday", "last_7_days", "mtd", "last_month", "qtd", "ytd",
                "last_12_months", "custom"],
    "comparisons": ["none", "previous_period", "previous_year", "custom"],
    "dimensions": [{"id": "marca", "label": "Marca"}],
    "components": [{"id": "c-marca", "title": "Ventas por marca"}]
  },
  "today": "2026-12-03",
  "timezone": "America/Bogota",
  "locale": "es"
}
```

**Never** in the catalogue: dimension values, metric figures, rows, users, sources, credentials.
The falling-back model is asked to answer with a strict envelope: either
`{"classification":"dashboard_command","intent":{…}}` or `{"classification":"unsupported"}`. The
intent is a candidate only; unknown fields/actions are rejected server-side and an unanchored phrase
never reaches the model.

## 4. Local value matcher

For each `(dimension, spoken value)`:

1. fetch the dimension's distinct filter options through the existing engine path (bounded to 5,000
   per dimension; a substring query narrows the common case), scoped by report access and the
   current period;
2. fold both sides (NFKD, strip combining marks, lowercase, collapse whitespace/punctuation);
3. score: exact = 1.0; token containment = 0.95; else
   `0.7 * SequenceMatcher + 0.2 * phonetic_equal + 0.1 * prefix_bonus`;
   the phonetic key maps b/v, c/s/z, ll/y, silent h, qu→k and removes doubled letters;
4. best ≥ 0.82 is confident; ties within 0.15 go to choices (≤ 5), ordered by score; an exact value
   wins over a longer value that starts with it, while near-homophones still ask;
5. the **dimension** is resolved the same way from the spoken label (or fixed by the phrase); if the
   phrase named a dimension, only that dimension's options are searched; otherwise dimensions are
   searched in report order and the first confident match wins, with cross-dimension ambiguity
   surfaced as choices.

## 5. Parser contract (pure function)

```python
parse(text: str, ctx: ParseContext) -> ParsedIntent | None
```

`ParsedIntent` carries the raw fields plus `confidence` and `evidence` (for tests/logs only). It is
`None` when the phrase is not understood, which triggers the model fallback. Forbidden verbs are not
`None`: they return an intent with `action="refused"`/`reason="forbidden"` before any provider call.
