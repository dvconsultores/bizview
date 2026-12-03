# Data model — 068 mobile donut cards and thousands grouping

No persisted entity, table, migration or API payload changes. The feature introduces two
**render-time contracts** measured by tests.

## Card part

A visual region of one card, used by the no-overlap regression check.

| Attribute | Value | Rules |
|---|---|---|
| `data-card` | present, empty value | One per card wrapper (chart, kpi, table, ranking, gauge, share, index, asset, error/no-data card). |
| `data-part` | `header`, `figure`, `legend`, `caption` | Direct or descendant region of exactly one `[data-card]`. A card may omit a part it does not have. |
| box | `getBoundingClientRect()` | Two parts of the same card must not intersect (1 px tolerance); every part must lie inside its card (1 px tolerance). |
| order | DOM order | Below 640 px: header → figure → legend → caption; 640 px+: header → figure (ring left, legend right) → caption. |

Validation rules:

- The ring's box is inside `figure`; the ring is square and its width ≤ the card content width.
- Ring top ≥ header bottom + 12 px (minus 1 px tolerance).
- Legend rows are ≥ 32 px high; the caption starts after the legend's last row.
- A card with no data still keeps its header and minimum-height figure so the layout does not jump.

State transitions: none.

## Formatter result

A pure function of `(value, metric format, currency, locale)`.

| Input | Output (es) | Output (en) |
|---|---|---|
| `1370.52`, currency USD | `1.370,52 USD` | `USD 1,370.52` |
| `5348.25`, currency USD | `5.348,25 USD` | `USD 5,348.25` |
| `999.5`, currency USD | `999,50 USD` | `USD 999.50` |
| `1234`, integer | `1.234` | `1,234` |
| `-1370.52`, currency USD | `−1.370,52 USD` | `−USD 1,370.52` |
| `1234.5`, percent | `1.234,5 %` | `1,234.5%` |
| `1130000`, currency compact | `1,13 M USD` | `USD 1.13M` |

Validation rules:

- Grouping separator appears from 1.000 in every locale, including 1.000–9.999.
- Decimals, currency placement and sign are unchanged by the grouping fix.
- The same outputs come from the frontend formatter (`lib/numbers.ts`) and the backend formatter
  (`app/reports/numbers.py`).
- CSV numeric cells are not passed through this formatter; they stay raw.

State transitions: none.
