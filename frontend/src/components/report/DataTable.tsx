import { Fragment, useEffect, useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import type { Change, ReportImageSet, ReportView, SortDirection } from "../../api/types";
import { csvFileName, downloadCsv, toCsv, viewCsvTable } from "../../lib/csv";
import {
  changeOf, comparisonLabelOf, PREVIOUS_COLUMN,
} from "../../lib/dataTable";
import { changeTone, formatChange, formatValue } from "../../lib/numbers";
import { useNarrowViewport } from "../../lib/useNarrowViewport";
import { Card } from "../Card";
import { SegmentedControl } from "../SegmentedControl";
import { Switch } from "../Switch";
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
  /** Feature 072: the comparison cell this column draws. */
  compare?: "previous" | "difference" | "variation";
  /** Feature 072: the metric a comparison column reads. */
  metricId?: string;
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
  /** Feature 072: the report page's persisted comparison switch. */
  tableCompare?: boolean;
  onTableCompareChange?: (enabled: boolean) => void;
  /** Feature 072: whether a fall is good for the metric (`better: lower`). */
  metricBetter?: (metricId: string) => "higher" | "lower";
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

/** Feature 065: insert a `%` column after each additive metric. Feature 072 adds the comparison
 * columns between the value and its share. */
function withShares(
  columns: ShownColumn[],
  shares: boolean,
  shareLabel: (label: string) => string,
  comparison?: string,
  labels?: { previous: (label: string, period: string) => string; difference: string; variation: string },
): ShownColumn[] {
  const out: ShownColumn[] = [];
  for (const column of columns) {
    out.push(column);
    if (column.kind !== "metric") continue;
    const label = localized(column, "label");
    if (comparison && labels) {
      out.push(
        { id: `${PREVIOUS_COLUMN}${column.id}`, label: labels.previous(label, comparison),
          kind: "metric", format: column.format, compare: "previous", metricId: column.id },
        { id: `__difference_${column.id}`, label: labels.difference, kind: "metric",
          format: column.format, compare: "difference", metricId: column.id },
        { id: `__variation_${column.id}`, label: labels.variation, kind: "metric",
          format: "percent", compare: "variation", metricId: column.id },
      );
    }
    if (shares && column.additive) {
      out.push({
        id: `${SHARE_PREFIX}${column.id}`,
        label: shareLabel(label),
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
  if (column.compare && column.metricId) {
    const current = typeof row[column.metricId] === "number" ? row[column.metricId] as number : null;
    const previous = typeof row[`${PREVIOUS_COLUMN}${column.metricId}`] === "number"
      ? row[`${PREVIOUS_COLUMN}${column.metricId}`] as number : null;
    if (column.compare === "previous") return previous ?? 0;
    if (column.compare === "difference") return (current ?? 0) - (previous ?? 0);
    return changeOf(current, previous).pct;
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
  crossFilter, onViewAsTable, tableCompare = true, onTableCompareChange,
  metricBetter }: DataTableProps) {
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

  const compareOn = !!view.comparison && tableCompare;
  const comparisonLabel = view.comparison ? comparisonLabelOf(view.comparison) : undefined;
  const narrow = useNarrowViewport();
  const mobile = narrow && compareOn;
  const [metric, setMetric] = useState("");
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set());
  const shown = useMemo(() => {
    const picked = pickColumns(view.columns, columns);
    return withShares(picked, shares, shareLabel, compareOn ? comparisonLabel : undefined, {
      previous: t.reportParams.dataTable.previousMetric,
      difference: t.reportParams.dataTable.differenceColumn,
      variation: t.reportParams.dataTable.variationColumn,
    });
  }, [view.columns, columns, shares, shareLabel, compareOn, comparisonLabel, t]);
  const metricColumns = shown.filter(
    (column) => column.kind === "metric" && !column.shareOf && !column.compare);
  const activeMetric = metricColumns.some((column) => column.id === metric)
    ? metric : metricColumns[0]?.id ?? "";

  useEffect(() => {
    setMetric(metricColumns[0]?.id ?? "");
    setExpanded(new Set());
  }, [view]);

  const displayed = useMemo(() => {
    if (!mobile) return shown;
    const dims = shown.filter((column) => column.kind === "dimension");
    const current = shown.find((column) => column.id === activeMetric);
    const previous = shown.find(
      (column) => column.id === `${PREVIOUS_COLUMN}${activeMetric}`);
    const variation = shown.find(
      (column) => column.id === `__variation_${activeMetric}`);
    return [...dims, current, previous, variation].filter((column): column is ShownColumn =>
      column !== undefined);
  }, [mobile, shown, activeMetric]);
  const sortedColumn = order ? shown.find((column) => column.id === order.by) : undefined;
  const rows = useMemo(
    () => (order && sortedColumn
      ? sortRows(view.rows, order, sortedColumn, view.total)
      : view.rows),
    [view.rows, view.total, order, sortedColumn],
  );

  // Feature 072: a comparison table prints each period's totals even when the component did not
  // ask for the 065 totals row; the figures come from the payload, never from the rows.
  const footerTotals = compareOn ? (view.totals ?? view.total) : (totals ? view.totals : undefined);
  // The label sits in the first real category column; with metric-only columns it shares the first
  // cell with that metric's figure, so a total is never hidden.
  const labelIndex = Math.max(0, displayed.findIndex((column) => column.kind === "dimension"));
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

  /** Feature 072: the totals of a comparison column come from the totals, never from the rows. */
  function totalCell(column: ShownColumn): number | string | null {
    if (column.shareOf) return view.total?.[column.shareOf] ? 100 : null;
    if (column.compare && column.metricId) {
      const current = view.total?.[column.metricId] ?? null;
      const previous = view.previous_total?.[column.metricId] ?? 0;
      if (column.compare === "previous") return previous;
      if (column.compare === "difference") return (current ?? 0) - previous;
      return changeOf(current, previous).pct;
    }
    return footerTotals?.[column.id] ?? null;
  }

  function changeFor(row: Table["rows"][number], column: ShownColumn): Change | undefined {
    if (column.compare !== "variation" || !column.metricId) return undefined;
    return changeOf(
      typeof row[column.metricId] === "number" ? row[column.metricId] as number : null,
      typeof row[`${PREVIOUS_COLUMN}${column.metricId}`] === "number"
        ? row[`${PREVIOUS_COLUMN}${column.metricId}`] as number : null,
    );
  }

  function totalChange(column: ShownColumn): Change | undefined {
    if (column.compare !== "variation" || !column.metricId) return undefined;
    return changeOf(view.total?.[column.metricId] ?? null,
                    view.previous_total?.[column.metricId] ?? 0);
  }

  function renderCell(row: Table["rows"][number], column: ShownColumn) {
    if (column.compare === "variation") {
      const change = changeFor(row, column);
      if (!change) return "—";
      const tone = changeTone(change, optionsBetter(column));
      const Icon = change.pct === null || tone === "flat" ? Minus
        : (change.pct > 0 ? ArrowUpRight : ArrowDownRight);
      return (
        <span className={`inline-flex items-center gap-1 ${
          tone === "good" ? "text-chart-positive" : tone === "bad" ? "text-chart-negative" : "text-ink-muted"}`}>
          <Icon className="h-3.5 w-3.5" aria-hidden />
          {formatChange(change)}
        </span>
      );
    }
    if (column.shareOf) return formatValue(cellValue(row, column, view.total), "percent");
    if (column.compare) {
      return formatValue(rawCell(row, column) as number | null, column.format, currency);
    }
    return column.kind === "metric"
      ? formatValue(row[column.id] as number | null, column.format, currency)
      : (row[column.id] ?? "—");
  }

  function optionsBetter(column: ShownColumn): "higher" | "lower" {
    return (column.metricId && metricBetter?.(column.metricId)) || "higher";
  }

  return (
    <Card className={maximized ? "flex h-full min-h-0 flex-col border-0 p-0 shadow-none" : undefined}
          data-card="" data-maximized={maximized ? "" : undefined}>
      {maximized ? null : (
        <div className="flex items-start justify-between gap-2 px-5 pt-5 pb-3">
          <h2 className="min-w-0 text-card-title font-semibold text-ink [overflow-wrap:anywhere]" data-part="header">{heading}</h2>
          <div className="flex shrink-0 items-center gap-2">
            {view.comparison_available && onTableCompareChange ? (
              <div className="flex items-center gap-1.5 text-xs text-ink-2" data-table-compare-switch="">
                <Switch
                  checked={tableCompare}
                  onChange={onTableCompareChange}
                  label={t.reportParams.dataTable.compareSwitch(
                    t.reportParams.compareLabels[view.comparison_available.mode]
                      ?? view.comparison_available.mode)}
                />
                <span className="hidden min-[420px]:inline">
                  {t.reportParams.dataTable.compareSwitch(
                    t.reportParams.compareLabels[view.comparison_available.mode]
                      ?? view.comparison_available.mode)}
                </span>
              </div>
            ) : null}
            {/* Feature 056/064 convergence: one compact toolbar, the same one every card header uses. */}
            {actions ? <CardActionsSlot />
              : view.rows.length > 0
                ? <CardMenu title={heading} onDownloadCsv={handleDownloadCsv} onMaximize={onMaximize} onViewAsTable={onViewAsTable} />
                : null}
          </div>
        </div>
      )}
      {mobile && metricColumns.length > 1 ? (
        <div className="px-5 pb-3" data-table-compare-metrics="">
          <SegmentedControl
            options={metricColumns.map((column) => ({
              value: column.id,
              label: localized(column, "label"),
            }))}
            value={activeMetric}
            onChange={setMetric}
            label={t.reportParams.dataTable.compareMetric}
          />
        </div>
      ) : null}
      {/* Wide tables scroll inside the card, never the page. */}
      <div className="max-w-full overflow-x-auto rounded-b-card" tabIndex={0} role="region"
           aria-label={heading} data-part="figure">
        <table className="min-w-full text-left text-sm">
          <thead>
            <tr className="bg-subtle text-xs font-semibold text-ink-muted">
              {displayed.map((c) => (
                <th
                  key={c.id}
                  scope="col"
                  aria-sort={order && order.by === c.id ? (order.dir === "asc" ? "ascending" : "descending") : "none"}
                  className={`whitespace-nowrap px-4 py-3 ${c.kind === "metric" ? "text-right" : ""} ${c === displayed[0] ? "sticky left-0 z-30 bg-surface" : ""}`}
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
            {visible.map((r, i) => {
              const isOpen = mobile && expanded.has(i);
              return (
                <Fragment key={i}>
                  <tr
                    className={`transition-colors hover:bg-subtle ${mobile ? "cursor-pointer" : ""}`}
                    onClick={(event) => {
                      if (!mobile) return;
                      const target = event.target as Element;
                      if (target.closest("button, a, input, select")) return;
                      setExpanded((previous) => {
                        const next = new Set(previous);
                        if (next.has(i)) next.delete(i); else next.add(i);
                        return next;
                      });
                    }}
                  >
                    {displayed.map((c, idx) => {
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
                      ) : renderCell(r, c);
                      return (
                        <td
                          key={c.id}
                          className={`px-4 py-3 ${c.kind === "metric" ? "whitespace-nowrap text-right" : ""} ${
                            idx === 0 ? "sticky left-0 z-10 bg-surface font-semibold text-ink" : "text-ink-2"
                          } ${dimmed ? "opacity-60" : ""}`}
                        >
                          {mark ? (
                            <button
                              type="button"
                              aria-pressed={mark.selected}
                              aria-label={`${localized(c, "label")}: ${raw}`}
                              onClick={(event) => {
                                event.stopPropagation();
                                crossFilter?.toggle(c.id, mark.value, event.ctrlKey || event.metaKey);
                              }}
                              className="min-h-8 cursor-pointer rounded-lg px-1 -mx-1 text-left hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                            >
                              {content}
                            </button>
                          ) : content}
                        </td>
                      );
                    })}
                  </tr>
                  {isOpen ? (
                    <tr data-table-compare-expanded="" className="bg-subtle/60">
                      <td colSpan={displayed.length} className="px-4 py-3 text-xs text-ink-2">
                        <div className="flex flex-wrap gap-x-4 gap-y-1">
                          {(() => {
                            const difference = shown.find(
                              (column) => column.id === `__difference_${activeMetric}`);
                            const current = shown.find((column) => column.id === activeMetric);
                            if (!difference || !current) return null;
                            return (
                              <span>
                                <span className="font-semibold">{difference.label}:</span>{" "}
                                {formatValue(rawCell(r, difference) as number | null, current.format, currency)}
                              </span>
                            );
                          })()}
                          {shown.filter((column) => column.shareOf).map((column) => (
                            <span key={column.id}>
                              <span className="font-semibold">{column.label}:</span>{" "}
                              {formatValue(cellValue(r, column, view.total), "percent")}
                            </span>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
          {/* The totals row prints the engine's figures; it never adds up the rendered rows. */}
          {footerTotals ? (
            <tfoot className={`border-t border-line bg-subtle font-semibold ${mobile ? "sticky bottom-0 z-20" : ""}`}>
              <tr>
                {displayed.map((c, idx) => {
                  const value = totalCell(c);
                  const change = totalChange(c);
                  return (
                    <td
                      key={c.id}
                      className={`px-4 py-3 ${c.kind === "metric" ? "whitespace-nowrap text-right" : ""} ${
                        idx === 0 ? "sticky left-0 z-10 bg-subtle text-ink" : "text-ink-2"
                      }`}
                    >
                      {c.compare === "variation" ? (
                        change ? (
                          <span className={`inline-flex items-center gap-1 ${
                            changeTone(change, optionsBetter(c)) === "good" ? "text-chart-positive"
                              : changeTone(change, optionsBetter(c)) === "bad" ? "text-chart-negative"
                                : "text-ink-muted"}`}>
                            {change.pct === null || changeTone(change, optionsBetter(c)) === "flat"
                              ? <Minus className="h-3.5 w-3.5" aria-hidden />
                              : change.pct > 0
                                ? <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
                                : <ArrowDownRight className="h-3.5 w-3.5" aria-hidden />}
                            {formatChange(change)}
                          </span>
                        ) : "—"
                      ) : c.shareOf ? (
                        // Feature 065: the share columns total 100 %.
                        formatValue(view.total?.[c.shareOf] ? 100 : null, "percent")
                      ) : idx === labelIndex
                        ? c.kind === "metric"
                          ? `${t.layout.totals} · ${formatValue(value as number | null, c.format, currency)}`
                          : t.layout.totals
                        : c.kind === "metric"
                          ? formatValue(value as number | null, c.format, currency)
                          : ""}
                    </td>
                  );
                })}
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
      {view.truncated ? (
        <p className="px-5 py-2 text-sm text-ink-muted" data-table-truncated="">
          {t.reportParams.dataTable.truncatedRows(rows.length, view.row_count)}
        </p>
      ) : null}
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
