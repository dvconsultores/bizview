import { useEffect, useMemo, useState } from "react";
import type { ReportImageSet, ReportView, SortDirection } from "../../api/types";
import { csvFileName, downloadCsv, toCsv, viewCsvTable } from "../../lib/csv";
import { formatValue } from "../../lib/numbers";
import { Card } from "../Card";
import { Button } from "../Button";
import { CardMenu } from "./CardMenu";
import { CardActionsSlot, useCardActions } from "./CardActions";
import { useT } from "../../i18n";
import { localized } from "../../lib/labels";
import { ReportImage, imageColumn } from "./ReportImage";
import { markState, type CrossFilterState } from "./crossFilter";

type Table = Extract<ReportView, { type: "table" }>;

/** Feature 065: the synthetic id of the share column that follows an additive metric. */
export const SHARE_PREFIX = "__share_";

/** A column as the table draws it: the view's own, or one of the share columns. */
interface ShownColumn {
  id: string;
  label: string;
  label_en?: string;
  kind: "dimension" | "metric";
  format?: Table["columns"][number]["format"];
  /** The additive metric this share column divides by. */
  shareOf?: string;
  additive?: boolean;
}

interface DataTableProps {
  view: Table;
  currency: string;
  csvFileBase?: string;
  /** Layout attributes (feature 026, data-model §3): the declared title, an ordered subset of the
   * emitted columns, the engine's totals as a last row, a client-side sort and page size. */
  title?: string;
  columns?: string[];
  totals?: boolean;
  /** Feature 065: a `%` column after each additive metric. */
  shares?: boolean;
  sort?: { by: string; dir: SortDirection };
  pageSize?: number;
  /** Feature 044: draw the image of `set` in the cell of `column` (the column the set is keyed by). */
  image?: { set: ReportImageSet; column: string };
  /** Feature 056: the card is in a layout cell that can be opened full screen. */
  onMaximize?: () => void;
  /** Feature 056b: the dialog shows the title, so the card drops its heading and its menu. */
  maximized?: boolean;
  /** Feature 063: a dimension cell filters its dimension. */
  crossFilter?: CrossFilterState;
  /** Feature 064: open the rows as a table. */
  onViewAsTable?: () => void;
}

/** A cached-URL set's picture for one row: the column the set declares, never the key. */
function valueOf(row: Record<string, unknown>, set: ReportImageSet): unknown {
  const column = imageColumn(set);
  return column ? row[column] : undefined;
}

/** The declared order wins, unknown ids are dropped and a column is never repeated. */
function pickColumns<T extends { id: string }>(emitted: T[], wanted?: string[]): T[] {
  if (!wanted || wanted.length === 0) return emitted;
  const picked: T[] = [];
  for (const id of wanted) {
    const column = emitted.find((entry) => entry.id === id);
    if (column && !picked.includes(column)) picked.push(column);
  }
  return picked.length > 0 ? picked : emitted;
}

/** Feature 065: insert a `%` column after each additive metric. */
function withShares(columns: ShownColumn[], shares: boolean, shareLabel: (label: string) => string): ShownColumn[] {
  if (!shares) return columns;
  const out: ShownColumn[] = [];
  for (const column of columns) {
    out.push(column);
    if (column.kind === "metric" && column.additive) {
      out.push({
        id: `${SHARE_PREFIX}${column.id}`,
        label: shareLabel(column.label),
        kind: "metric",
        format: "percent",
        shareOf: column.id,
      });
    }
  }
  return out;
}

function shareOf(value: number | null | undefined, total: number | null | undefined): number | null {
  if (value === null || value === undefined || total === null || total === undefined || total === 0) {
    return null;
  }
  return (value / total) * 100;
}

/** The comparable value of a cell, including the share columns (feature 065). */
function cellValue(row: Table["rows"][number], column: ShownColumn,
                   totals: Record<string, number | null> | undefined): string | number | null {
  if (column.shareOf) {
    const raw = row[column.shareOf];
    return shareOf(typeof raw === "number" ? raw : null, totals?.[column.shareOf]);
  }
  return row[column.id] ?? null;
}

function comparable(value: string | number | null): string | number {
  return value === null ? "" : value;
}

function sortRows(rows: Table["rows"], sort: { by: string; dir: SortDirection }, column: ShownColumn,
                  totals: Record<string, number | null> | undefined): Table["rows"] {
  const direction = sort.dir === "asc" ? 1 : -1;
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => {
      const left = comparable(cellValue(a.row, column, totals));
      const right = comparable(cellValue(b.row, column, totals));
      if (left === right) return a.index - b.index;
      if (left === "") return 1;
      if (right === "") return -1;
      if (typeof left === "number" && typeof right === "number") return (left - right) * direction;
      return String(left).localeCompare(String(right)) * direction;
    })
    .map((entry) => entry.row);
}

export function DataTable({
  view,
  currency,
  csvFileBase,
  title,
  columns,
  totals = false,
  shares = false,
  sort,
  pageSize,
  image,
  onMaximize,
  maximized = false,
  crossFilter, onViewAsTable }: DataTableProps) {
  const t = useT();
  // Convergence of 056/064: the card header renders the shared compact toolbar when the report
  // surface provides one; a standalone table keeps its own ⋯ menu.
  const actions = useCardActions();
  const [page, setPage] = useState(0);
  // Feature 065: every header sorts; `sort:` is only the initial order.
  const [order, setOrder] = useState<{ by: string; dir: SortDirection } | null>(sort ?? null);
  const heading = title ?? localized(view, "title") ?? t.reportParams.detailTitle;
  const shareLabel = t.layout.shareOf;

  useEffect(() => {
    setOrder(sort ?? null);
  }, [sort?.by, sort?.dir, view]);

  const shown = useMemo(() => {
    const picked = pickColumns(view.columns, columns);
    return withShares(picked, shares, shareLabel);
  }, [view.columns, columns, shares, shareLabel]);
  const sortedColumn = order ? shown.find((column) => column.id === order.by) : undefined;
  const rows = useMemo(
    () => (order && sortedColumn
      ? sortRows(view.rows, order, sortedColumn, view.total)
      : view.rows),
    [view.rows, view.total, order, sortedColumn],
  );

  const footerTotals = totals ? view.totals : undefined;
  // The label sits in the first real category column; with metric-only columns it shares the first
  // cell with that metric's figure, so a total is never hidden.
  const labelIndex = Math.max(0, shown.findIndex((column) => column.kind === "dimension"));
  const pages = pageSize && pageSize > 0 ? Math.max(1, Math.ceil(rows.length / pageSize)) : 1;
  const current = Math.min(page, pages - 1);
  const visible =
    pageSize && pageSize > 0 ? rows.slice(current * pageSize, current * pageSize + pageSize) : rows;

  function toggleSort(column: string) {
    setPage(0);
    setOrder((previous) => {
      if (!previous || previous.by !== column) return { by: column, dir: "asc" };
      return previous.dir === "asc" ? { by: column, dir: "desc" } : null;
    });
  }

  function rawCell(row: Table["rows"][number], column: ShownColumn): string | number | null {
    return cellValue(row, column, view.total);
  }

  function handleDownloadCsv() {
    const exported = viewCsvTable(view);
    if (!exported) return;
    // The CSV stays the whole table, in the declared column order and sort, not just the page.
    const table =
      shares || columns || order
        ? {
            title: exported.title,
            columns: shown.map((column) => ({ id: column.id, label: localized(column, "label") })),
            rows: rows.map((row) =>
              Object.fromEntries(shown.map((column) => [column.id, rawCell(row, column)])),
            ),
          }
        : exported;
    const filename = csvFileBase ? csvFileName(`${csvFileBase}-${exported.title}`) : csvFileName(exported.title);
    downloadCsv(filename, toCsv(table.columns, table.rows));
  }

  return (
    <Card className={maximized ? "flex h-full min-h-0 flex-col border-0 p-0 shadow-none" : undefined}
          data-card="" data-maximized={maximized ? "" : undefined}>
      {maximized ? null : (
        <div className="flex items-start justify-between gap-2 px-5 pt-5 pb-3">
          <h2 className="min-w-0 text-card-title font-semibold text-ink [overflow-wrap:anywhere]" data-part="header">{heading}</h2>
          {/* Feature 056/064 convergence: one compact toolbar, the same one every card header uses. */}
          {actions ? <CardActionsSlot />
            : view.rows.length > 0
              ? <CardMenu title={heading} onDownloadCsv={handleDownloadCsv} onMaximize={onMaximize} onViewAsTable={onViewAsTable} />
              : null}
        </div>
      )}
      {/* Wide tables scroll inside the card, never the page. */}
      <div className="max-w-full overflow-x-auto rounded-b-card" tabIndex={0} role="region"
           aria-label={heading} data-part="figure">
        <table className="min-w-full text-left text-sm">
          <thead>
            <tr className="bg-subtle text-xs font-semibold text-ink-muted">
              {shown.map((c) => (
                <th
                  key={c.id}
                  scope="col"
                  aria-sort={order && order.by === c.id ? (order.dir === "asc" ? "ascending" : "descending") : "none"}
                  className={`whitespace-nowrap px-4 py-3 ${c.kind === "metric" ? "text-right" : ""}`}
                >
                  <button
                    type="button"
                    onClick={() => toggleSort(c.id)}
                    aria-label={t.layout.sortBy(localized(c, "label"))}
                    className="inline-flex items-center gap-1 rounded text-left uppercase tracking-wide hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                  >
                    {localized(c, "label")}
                    {order && order.by === c.id ? (
                      <svg aria-hidden viewBox="0 0 8 6" className="h-1.5 w-2 fill-current">
                        <path d={order.dir === "asc" ? "M4 0 8 6H0z" : "M0 0h8L4 6z"} />
                      </svg>
                    ) : null}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line tabular-nums">
            {visible.map((r, i) => (
              <tr key={i} className="transition-colors hover:bg-subtle">
                {shown.map((c, idx) => {
                  const raw = r[c.id];
                  const filterValue = r[`__key_${c.id}`] ?? raw;
                  const mark = c.kind === "dimension"
                    ? markState(crossFilter, c.id, filterValue === null || filterValue === undefined ? null : String(filterValue))
                    : null;
                  const dimmed = c.kind === "dimension" && (crossFilter?.filters[c.id] ?? []).length > 0
                    && mark !== null && !mark.selected;
                  const content = image && c.id === image.column ? (
                    <span className="flex items-center gap-2">
                      <ReportImage set={image.set} name={r[c.id]} size={20}
                                   value={valueOf(r, image.set)} />
                      {r[c.id] ?? "—"}
                    </span>
                  ) : c.shareOf ? (
                    formatValue(cellValue(r, c, view.total), "percent")
                  ) : c.kind === "metric" ? (
                    formatValue(r[c.id] as number | null, c.format, currency)
                  ) : (
                    (r[c.id] ?? "—")
                  );
                  return (
                    <td
                      key={c.id}
                      className={`px-4 py-3 ${c.kind === "metric" ? "whitespace-nowrap text-right" : ""} ${
                        idx === 0 ? "font-semibold text-ink" : "text-ink-2"
                      } ${dimmed ? "opacity-60" : ""}`}
                    >
                      {mark ? (
                        <button
                          type="button"
                          aria-pressed={mark.selected}
                          aria-label={`${localized(c, "label")}: ${raw}`}
                          onClick={(event) => crossFilter?.toggle(c.id, mark.value, event.ctrlKey || event.metaKey)}
                          className="min-h-8 cursor-pointer rounded-lg px-1 -mx-1 text-left hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                        >
                          {content}
                        </button>
                      ) : content}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
          {/* The totals row prints the engine's figures; it never adds up the rendered rows. */}
          {footerTotals ? (
            <tfoot className="border-t border-line bg-subtle font-semibold">
              <tr>
                {shown.map((c, idx) => (
                  <td
                    key={c.id}
                    className={`px-4 py-3 ${c.kind === "metric" ? "whitespace-nowrap text-right" : ""} ${
                      idx === 0 ? "text-ink" : "text-ink-2"
                    }`}
                  >
                    {c.shareOf ? (
                      // Feature 065: the share columns total 100 %.
                      formatValue(view.total?.[c.shareOf] ? 100 : null, "percent")
                    ) : idx === labelIndex
                      ? c.kind === "metric"
                        ? `${t.layout.totals} · ${formatValue(footerTotals?.[c.id] ?? null, c.format, currency)}`
                        : t.layout.totals
                      : c.kind === "metric"
                        ? formatValue(footerTotals?.[c.id] ?? null, c.format, currency)
                        : ""}
                  </td>
                ))}
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
      {pages > 1 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3">
          <Button variant="secondary" size="sm" disabled={current <= 0} onClick={() => setPage(current - 1)}>
            {t.layout.previousPage}
          </Button>
          <p role="status" className="text-xs text-ink-muted">
            {t.layout.page(current + 1, pages)}
          </p>
          <Button variant="secondary" size="sm" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>
            {t.layout.nextPage}
          </Button>
        </div>
      ) : null}
    </Card>
  );
}
