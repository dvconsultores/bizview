# See a chart's data

## What it is for

Read the exact figures behind a card — a bar, a slice, a trend or a KPI — without hovering mark by
mark or downloading the CSV.

## Who can use it

Anyone who can see the report. The table shows the same data the card already draws; it grants no
new permissions.

## How to

1. Open a report and find the card you want.
2. Press **View as table** in the **⋯** menu or the table icon beside **Enlarge**. You can also
   double-click the card or press `T` while the card is focused.
3. The table shows the rows the chart draws, with the same labels and formats.
4. The table shows, for every addable metric of the view, its value and its **share** (`% Units`,
   `% Net sales`), divided by the filtered period's total — the same denominator the chart uses — and
   never by the rows on screen. When a comparison runs, `Previous` and `Change` join the row.
5. At the bottom a pinned **Total** row prints the grand total of each metric and `100 %` in every
   share column. When the list is cut, the caption above the table reads
   `Mostrando 25 de 143 · los totales incluyen todas las filas`; **View all rows** completes it and the
   totals do not change.
6. Search for a value, press a header to sort (share columns included), use **Copy** to take the
   table or **Download CSV** to save it. An active search adds **Search subtotal** above the total,
   and the CSV writes shares as numbers (`0.073`) in `pct_…` columns.
7. In a maximized card the **Chart | Table** switch moves between the drawing and the data.

## Options

- `?tabla=<card id>` opens the table directly and can be shared.
- **View all rows** appears when the ranking or table was cut; it asks for the rest up to 1,000 rows,
  in pages of 50.
- Pressing a ranking or table row filters the dashboard just like pressing the mark.
- A report or a card can hide these entry points; if the icon is missing, the author turned it off.
- The report can turn the share columns off (the totals row stays) with
  `interactions.data_table_shares: false`; that is the author's decision, not a screen setting.
- A calculated metric (ticket promedio, a ratio) has no share column: its total is recomputed from
  the totals, or shows `—` when it cannot be derived.

## Common problems

- The table icon is missing: the card has no data or the author disabled **View as table**.
- The table does not show every row: use **View all rows** when the view was cut; the total and the
  shares always cover the whole period.
- A share column is missing: the metric is a formula (not addable) or the author turned shares off.
- Copy does nothing: the browser may block the clipboard; the CSV still works.

## Related

- Click to filter
- View a report
