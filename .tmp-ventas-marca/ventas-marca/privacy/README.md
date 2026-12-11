# Privacy mapping — Ventas por marca

Generated from the project, integration, dataset, SQL query, report, and report specification.

## Policy summary

- Mask: company, brand, product, customer, seller, report titles, ranking values, filters, and combined customer/seller dimensions.
- Keep: dates, transaction type, quantities, prices, totals, approved aggregate values, metric labels, view labels, and field names.
- Drop: row identifiers, document identifiers, costs, credentials, connection details, raw SQL, hidden rows, and hidden views.

## Review before enabling AI

The following fields are marked `keep` provisionally and should be confirmed by the project owner because they may be commercially sensitive:

- `precio`
- `exento`
- `imponible`
- `subtotal`
- `iva`
- `total`
- structure field names

This file does not contain production row values or credentials. OPP mappings remain request-scoped; this file defines the policy, not the values sent to OPP.
