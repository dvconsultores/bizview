# Privacy mapping — R2BOX

Generated from the project, integration, dataset, request, report, and approved report specification.

## Policy summary

- Keep: dates, movement type, currency, approved financial aggregates, metrics, percentages, and counts.
- Mask: categories, free-text movement descriptions, report titles, ranking values, and filter values.
- Drop: generated movement identifiers, credentials, connection details, raw SQL, hidden rows/views, URLs, and tokens.

## Important review

This report contains financial information. The following fields are provisionally kept because they are required for the report’s financial analysis, but the project owner should confirm that they may be sent to the configured AI provider after OPP masking:

- `monto`
- `tasa`
- `monto_usd`
- financial metrics and percentages

Descriptions are masked by default because free text may contain names, contacts, account details, or other sensitive information.

This file contains no production values or credentials. OPP values remain request-scoped and are declared only when an AI request is made.
