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
5. The table carries every row of the view for the period and filters, not only the ones the chart
   draws: the counter says how many («307 filas») and it pages 50 at a time. Search and sort run over
   every row, including the ones on other pages.
6. At the bottom a pinned **Total** row prints the grand total of each metric and `100 %` in every
   share column.
7. Search for a value, press a header to sort (share columns included), use **Copy** to take the
   table or **Download CSV** to save it. An active search adds **Search subtotal** above the total,
   and the CSV writes shares as numbers (`0.073`) in `pct_…` columns; copy and CSV carry every row,
   not just the page.
8. In a maximized card the **Chart | Table** switch moves between the drawing and the data.

With a comparison on, the table also shows the **previous period** for every metric: the header
says what it compares with (`Units (Oct 2026)`), the difference `Δ` and the variation `Δ %`, and the
rows are the union of both periods — a product sold only in October appears with `0` and `−100 %`.
A switch in the header, **Compare with previous period**, turns it off and is remembered for your
account. On a phone you pick one metric and `Δ` plus the shares open with a row tap.

## Options

- `?tabla=<card id>` opens the table directly and can be shared.
- The table does not depend on the `limit` the author gave the chart: it always asks for the complete
  result, in pages of 50 rows.
- The table follows the active filters (the Filtros sheet, the period and clicks on other cards): its
  header shows their chips and the rows and totals are that selection's. Pressing a row filters the
  dashboard like pressing a mark, and the table updates without closing; the card you clicked keeps
  every one of its values with the chosen ones marked.
- Pressing a ranking or table row filters the dashboard just like pressing the mark.
- A report or a card can hide these entry points; if the icon is missing, the author turned it off.
- The report can turn the share columns off (the totals row stays) with
  `interactions.data_table_shares: false`; that is the author's decision, not a screen setting.
- A calculated metric (ticket promedio, a ratio) has no share column: its total is recomputed from
  the totals, or shows `—` when it cannot be derived.

## Common problems

- The table icon is missing: the card has no data or the author disabled **View as table**.
- In a pie or donut the negative categories (returns) are not drawn or listed. The card caption says
  `Includes net returns of …; see the table`: press it to open the table ascending, so they come
  first. If the author set `negatives: list`, up to five are listed plus «y N más».
- The total and the shares always cover the whole period, even on page 2.
- A share column is missing: the metric is a formula (not addable) or the author turned shares off.
- Copy does nothing: the browser may block the clipboard; the CSV still works.

## Related

- Click to filter
- View a report
