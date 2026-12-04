# Feature Specification: «Generar estructura con IA» on a messy Google Sheets source

**Feature Branch**: `071-sheets-structure-generation` (implemented on `main`, no branch)

**Created**: 2026-12-04

**Status**: Ready — root cause verified against the live installation before coding

**Input**: Owner report of 2026-12-04 from production (`bi.getbizview.com`, behind Cloudflare).
Source `R2BOX`, kind Google Sheets, connection test passes. The spreadsheet has ~30 tabs; most
tabs have 3–6 header rows with merged cells, repeated column names and amounts stored as text
(`Bs.S5.000,00`, `$470,75`). Pressing **Generar estructura con IA** in Administración → Fuentes →
R2BOX → Estructura gives `403` (step-up, expected), then `502` twice, and the card shows only
«Ocurrió un error inesperado.».

**Builds on**: 052 (the one-button structure generator), 005/061 (Google Sheets connector),
004 (step-up and audit), 059 (mobile first).

---

## Step 0 — root cause (read before changing anything)

The deployment's container stdout is not reachable from the development workspace. The same line
`structure_ai.generate` writes is persisted by `state.record_error` in `ai_status`, and that row
was read from the live installation. The failure was then reproduced twice against the live
origin (bypassing Cloudflare) and once through Cloudflare, with the exact request the button
sends.

### Evidence 1 — the origin's answer (direct `https://…:9443`, bypassing Cloudflare)

```
GENERATE 502 79.421951
content-type: application/json
{"error":{"code":"ai_provider_error",
          "message":"El proveedor de IA devolvió un error; revisa la clave, el saldo y el modelo en Administración → IA.",
          "key":"ai.error.provider_error","params":{},
          "ai":{"code":"provider_error","action":null}}}
```

The generation is **not short**: 79.4 s for 30 tabs + the AI pass.

### Evidence 2 — the same request through Cloudflare

```
GENERATE 502 71.122387
body: error code: 502
```

Cloudflare replaces the origin's JSON body with its own plain-text/JSON gateway page because the
status is `502`. `frontend/src/api/sources.ts::generate()` calls `res.json()`, fails, and falls
back to `t.common.unexpected`: that is the blind card.

### Evidence 3 — the backend line and the persisted copy

`app.structure_ai` logs a `WARNING` when the provider answer cannot be used. The live
`ai_status` row (HTTP `/api/admin/ai`) contains, verbatim:

```
last_error_code:   provider_error
last_error_at:     2026-12-04T19:08:21.333119+01:00
last_error_detail: respuesta no utilizable: JSON inválido:
                   Expecting ',' delimiter: line 252 column 167 (char 12012)
```

The equivalent logger line is:

```
WARNING app.structure_ai: structure generation failed: provider_error
(respuesta no utilizable: JSON inválido: Expecting ',' delimiter: line 252 column 167 (char 12012))
```

An earlier run (17:09) failed the same way with `line 369 column 6 (char 15977)`, and another
with `la respuesta no contiene un objeto JSON`. No worker was killed, no restart appears in the
audit, and no `source_structure_generated` event exists for `R2BOX`: the request reached the
application.

### Cause

**C (the AI step fails).** All 30 worksheets share the schema `sheets`, so `chunks()` packs every
tab into a single provider call. The model's single JSON document is long enough to come back
truncated/malformed; the one repair round repeats the same oversized request, fails again, and
`generate()` raises `ApiError(502, "ai_provider_error", …)`.

**A (the body is lost).** Because the honest product code is `502`, Cloudflare treats it as an
origin gateway failure, replaces the JSON with `error code: 502`, and the frontend's `res.json()`
throws. The provider message never reaches the card.

**C2 (a second, independent failure found while fixing C).**
`cli/bizview_cli/schemas/structure.schema.json` listed only `postgresql`, `rest`, `supabase` and `soap` in `kind`. A Google
Sheets pack is `kind: "sheets"`, so even an answer with valid JSON would be rejected by
`validate_enriched` as `kind: 'sheets' is not one of [...]` and answered with `ai_provider_error`.
The schema now carries every kind the connector registry offers. This is why acceptance 4 could
never have passed with only a batching change.

**B (one long HTTP request) is also real.** The run takes 71–79 s. It depends on a single HTTP
request surviving the whole scan + up to six provider calls, which is exactly the shape a proxy or
a worker restart breaks. Section 4 therefore applies.

The fix is **not** a bigger token ceiling: the ceiling is 150 000 tokens per run, and the failure
is the size of one answer, not the run budget.

---

## Requirements

### FR-1 — no product status that gateways rewrite

Every handled failure under `/api/sources` answers a status other than `502`/`504`:

| Failure | Status | Code |
|---|---|---|
| source unreachable / credential refused | `424` | `source_error` |
| AI provider failure | `424` | `ai_<provider-code>` |
| AI answer rejected (empty or invalid pack) | `424` | `ai_provider_error` |
| timeout we enforce (AI or source) | `408` | `ai_timeout` / `source_timeout` |
| AI not configured | `409` | `ai_not_configured` |
| run token ceiling at 0 / source over ceiling | `429` | `ai_structure_ceiling` |

The same rule applies to the structure download, the pack read, the sample run and the `describe`
routes, and to every `ApiError(502`/`504` in the backend.

### FR-2 — the generator's fetch explains non-JSON answers

`frontend/src/api/sources.ts::generate()` behaves like the shared client for status `>= 500` and
adds a gateway message for `502`/`503`/`504` with no JSON body:

> El servidor tardó demasiado o se reinició mientras generaba la estructura. Inténtalo de nuevo;
> si se repite, reduce las pestañas de la hoja.

A network error uses the existing connection message. The card always offers **Reintentar**.

### FR-3 — the Estructura card shows the cause and one action

| Code | Spanish message | Action |
|---|---|---|
| `ai_not_configured` | La IA no está configurada en esta instalación. | Ir a Administración → IA |
| `ai_structure_ceiling` | Esta fuente supera el límite de tokens para generar la estructura. | Muestra el límite; sugiere menos pestañas |
| `ai_timeout` | La IA tardó demasiado en responder. | Reintentar |
| `ai_provider_error` + `extra.ai.dropped` | La IA no devolvió ninguna tabla válida para esta fuente. | Lista desplegable de descartes + Reintentar |
| `ai_provider_error` + `extra.ai.problems` | La IA devolvió una estructura que no pasa la verificación. | Lista desplegable de problemas + Reintentar |
| `source_error` | No se pudo leer la fuente: «mensaje seguro». | Ir a la pestaña Conexión |

`extra.ai.dropped` and `extra.ai.problems` are rendered, never dropped. The generic
«Ocurrió un error inesperado.» never appears for a handled failure.

### FR-4 — generation survives a long run

`POST …/structure/generate` returns `202 {job, status}` immediately. A durable
`source_structure_job` row is processed by the integration worker. `GET …/structure/generate/{job}`
returns `queued | running | done | failed`; on `failed` it carries the same error envelope as
FR-1/FR-3; on `done` it carries the pack, usage, previous pack and markdown. The frontend polls
every 2 s and cancels with `POST …/structure/generate/{job}/cancel`. Only one active job per
source; a second click returns the running job. Step-up, the audit event
`source_structure_generated` and its counts-only detail are unchanged.

### FR-5 — many messy Google Sheets tabs work

- **Scan budget**: per tab, read the configured header row and `Filas para inferir tipos` rows;
  respect `Peticiones simultáneas`; apply `Tiempo máximo` to each tab request, not to the scan.
  One slow or broken tab is listed with its error and does not fail the scan.
- **Headers are data**: empty, repeated or merged header cells are named deterministically
  (`columna_1`, `nombre`, `nombre_2`) and the tab gets the note
  «Encabezados vacíos o repetidos en la fila N». The notes are visible in Estructura **before**
  generating.
- **Empty tabs** are listed as empty and left out of the AI request.
- **Size**: the AI request is split by tab (batches) and merged. `ai_structure_ceiling` is raised
  only when a single tab alone exceeds the ceiling.
- **Text amounts**: a column whose samples all look like currency text is typed `text` with the
  hint `parece_monto` (structure only). Cell values never leave the installation: the AI receives
  names, types and hints, never values.

---

## Acceptance

1. With the R2BOX spreadsheet, the button either produces a pack or shows a specific Spanish
   message with an action; never the generic text for a handled failure.
2. No handled failure returns `502` or `504` under `/api/sources`.
3. Behind Cloudflare, a forced provider failure shows the provider message in the card.
4. A spreadsheet with 30 tabs, one empty tab and one tab with repeated header names generates a
   pack, and Estructura lists the two tab notes.
5. A generation that takes ~3 minutes completes and can be cancelled.
6. The card and its error list fit a 360 px screen with no horizontal scroll.
7. This spec carries the root cause and the log line (secrets redacted): see Step 0.
8. Backend and frontend tests are updated; the guide pages
   `otros-tipos-de-fuente.md` (es and en) gain the «Hojas con varias filas de encabezado» note.

## Do not

- Do not send cell values, the service-account JSON or any credential to the provider or the logs.
- Do not raise the token ceiling as the fix.
- Do not create a branch.
