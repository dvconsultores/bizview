import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import type { Change, ReportComparison, ReportView } from "../../api/types";
import { useT } from "../../i18n";
import { csvFileName, downloadCsv, toCsv } from "../../lib/csv";
import {
  csvColumn,
  csvRow,
  formatCell,
  searchSubtotal,
  type DataColumn,
  type DataRow,
  type DataTableModel,
  type DataTableOptions,
  viewDataTable,
} from "../../lib/dataTable";
import { changeTone, formatChange } from "../../lib/numbers";
import type { CrossFilterState } from "./crossFilter";
import { TableCompareSwitch } from "./TableCompareSwitch";
import { TableToolbar } from "./TableToolbar";

const PAGE_SIZE = 50;

function normalize(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function sortValue(model: DataTableModel, rowIndex: number, columnIndex: number): string | number | null {
  return model.rows[rowIndex]?.values[columnIndex] ?? null;
}

/** Feature 067: the rows behind one card, with search, sort, copy, export, shares and totals. */
export function CardDataTable({
  view,
  options,
  currency,
  crossFilter,
  hideExport = false,
  grain,
  comparison,
  tableCompare = true,
  onTableCompareChange,
}: {
  view: ReportView;
  options: DataTableOptions;
  currency: string;
  crossFilter?: CrossFilterState;
  /** A share link without export keeps the table but loses copy and CSV. */
  hideExport?: boolean;
  grain?: "day" | "week" | "month";
  /** Feature 072: the report's active comparison (the payload of a KPI/trend has no dates). */
  comparison?: ReportComparison;
  tableCompare?: boolean;
  onTableCompareChange?: (enabled: boolean) => void;
}) {
  const t = useT();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ column: string; dir: "asc" | "desc" } | null>(null);
  const [page, setPage] = useState(0);
  const [copied, setCopied] = useState(false);

  // Feature 067: this in-memory table is what a KPI or a trend dialog uses; a ranking/table view
  // opens `RemoteDataTable`, which asks the engine for its complete, paged result.
  const model = useMemo(
    () => viewDataTable(
      tableCompare ? view : { ...view, comparison: undefined },
      {
        ...options,
        comparison: tableCompare ? (options.comparison ?? comparison) : undefined,
      },
    ),
    [view, options, comparison, tableCompare],
  );

  useEffect(() => {
    setQuery("");
    setSort(null);
    setPage(0);
    setCopied(false);
  }, [view]);

  const visible = useMemo(() => {
    if (!model) return [];
    const needle = normalize(query.trim());
    const indexed = model.rows
      .map((row, index) => ({ row, index }))
      .filter(({ row }) => {
        if (!needle) return true;
        return row.values.some((value, column) =>
          normalize(formatCell(value, model.columns[column], currency)).includes(needle));
      });
    if (!sort) return indexed;
    const column = model.columns.findIndex((entry) => entry.id === sort.column);
    if (column < 0) return indexed;
    const dir = sort.dir === "asc" ? 1 : -1;
    return [...indexed].sort((a, b) => {
      const av = sortValue(model, a.index, column);
      const bv = sortValue(model, b.index, column);
      if (av === bv) return a.index - b.index;
      if (av === null || av === "") return 1;
      if (bv === null || bv === "") return -1;
      if (typeof av === "number" && typeof bv === "number") return (av - bv) * dir;
      return String(av).localeCompare(String(bv), undefined, { numeric: true }) * dir;
    });
  }, [model, query, sort, currency]);

  if (!model) return null;

  const pageCount = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const current = Math.min(page, pageCount - 1);
  const shown = visible.slice(current * PAGE_SIZE, current * PAGE_SIZE + PAGE_SIZE);
  const matched = visible.map(({ row }) => row);
  // Feature 067: a search adds its own subtotal above the pinned totals row.
  const subtotal = query.trim() ? searchSubtotal(model, matched) : null;
  const truncatedNow = model.truncated;

  const display = (value: string | number | null, column: DataColumn) =>
    formatCell(value, column, currency, grain ?? (view.type === "trend" ? view.grain : "day"));

  const toggleSort = (column: string) =>
    setSort((old) =>
      old?.column === column
        ? old.dir === "asc" ? { column, dir: "desc" } : null
        : { column, dir: "asc" });

  const filteredRows = visible.map(({ row }) => model.columns.map((column, index) => display(row.values[index], column)));
  const headers = model.columns.map((column) => column.label);
  const totalsLine = model.totals
    ? model.columns.map((column, index) => display(model.totals!.values[index], column))
    : [];

  const copy = async () => {
    const lines = [headers, ...filteredRows, ...(model.totals ? [totalsLine] : [])];
    const text = lines.map((line) => line.join("\t")).join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // A browser that blocks the clipboard still has the CSV button.
    }
  };

  const download = () => {
    // Feature 067: shares leave as fractions under `pct_<metric>`, and the totals row is included.
    const columns = model.columns.map(csvColumn);
    const rows = visible.map(({ row }) => csvRow(model, row));
    if (model.totals) rows.push(csvRow(model, model.totals));
    downloadCsv(csvFileName(model.title), toCsv(columns, rows));
  };

  // The totals row is the pinned one; the search subtotal scrolls with the rows above it.
  const cellClasses = (column: DataColumn, index: number, kind: "body" | "subtotal" | "totals") =>
    `border-b border-line px-3 py-2 ${column.align === "right" ? "text-right tabular-nums" : "text-left"} ${index === 0 ? "sticky left-0 z-10 bg-surface" : ""} ${kind === "body" ? "" : "bg-subtle font-semibold text-ink"} ${kind === "totals" ? "sticky bottom-0 z-20" : ""}`;

  const variation = (change: Change | undefined, column: DataColumn) => {
    if (!change) return "—";
    const tone = changeTone(change, column.better ?? "higher");
    const Icon = change.pct === null || tone === "flat" ? Minus
      : change.pct > 0 ? ArrowUpRight : ArrowDownRight;
    return (
      <span className={`inline-flex items-center gap-1 ${
        tone === "good" ? "text-chart-positive" : tone === "bad" ? "text-chart-negative"
          : "text-ink-muted"}`}>
        <Icon className="h-3.5 w-3.5" aria-hidden />
        {formatChange(change)}
      </span>
    );
  };

  const rowCells = (row: DataRow, kind: "body" | "subtotal" | "totals") => {
    const clickable = kind === "body" && !!(row.dimension && row.value && crossFilter?.enabled);
    const on = clickable && (crossFilter?.filters[row.dimension!] ?? []).includes(row.value!);
    return (
      <>
        {model.columns.map((column, index) => {
          const change = kind === "totals"
            ? (column.metricId ? model.totalsChanges?.[column.metricId] : undefined)
            : (column.metricId ? row.changes?.[column.metricId] : undefined);
          return (
            <td key={column.id}
                className={`${cellClasses(column, index, kind)} ${column.kind !== "dimension" && Number(row.values[index]) < 0 ? "text-negative" : ""}`}>
              {index === 0 && clickable ? (
                <button type="button" tabIndex={0}
                        aria-pressed={on}
                        aria-label={`${column.label}: ${display(row.values[index], column)}`}
                        onClick={(event) => { event.stopPropagation(); crossFilter?.toggle(
                          row.dimension!, row.value!, event.ctrlKey || event.metaKey); }}
                        onKeyDown={(event) => {
                          if (event.key !== "Enter" && event.key !== " ") return;
                          event.preventDefault();
                          crossFilter?.toggle(row.dimension!, row.value!, event.ctrlKey || event.metaKey);
                        }}
                        className="min-h-tap w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
                  {display(row.values[index], column)}
                </button>
              ) : column.compare === "variation"
                ? variation(change, column)
                : display(row.values[index], column)}
            </td>
          );
        })}
      </>
    );
  };

  const compareAvailable = view.comparison_available
    ?? (view.type === "kpis" || view.type === "trend" ? comparison : undefined);
  return (
    <div className="flex min-h-0 flex-col gap-3" data-card-data-table="">
      {compareAvailable && onTableCompareChange ? (
        <TableCompareSwitch comparison={compareAvailable} checked={tableCompare}
                            onChange={onTableCompareChange} />
      ) : null}
      <TableToolbar
        query={query}
        onQuery={(value) => { setQuery(value); setPage(0); }}
        count={t.reportParams.dataTable.rows(visible.length)}
        copied={copied}
        onCopy={() => void copy()}
        onDownload={download}
        hideExport={hideExport}
        labels={{
          search: t.reportParams.dataTable.search,
          copy: t.reportParams.dataTable.copy,
          copied: t.reportParams.dataTable.copied,
          download: t.reportParams.downloadCsv,
        }}
      />

      {/* Feature 067: a cut list says so, and says the totals are the whole selection's. */}
      {truncatedNow ? (
        <p className="text-sm text-ink-muted" data-card-data-caption="">
          {t.reportParams.dataTable.truncatedRows(model.rows.length, model.selectionRows)}
        </p>
      ) : null}

      <div className="min-h-0 overflow-auto rounded-lg border border-line" data-card-data-scroll="">
        <table className="w-full border-collapse text-sm">
          <thead className="sticky top-0 z-20 bg-surface">
            <tr>
              {model.columns.map((column) => (
                <th key={column.id} scope="col"
                    className={`whitespace-nowrap border-b border-line px-3 py-2 font-semibold text-ink-2 ${column.align === "right" ? "text-right" : "text-left"} ${column === model.columns[0] ? "sticky left-0 z-30 bg-surface" : ""}`}>
                  <button type="button" onClick={() => toggleSort(column.id)}
                          className="inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
                    {column.label}
                    {sort?.column === column.id
                      ? sort.dir === "asc" ? <ArrowUp className="h-3 w-3" aria-hidden /> : <ArrowDown className="h-3 w-3" aria-hidden />
                      : null}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 ? (
              <tr><td colSpan={model.columns.length} className="px-3 py-6 text-center text-ink-muted">
                {t.reportParams.dataTable.noRows}
              </td></tr>
            ) : shown.map(({ row }) => {
              const clickable = !!(row.dimension && row.value && crossFilter?.enabled);
              const on = clickable && (crossFilter?.filters[row.dimension!] ?? []).includes(row.value!);
              return (
                <tr key={row.id}
                    onClick={(event) => clickable && crossFilter?.toggle(
                      row.dimension!, row.value!, event.ctrlKey || event.metaKey)}
                    className={`odd:bg-subtle/40 ${clickable ? "cursor-pointer hover:bg-subtle" : ""} ${on ? "bg-accent-soft" : ""}`}>
                  {rowCells(row, "body")}
                </tr>
              );
            })}
          </tbody>
          {/* Feature 067: the running total never scrolls away; the totals row is the selection's. */}
          {model.totals || subtotal ? (
            <tfoot className="border-t-2 border-line">
              {subtotal ? (
                <tr data-card-data-subtotal="" className="bg-subtle">
                  {rowCells(subtotal, "subtotal")}
                </tr>
              ) : null}
              {model.totals ? (
                <tr data-card-data-totals="" className="bg-subtle">
                  {rowCells(model.totals, "totals")}
                </tr>
              ) : null}
            </tfoot>
          ) : null}
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span />
        {pageCount > 1 ? (
          <div className="flex items-center gap-2">
            <button type="button" disabled={current === 0} onClick={() => setPage(current - 1)}
                    className="min-h-tap rounded-lg px-2 text-sm font-semibold text-ink-2 hover:bg-subtle disabled:opacity-50">
              {t.layout.previousPage}
            </button>
            <span className="text-sm text-ink-muted">{current + 1} / {pageCount}</span>
            <button type="button" disabled={current >= pageCount - 1} onClick={() => setPage(current + 1)}
                    className="min-h-tap rounded-lg px-2 text-sm font-semibold text-ink-2 hover:bg-subtle disabled:opacity-50">
              {t.layout.nextPage}
            </button>
          </div>
        ) : null}
      </div>

      {model.series ? (
        <section aria-label={t.reportParams.dataTable.chart} className="border-t border-line pt-3">
          <SeriesRows model={model.series} currency={currency} grain={model.series.grain} />
        </section>
      ) : null}
    </div>
  );
}

/** The sparkline's own rows under a KPI: date and value, with the report's formats. */
function SeriesRows({ model, currency, grain }: {
  model: DataTableModel;
  currency: string;
  grain?: "day" | "week" | "month";
}) {
  return (
    <div className="overflow-auto rounded-lg border border-line">
      <table className="w-full border-collapse text-sm">
        <thead className="bg-surface">
          <tr>
            {model.columns.map((column) => (
              <th key={column.id} scope="col"
                  className={`border-b border-line px-3 py-2 font-semibold text-ink-2 ${column.align === "right" ? "text-right" : "text-left"}`}>
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {model.rows.map((row) => (
            <tr key={row.id} className="odd:bg-subtle/40">
              {model.columns.map((column, index) => (
                <td key={column.id}
                    className={`border-b border-line px-3 py-2 ${column.align === "right" ? "text-right tabular-nums" : "text-left"}`}>
                  {formatCell(row.values[index], column, currency, grain)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
