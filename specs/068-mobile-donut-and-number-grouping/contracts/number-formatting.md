# Contract — number formatting

**Feature**: 068 · **Consumers**: `frontend/src/lib/numbers.ts`, `backend/app/reports/numbers.py`

## Public frontend API

`frontend/src/lib/numbers.ts` is the only frontend module allowed to construct numeric formatters.
It exposes (existing names kept):

```ts
formatValue(value, format = "number", currency = "USD"): string
formatCompact(value: number): string
formatValueCompact(value, format, currency, precision?): string
formatChange(change): string
formatNumber(value: number, options?: Intl.NumberFormatOptions): string  // new, for StatTile
```

Every call asks for thousands grouping from 1.000. No component imports `Intl.NumberFormat` or
calls `toLocaleString`; `frontend/src/lib/intl.ts` is the only low-level constructor and only
`numbers.ts` imports it.

## Public backend API

`backend/app/reports/numbers.py`:

```python
fmt(value, kind="number", currency="USD") -> str
fmt_change(change: dict | None) -> str
fmt_date(d: str | date) -> str
```

`app/reports/pdf.py` re-exports these names (callers unchanged). The engine, PDF layout, PDF and
email helpers all use them; no second grouping implementation.

## Case table (both sides)

| value | kind | locale | output |
|---|---|---|---|
| 1370.52 | currency USD | es | `1.370,52 USD` |
| 5348.25 | currency USD | es | `5.348,25 USD` |
| 999.5 | currency USD | es | `999,50 USD` |
| 1234 | integer | es | `1.234` |
| -1370.52 | currency USD | es | `−1.370,52 USD` |
| 1370.52 | currency USD | en | `USD 1,370.52` |
| 1234 | integer | en | `1,234` |
| 1130000 | currency compact | es | `1,13 M USD` |

The negative sign may be U+2212 or ASCII `-`; each side keeps the sign its existing formatter
produces. The frontend uses `−` (U+2212) for currency/decimal, matching the customer's evidence; the
backend's existing hyphen is preserved unless the shared case table says otherwise.

## Fallback contract

1. Try `new Intl.NumberFormat(locale, { ...options, useGrouping: "always" })`.
2. If construction throws, construct with `useGrouping: true`.
3. If `"always"` is silently ignored (formatting `1000` produces one digit group), or construction
   threw, regroup the integer parts with the locale's own group separator.
4. Never fall back by replacing the whole locale with `en-US`: currency placement and decimals must
   stay the locale's.

## Gate

`frontend/tests/unit/layout-guards.test.ts` walks `frontend/src/**/*.{ts,tsx}` and fails on:

- `Intl.NumberFormat` outside `src/lib/intl.ts`;
- `.toLocaleString(` anywhere in `src/` for numbers (dates go through `lib/format.ts`);
- `numberFormat(` imports outside `src/lib/numbers.ts`.
