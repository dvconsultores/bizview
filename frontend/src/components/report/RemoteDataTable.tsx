import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Check, Copy, Download, Loader2 } from "lucide-react";
import type { ReportTablePayload, SortDirection, WebComponent } from "../../api/types";
import { api, ApiError } from "../../api/client";
import { useT } from "../../i18n";
import { csvFileName, downloadCsv, toCsv } from "../../lib/csv";
import {
  csvColumn, csvRow, formatCell, payloadTableModel, subtotalDataRow,
  type DataColumn, type DataRow, type DataTableOptions,
} from "../../lib/dataTable";
import type { CrossFilterState } from "./crossFilter";

/** Feature 067: 50 rows a page; the dialog is never cut by the chart's `limit`. */
export const TABLE_PAGE_SIZE = 50;
/** One page of an export: a loop of these is how copy and CSV take every row. */
const EXPORT_PAGE_SIZE = 500;

export interface TableRemote {
  /** The data door of the door the reader came through (`/api/reports/x/data`, `/api/shared/…`). */
  base: string;
  /** The selection query the dashboard itself used, `?…` or empty. */
  query: string;
  /** The declared view id, or `viewIndex` when the report declares none. */
  view?: string;
  viewIndex?: number;
  component?: WebComponent;
  /** Feature 067: the `?tabla=` id of this card, so a click inside the dialog credits it as the
   * source of the dimension (feature 063b) and its table keeps every value. */
  owner?: string;
  /** Feature 067: the negatives legend opens the table ascending, so the returns come first. */
  initialDir?: SortDirection;
}

function withTableQuery(remote: TableRemote, page: number, size: number,
                        sort: string | null, dir: SortDirection, q: string): string {
  const params = new URLSearchParams();
  params.set("table", "1");
  if (remote.view) params.set("view", remote.view);
  else params.set("view_index", String(remote.viewIndex ?? 0));
  if (remote.owner) params.set("component", remote.owner);
  params.set("page", String(page));
  params.set("size", String(size));
  if (sort) params.set("sort", sort);
  params.set("dir", dir);
  if (q) params.set("q", q);
  const extra = params.toString();
  if (!remote.query) return `${remote.base}?${extra}`;
  return `${remote.base}${remote.query}${remote.query.includes("?") ? "&" : "?"}${extra}`;
}

/**
 * Feature 067: the table dialog asks the engine for the **complete** result of the view — ignoring
 * the chart's `limit`/`top_n` — one page at a time, and sorts and searches on the server. The row
 * counter is the selection's size («307 filas»), never the page's; copy and CSV walk every page.
 */
export function RemoteDataTable({
  remote,
  options,
  currency,
  crossFilter,
  hideExport = false,
}: {
  remote: TableRemote;
  options: DataTableOptions;
  currency: string;
  crossFilter?: CrossFilterState;
  hideExport?: boolean;
}) {
  const t = useT();
  const [payload, setPayload] = useState<ReportTablePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<string | null>(null);
  const [dir, setDir] = useState<SortDirection>(remote.initialDir ?? "desc");
  const [typed, setTyped] = useState("");
  const [query, setQuery] = useState("");
  const [copied, setCopied] = useState(false);

  const fetchPage = useCallback(
    (nextPage: number, nextSize: number, nextSort: string | null,
     nextDir: SortDirection, nextQuery: string) =>
      api.get<ReportTablePayload>(
        withTableQuery(remote, nextPage, nextSize, nextSort, nextDir, nextQuery)),
    [remote],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQuery(typed.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [typed]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchPage(page, TABLE_PAGE_SIZE, sort, dir, query)
      .then((data) => { if (!cancelled) setPayload(data); })
      .catch((reason) => {
        if (cancelled) return;
        setPayload(null);
        setError(reason instanceof ApiError ? reason.message : t.common.unexpected);
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [fetchPage, page, sort, dir, query, t.common.unexpected]);

  const model = useMemo(
    () => (payload ? payloadTableModel(payload, {
      ...options,
      component: remote.component ?? options.component,
    }) : null),
    [payload, options, remote.component],
  );
  const totalRows = payload?.table.row_count ?? 0;
  const pageCount = Math.max(1, Math.ceil(totalRows / TABLE_PAGE_SIZE));
  const current = Math.min(page, pageCount);
  const subtotal = payload?.table.subtotal && query.trim() && model
    ? subtotalDataRow(model.columns, payload.table.subtotal, payload.table.total,
                      t.reportParams.dataTable.subtotalSearch)
    : null;

  const display = (value: string | number | null, column: DataColumn) =>
    formatCell(value, column, currency);

  const toggleSort = (column: string) => {
    setPage(1);
    if (sort !== column) {
      setSort(column);
      setDir("asc");
      return;
    }
    setDir((previous) => (previous === "asc" ? "desc" : "asc"));
  };

  /** Every row of the selection, page by page, for copy and CSV (feature 067). */
  const allModelRows = useCallback(async (): Promise<DataRow[]> => {
    const rows: DataRow[] = [];
    let nextPage = 1;
    while (rows.length < totalRows && nextPage <= 1_000) {
      const pagePayload = await fetchPage(nextPage, EXPORT_PAGE_SIZE, sort, dir, query);
      const pageModel = payloadTableModel(pagePayload, {
        ...options,
        component: remote.component ?? options.component,
      });
      if (!pageModel || pageModel.rows.length === 0) break;
      rows.push(...pageModel.rows);
      nextPage += 1;
    }
    return rows.slice(0, Math.max(totalRows, rows.length));
  }, [fetchPage, totalRows, sort, dir, query, options, remote.component]);

  const copy = async () => {
    if (!model) return;
    setExporting(true);
    try {
      const rows = await allModelRows();
      const headers = model.columns.map((column) => column.label);
      const lines = [headers, ...rows.map((row) => model.columns.map(
        (column, index) => display(row.values[index], column))),
        ...(model.totals ? [model.columns.map((column, index) => display(model.totals!.values[index], column))] : [])];
      await navigator.clipboard.writeText(lines.map((line) => line.join("\t")).join("\n"));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // A browser that blocks the clipboard still has the CSV button.
    } finally {
      setExporting(false);
    }
  };

  const download = async () => {
    if (!model) return;
    setExporting(true);
    try {
      const rows = await allModelRows();
      const columns = model.columns.map(csvColumn);
      const records = rows.map((row) => csvRow(model, row));
      if (model.totals) records.push(csvRow(model, model.totals));
      downloadCsv(csvFileName(model.title), toCsv(columns, records));
    } finally {
      setExporting(false);
    }
  };

  const cellClasses = (column: DataColumn, index: number, kind: "body" | "totals") =>
    `border-b border-line px-3 py-2 ${column.align === "right" ? "text-right tabular-nums" : "text-left"} ${index === 0 ? "sticky left-0 z-10 bg-surface" : ""} ${kind === "body" ? "" : "sticky bottom-0 z-20 bg-subtle font-semibold text-ink"}`;

  const rowCells = (row: DataRow, kind: "body" | "totals") => (
    <>
      {model?.columns.map((column, index) => {
        const clickable = kind === "body" && !!(row.dimension && row.value && crossFilter?.enabled);
        const on = clickable && (crossFilter?.filters[row.dimension!] ?? []).includes(row.value!);
        return (
          <td key={column.id}
              className={`${cellClasses(column, index, kind)} ${column.kind !== "dimension" && Number(row.values[index]) < 0 ? "text-negative" : ""}`}>
            {index === 0 && clickable ? (
              <button type="button" tabIndex={0} aria-pressed={on}
                      aria-label={`${column.label}: ${display(row.values[index], column)}`}
                      onClick={(event) => { event.stopPropagation(); crossFilter?.toggle(
                        row.dimension!, row.value!, event.ctrlKey || event.metaKey); }}
                      className="min-h-tap w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
                {display(row.values[index], column)}
              </button>
            ) : display(row.values[index], column)}
          </td>
        );
      })}
    </>
  );

  return (
    <div className="flex min-h-0 flex-col gap-3" data-card-data-table="" data-card-data-remote="">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          aria-label={t.reportParams.dataTable.search}
          placeholder={t.reportParams.dataTable.search}
          className="min-h-tap min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 text-sm text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        />
        <span className="text-sm text-ink-muted" data-card-data-count="">
          {loading ? t.common.loading : t.reportParams.dataTable.rows(totalRows)}
        </span>
        {hideExport ? null : (
          <button type="button" onClick={() => void copy()} disabled={exporting || loading}
                  className="inline-flex min-h-tap items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-ink-2 hover:bg-subtle disabled:opacity-60">
            {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
            {copied ? t.reportParams.dataTable.copied : t.reportParams.dataTable.copy}
          </button>
        )}
        <span role="status" className="text-sm font-semibold text-positive">{copied ? t.reportParams.dataTable.copied : ""}</span>
        {hideExport ? null : (
          <button type="button" onClick={() => void download()} disabled={exporting || loading}
                  className="inline-flex min-h-tap items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-ink-2 hover:bg-subtle disabled:opacity-60">
            {exporting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Download className="h-4 w-4" aria-hidden />}
            {t.reportParams.downloadCsv}
          </button>
        )}
      </div>

      {error ? (
        <p role="alert" className="text-sm text-danger-strong">{error}</p>
      ) : null}
      {payload?.table.truncated ? (
        <p className="text-sm text-ink-muted" data-card-data-capped="">
          {t.reportParams.dataTable.capped(50_000)}
        </p>
      ) : null}

      <div className="min-h-0 overflow-auto rounded-lg border border-line" data-card-data-scroll="">
        <table className="w-full border-collapse text-sm">
          <thead className="sticky top-0 z-20 bg-surface">
            <tr>
              {model?.columns.map((column) => {
                const active = payload?.table.sort === column.id;
                return (
                  <th key={column.id} scope="col"
                      className={`whitespace-nowrap border-b border-line px-3 py-2 font-semibold text-ink-2 ${column.align === "right" ? "text-right" : "text-left"} ${column === model.columns[0] ? "sticky left-0 z-30 bg-surface" : ""}`}>
                    <button type="button" onClick={() => toggleSort(column.id)}
                            className="inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
                      {column.label}
                      {active
                        ? payload?.table.dir === "asc"
                          ? <ArrowUp className="h-3 w-3" aria-hidden />
                          : <ArrowDown className="h-3 w-3" aria-hidden />
                        : null}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {model && model.rows.length > 0 ? model.rows.map((row) => {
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
            }) : (
              <tr><td colSpan={model?.columns.length ?? 1} className="px-3 py-6 text-center text-ink-muted">
                {loading ? t.common.loading : t.reportParams.dataTable.noRows}
              </td></tr>
            )}
          </tbody>
          {model?.totals || subtotal ? (
            <tfoot className="border-t-2 border-line">
              {subtotal ? (
                <tr data-card-data-subtotal="" className="bg-subtle">{rowCells(subtotal, "totals")}</tr>
              ) : null}
              {model?.totals ? (
                <tr data-card-data-totals="" className="bg-subtle">{rowCells(model.totals, "totals")}</tr>
              ) : null}
            </tfoot>
          ) : null}
        </table>
      </div>

      {pageCount > 1 ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span />
          <div className="flex items-center gap-2">
            <button type="button" disabled={current <= 1} onClick={() => setPage(current - 1)}
                    className="min-h-tap rounded-lg px-2 text-sm font-semibold text-ink-2 hover:bg-subtle disabled:opacity-50">
              {t.layout.previousPage}
            </button>
            <span className="text-sm text-ink-muted" data-card-data-page="">{current} / {pageCount}</span>
            <button type="button" disabled={current >= pageCount} onClick={() => setPage(current + 1)}
                    className="min-h-tap rounded-lg px-2 text-sm font-semibold text-ink-2 hover:bg-subtle disabled:opacity-50">
              {t.layout.nextPage}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
