import type { CsvColumn, CsvValue } from "./csv";
import type {
  Change, MetricFormat, ReportComparison, ReportDefinition, ReportTablePayload, ReportView,
  WebComponent,
} from "../api/types";
import { t } from "../i18n/live";
import { comparisonRangeLabel } from "./comparison";
import { localized } from "./labels";
import { formatBucket, formatValue } from "./numbers";

/** Feature 064: one column of the table behind a card. */
/** Feature 072: the payload ids of the comparison columns. */
export const PREVIOUS_COLUMN = "__previous_";
export const DIFFERENCE_COLUMN = "__difference_";
export const VARIATION_COLUMN = "__variation_";

export interface DataColumn {
  id: string;
  label: string;
  kind: "dimension" | "metric" | "derived";
  format?: MetricFormat | "bucket";
  align: "left" | "right";
  /** Feature 067: the metric this column is a percentage of (a `% Unidades` column). */
  shareOf?: string;
  /** Feature 067: the metric a value column reads. */
  metricId?: string;
  /** Feature 067: the metric can be totalled, so it may carry a share column. */
  additive?: boolean;
  /** Feature 072: which comparison cell this column draws. */
  compare?: "previous" | "difference" | "variation";
  /** Feature 072: a fall in this metric may be good. */
  better?: "higher" | "lower";
}

/** One row as the card draws it; `values` keep the raw value so sorting and CSV stay exact. */
export interface DataRow {
  id: string;
  values: (string | number | null)[];
  /** Present only when the row can cross-filter (a ranking/table dimension). */
  dimension?: string;
  value?: string;
  /** Feature 072: the variation facts per metric, for colour, arrow and «Nuevo». */
  changes?: Record<string, Change>;
}

export interface DataTableModel {
  title: string;
  columns: DataColumn[];
  rows: DataRow[];
  truncated: boolean;
  /** A KPI sparkline's series by date, shown under the KPI rows. */
  series?: DataTableModel;
  /** The grain a `bucket` column formats with. */
  grain?: "day" | "week" | "month";
  /** Feature 067: the pinned totals row — grand totals from the payload, never the listed rows. */
  totals?: DataRow;
  /** Feature 067: the denominator of every share (`value / totalsByMetric[metric]`). */
  totalsByMetric?: Record<string, number | null>;
  /** Feature 067: how many rows the selection has when the list was cut (`row_count`). */
  selectionRows?: number;
  /** Feature 072: the comparison the table was built with. */
  comparison?: ReportComparison;
  /** Feature 072: the metrics the phone selector chooses between. */
  metrics?: { id: string; label: string; format: MetricFormat }[];
  /** Feature 072: the totals row's variation facts, computed from the totals. */
  totalsChanges?: Record<string, Change>;
}

export interface DataTableOptions {
  component?: WebComponent;
  def: ReportDefinition;
  filters?: Record<string, string[]>;
  /** The report's trend views, for a KPI card's sparkline. */
  trend?: (metric: string) => Extract<ReportView, { type: "trend" }> | undefined;
  /**
   * Feature 067: draw a share column after each additive metric. Absent → the report's
   * `interactions.data_table_shares` (default on) unless the component says `shares: false`.
   */
  shares?: boolean;
  /** Feature 072: the report's active comparison, for KPI and trend tables (their payload has the
   * previous figures but not the dates the header label needs). */
  comparison?: ReportComparison;
}

function title(view: ReportView, component: WebComponent | undefined): string {
  const own = component ? localized(component, "title") : undefined;
  if (own) return own;
  if (view.type === "ranking") return localized(view, "title") ?? localized(view, "label");
  if (view.type === "table") return localized(view, "title") ?? t.reportParams.detailTitle;
  if (view.type === "trend") return localized(view, "label");
  if (view.type === "kpis" && view.items.length === 1) return localized(view.items[0], "label");
  return t.reportParams.detailTitle;
}

function selected(filters: Record<string, string[]> | undefined, dimension: string | undefined,
                  value: string | null | undefined): boolean {
  if (!filters || !dimension || value === null || value === undefined) return false;
  return (filters[dimension] ?? []).includes(value);
}

/**
 * Feature 067: whether a metric can be shared. The definition says it (`additive`, a `sql`
 * metric); a hand-built payload without the flag falls back to "anything but a ratio", which is
 * the rule the charts have always used.
 */
function isAdditive(def: ReportDefinition, metric: string | undefined, payloadFlag?: boolean): boolean {
  if (payloadFlag !== undefined) return payloadFlag;
  if (!metric) return false;
  const declared = def.metrics?.[metric];
  if (!declared) return false;
  if (declared.additive !== undefined) return declared.additive;
  return declared.format !== "percent";
}

/** Feature 067: the dialog's share columns — on unless the report or the component says no. */
export function sharesEnabled(options: DataTableOptions): boolean {
  if (options.shares !== undefined) return options.shares;
  if (options.component?.shares === false) return false;
  return options.def.interactions?.data_table_shares !== false;
}

/** Feature 067: the share column that follows an additive metric. */
function shareColumn(metric: string, label: string, additive: boolean, on: boolean): DataColumn[] {
  if (!on || !additive) return [];
  return [{
    id: `__share_${metric}`,
    label: t.reportParams.dataTable.shareOfMetric(label),
    kind: "derived",
    format: "percent",
    align: "right",
    shareOf: metric,
  }];
}

/** Feature 067: `value / grand total`, in percentage points, as the engine defines it. */
function shareValue(value: number | null | undefined, total: number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  if (total === null || total === undefined || total === 0) return null;
  return (value / total) * 100;
}

/** Feature 072: `current − previous` over the absolute base, as the engine defines the change. */
export function changeOf(
  current: number | null | undefined,
  previous: number | null | undefined,
): Change {
  const now = current ?? 0;
  const before = previous ?? 0;
  if (before === 0) return { pct: null, new: now !== 0 };
  return { pct: ((now - before) / Math.abs(before)) * 100, new: false };
}

/** Feature 072: the short label of the comparison period ("oct 2026" / "Oct 2026"). */
export function comparisonLabelOf(comparison: ReportComparison | undefined): string {
  return comparisonRangeLabel(comparison?.previous);
}

/** Feature 072: previous, difference and variation for one metric, in that order. */
function comparisonColumns(
  metric: string,
  label: string,
  format: MetricFormat,
  better: "higher" | "lower",
  comparisonLabel: string,
): DataColumn[] {
  return [
    {
      id: `${PREVIOUS_COLUMN}${metric}`,
      label: t.reportParams.dataTable.previousMetric(label, comparisonLabel),
      kind: "metric", format, align: "right", compare: "previous", metricId: metric, better,
    },
    {
      id: `${DIFFERENCE_COLUMN}${metric}`,
      label: t.reportParams.dataTable.differenceColumn,
      kind: "metric", format, align: "right", compare: "difference", metricId: metric, better,
    },
    {
      id: `${VARIATION_COLUMN}${metric}`,
      label: t.reportParams.dataTable.variationColumn,
      kind: "metric", format: "percent", align: "right", compare: "variation",
      metricId: metric, better,
    },
  ];
}

/** Feature 072: the totals row of a model, built from the payload's grand totals. */
export function totalsRow(
  columns: DataColumn[],
  totalsByMetric: Record<string, number | null> | undefined,
  label: string,
  previousByMetric?: Record<string, number | null> | undefined,
): DataRow {
  const changes: Record<string, Change> = {};
  if (previousByMetric) {
    for (const column of columns) {
      if (column.kind !== "metric" || column.shareOf) continue;
      const metric = column.metricId ?? column.id;
      changes[metric] = changeOf(totalsByMetric?.[metric], previousByMetric?.[metric]);
    }
  }
  return {
    id: "totals",
    changes,
    values: columns.map((column, index) => {
      if (column.shareOf) {
        return totalsByMetric?.[column.shareOf] ? 100 : null;
      }
      if (index === 0) return label;
      if (column.kind === "dimension") return null;
      if (column.id === "previous" || column.id === "change") return null;
      const metric = column.metricId ?? column.id;
      const current = totalsByMetric?.[metric] ?? null;
      if (column.compare === "previous") return previousByMetric?.[metric] ?? 0;
      if (column.compare === "difference") {
        return (current ?? 0) - (previousByMetric?.[metric] ?? 0);
      }
      if (column.compare === "variation") {
        return changeOf(current, previousByMetric?.[metric]).pct;
      }
      return current;
    }),
  };
}

function kpiModel(view: Extract<ReportView, { type: "kpis" }>, options: DataTableOptions): DataTableModel {
  const comparison = options.comparison;
  const hasPrevious = view.items.some((item) => item.previous !== null);
  const columns: DataColumn[] = [
    { id: "metric", label: t.reportParams.dataTable.metricColumn, kind: "dimension", align: "left" },
    { id: "value", label: t.reportParams.dataTable.valueColumn, kind: "metric", align: "right" },
  ];
  if (hasPrevious) {
    columns.push({ id: "previous", label: comparison
      ? t.reportParams.dataTable.previousPeriodMetric(comparisonLabelOf(comparison))
      : t.reportParams.display.previousPeriodColumn, kind: "derived", align: "right" });
    columns.push({ id: "change", label: t.reportParams.display.changeColumn, kind: "derived", format: "percent", align: "right" });
  }
  const rows = view.items.map((item, index) => {
    const change = changeOf(item.value, item.previous);
    const values: (string | number | null)[] = hasPrevious
      ? [localized(item, "label"), item.value, item.previous,
         change.pct ?? (change.new ? t.common.new : null)]
      : [localized(item, "label"), item.value];
    return {
      id: `${item.metric}-${index}`,
      values,
      changes: hasPrevious ? { [item.metric]: change } : undefined,
    };
  });
  const metric = options.component?.metric ?? (view.items.length === 1 ? view.items[0].metric : undefined);
  const trend = metric ? options.trend?.(metric) : undefined;
  return {
    title: title(view, options.component),
    columns,
    rows,
    truncated: false,
    series: trend ? trendModel(trend, options) : undefined,
    comparison: comparison && hasPrevious ? comparison : undefined,
  };
}

function trendModel(view: Extract<ReportView, { type: "trend" }>, options: DataTableOptions): DataTableModel {
  const comparison = options.comparison;
  const hasPrevious = view.points.some((point) => point.previous !== undefined);
  const columns: DataColumn[] = [
    { id: "bucket", label: t.reportParams.dataTable.periodColumn, kind: "dimension", format: "bucket", align: "left" },
    { id: view.metric, label: localized(view, "label"), kind: "metric", format: view.format, align: "right", metricId: view.metric },
  ];
  if (hasPrevious) {
    if (comparison) {
      const label = comparisonLabelOf(comparison);
      const better = options.def.metrics[view.metric]?.better ?? "higher";
      columns.push(...comparisonColumns(view.metric, localized(view, "label"), view.format, better, label));
    } else {
      columns.push({ id: "previous", label: t.reportParams.display.previousPeriodColumn, kind: "derived", format: view.format, align: "right" });
    }
  }
  const rows = view.points.map((point, index) => {
    const change = changeOf(point.value, point.previous);
    const values: (string | number | null)[] = [point.bucket, point.value];
    if (hasPrevious) {
      if (comparison) {
        values.push(point.previous ?? 0, (point.value ?? 0) - (point.previous ?? 0),
                    change.pct);
      } else {
        values.push(point.previous ?? null);
      }
    }
    return {
      id: `${point.bucket}-${index}`,
      values,
      changes: comparison && hasPrevious ? { [view.metric]: change } : undefined,
    };
  });
  // Feature 067: a trend has no shares, but it prints its totals row for an additive metric.
  const totals = isAdditive(options.def, view.metric)
    && view.total?.[view.metric] !== null && view.total?.[view.metric] !== undefined
    ? (comparison
        ? totalsRow(columns, view.total, t.reportParams.dataTable.total, view.previous_total)
        : {
            id: "totals",
            values: columns.map((column, index) => (index === 0
              ? t.reportParams.dataTable.total
              : column.id === "previous"
                ? view.previous_total?.[view.metric] ?? null
                : view.total?.[view.metric] ?? null)),
          })
    : undefined;
  return {
    title: title(view, options.component),
    columns,
    rows,
    truncated: false,
    grain: view.grain,
    totals,
    totalsByMetric: view.total,
    totalsChanges: totals?.changes,
    comparison: comparison && hasPrevious ? comparison : undefined,
  };
}

function rankingModel(view: Extract<ReportView, { type: "ranking" }>, options: DataTableOptions): DataTableModel {
  // Feature 067: a paged payload carries `previous_total` even when this page's figures are null.
  const comparison = view.comparison;
  const hasPrevious = comparison !== undefined
    || view.previous_total !== undefined
    || view.items.some((item) => item.previous !== null);
  const shares = sharesEnabled(options);
  const metrics = [view.metric, ...(view.secondary ? [view.secondary] : [])];
  const columns: DataColumn[] = [
    { id: "key", label: localized(view, "dimension_label"), kind: "dimension", align: "left" },
  ];
  const metricInfo: { id: string; label: string; format: MetricFormat }[] = [];
  // Feature 067: each additive metric is followed by its share, in the view's order.
  // Feature 072: with a comparison, previous/difference/variation sit between value and share.
  for (const [index, metric] of metrics.entries()) {
    const primary = index === 0;
    const label = primary
      ? localized(view, "label")
      : localized(view, "secondary_label") ?? view.secondary ?? metric;
    const format = primary ? view.format : view.secondary_format ?? "number";
    const additive = isAdditive(options.def, metric);
    const better = options.def.metrics[metric]?.better ?? "higher";
    metricInfo.push({ id: metric, label, format });
    columns.push({ id: metric, label, kind: "metric", format, align: "right", metricId: metric, additive, better });
    if (comparison) {
      columns.push(...comparisonColumns(metric, label, format, better,
                                        comparisonLabelOf(comparison)));
    }
    columns.push(...shareColumn(metric, label, additive, shares));
  }
  if (!comparison && hasPrevious) {
    columns.push({ id: "previous", label: t.reportParams.display.previousPeriodColumn, kind: "derived", format: view.format, align: "right" });
    columns.push({ id: "change", label: t.reportParams.display.changeColumn, kind: "derived", format: "percent", align: "right" });
  }
  const rows = view.items.map((item, index) => {
    const raw = item.filter ?? item.key;
    const value = raw === null || raw === undefined ? null : String(raw);
    const values: (string | number | null)[] = [item.key];
    const changes: Record<string, Change> = {};
    for (const [metricIndex, metric] of metrics.entries()) {
      const primary = metricIndex === 0;
      const cell = primary ? item.value : item.secondary_value ?? null;
      const share = primary ? item.share : item.secondary_share ?? null;
      values.push(cell);
      if (comparison) {
        const previous = item.previous_by_metric?.[metric]
          ?? (primary ? item.previous : item.previous_secondary) ?? 0;
        const change = changeOf(cell, previous);
        changes[metric] = change;
        values.push(previous, (cell ?? 0) - previous, change.pct);
      }
      if (shares && isAdditive(options.def, metric)) {
        values.push(share ?? shareValue(cell, view.total?.[metric]));
      }
    }
    if (!comparison && hasPrevious) {
      values.push(item.previous, item.change?.pct ?? (item.change?.new ? t.common.new : null));
    }
    return {
      id: `${value ?? ""}-${index}`,
      values,
      dimension: view.dimension,
      value: value ?? undefined,
      changes: comparison ? changes : undefined,
    };
  });
  const totals = totalsRow(columns, view.total, t.reportParams.dataTable.total, view.previous_total);
  return {
    title: title(view, options.component),
    columns,
    rows,
    truncated: view.truncated === true,
    totals,
    totalsByMetric: view.total,
    totalsChanges: totals?.changes,
    selectionRows: view.row_count,
    comparison,
    metrics: metricInfo,
  };
}

function tableModel(view: Extract<ReportView, { type: "table" }>, options: DataTableOptions): DataTableModel {
  const wanted = options.component?.columns;
  const chosen = wanted?.length
    ? wanted.flatMap((id) => view.columns.filter((column) => column.id === id))
    : view.columns;
  const shares = sharesEnabled(options);
  const comparison = view.comparison;
  const metricInfo: { id: string; label: string; format: MetricFormat }[] = [];
  const columns: DataColumn[] = [];
  for (const column of chosen) {
    const additive = column.kind === "metric"
      ? isAdditive(options.def, column.id, column.additive)
      : false;
    const label = localized(column, "label");
    const format = column.kind === "metric" ? column.format ?? "number" : undefined;
    const better = options.def.metrics[column.id]?.better ?? "higher";
    if (column.kind === "metric") metricInfo.push({ id: column.id, label, format: format ?? "number" });
    columns.push({
      id: column.id,
      label,
      kind: column.kind,
      format,
      align: column.kind === "metric" ? "right" : "left",
      metricId: column.kind === "metric" ? column.id : undefined,
      additive,
      better: column.kind === "metric" ? better : undefined,
    });
    if (column.kind === "metric") {
      if (comparison) {
        columns.push(...comparisonColumns(column.id, label, format ?? "number", better,
                                          comparisonLabelOf(comparison)));
      }
      columns.push(...shareColumn(column.id, label, additive, shares));
    }
  }
  const shareOf = (column: DataColumn): string | undefined => column.shareOf;
  const dimension = chosen.find((column) => column.kind === "dimension");
  const changesFor = (row: Record<string, string | number | null>) => {
    if (!comparison) return undefined;
    const out: Record<string, Change> = {};
    for (const column of chosen) {
      if (column.kind !== "metric") continue;
      out[column.id] = changeOf(row[column.id] as number | null,
                                row[`${PREVIOUS_COLUMN}${column.id}`] as number | null);
    }
    return out;
  };
  const cell = (row: Record<string, string | number | null>, column: DataColumn) => {
    const source = shareOf(column);
    if (source !== undefined) {
      const value = row[source];
      return shareValue(typeof value === "number" ? value : null, view.total?.[source]);
    }
    if (comparison && column.metricId && column.compare) {
      const current = row[column.metricId] as number | null;
      const previous = row[`${PREVIOUS_COLUMN}${column.metricId}`] as number | null;
      if (column.compare === "previous") return previous ?? 0;
      if (column.compare === "difference") return (current ?? 0) - (previous ?? 0);
      return changeOf(current, previous).pct;
    }
    return row[column.id] ?? null;
  };
  const rows: DataRow[] = view.rows.map((row, index) => {
    const raw = dimension ? row[dimension.id] : null;
    const key = dimension ? row[`__key_${dimension.id}`] ?? raw : raw;
    return {
      id: `${raw ?? ""}-${index}`,
      values: columns.map((column) => cell(row, column)),
      dimension: dimension?.id,
      value: key === null || key === undefined ? undefined : String(key),
      changes: changesFor(row),
    };
  });
  const totals = totalsRow(columns, view.total, t.reportParams.dataTable.total, view.previous_total);
  return {
    title: title(view, options.component),
    columns,
    rows,
    truncated: view.truncated === true,
    totals,
    totalsByMetric: view.total,
    totalsChanges: totals?.changes,
    selectionRows: view.row_count,
    comparison,
    metrics: metricInfo,
  };
}

/** Feature 067: the search subtotal row from the engine's `subtotal` map (fractions of the total). */
export function subtotalDataRow(
  columns: DataColumn[],
  subtotal: Record<string, number | null> | undefined,
  totals: Record<string, number | null> | undefined,
  label: string,
): DataRow {
  return {
    id: "subtotal",
    values: columns.map((column, index) => {
      if (column.shareOf) {
        const value = subtotal?.[column.shareOf];
        return typeof value === "number" ? shareValue(value, totals?.[column.shareOf]) : null;
      }
      if (index === 0) return label;
      if (column.kind !== "metric" || column.compare) return null;
      const metric = column.metricId ?? column.id;
      return subtotal?.[metric] ?? null;
    }),
  };
}

/**
 * Feature 067: a model over one page of the dialog's server payload.
 *
 * The engine sends the same item/row shapes the chart payload uses, so the model is the same one
 * `viewDataTable` builds — only the rows are the page and `selectionRows` is the whole selection.
 */
export function payloadTableModel(
  payload: ReportTablePayload,
  options: DataTableOptions,
): DataTableModel | null {
  const table = payload.table;
  if (!table) return null;
  if (table.type === "ranking") {
    const synthetic = {
      type: "ranking" as const,
      metric: table.metric ?? "",
      dimension: table.dimension ?? "",
      title: table.title ?? "",
      title_en: table.title_en,
      label: table.label ?? "",
      label_en: table.label_en,
      dimension_label: table.dimension_label ?? "",
      dimension_label_en: table.dimension_label_en,
      format: table.format ?? "number",
      secondary: table.secondary,
      secondary_label: table.secondary_label,
      secondary_label_en: table.secondary_label_en,
      secondary_format: table.secondary_format,
      items: table.rows as unknown as Extract<ReportView, { type: "ranking" }>["items"],
      truncated: table.truncated === true,
      row_count: table.row_count,
      total: table.total,
      previous_total: table.previous_total,
      comparison: table.comparison,
      comparison_available: table.comparison_available,
      summary: "",
    };
    return viewDataTable(synthetic, options);
  }
  const synthetic = {
    type: "table" as const,
    title: table.title ?? null,
    title_en: table.title_en,
    columns: table.columns ?? [],
    rows: table.rows,
    truncated: table.truncated === true,
    row_count: table.row_count,
    total: table.total,
    previous_total: table.previous_total,
    comparison: table.comparison,
    comparison_available: table.comparison_available,
    summary: "",
  };
  return viewDataTable(synthetic, options);
}

/** The rows a card draws, as columns and rows; `null` when the view has nothing to show. */
export function viewDataTable(view: ReportView, options: DataTableOptions): DataTableModel | null {
  if (view.error || view.empty) return null;
  if (view.type === "kpis") return kpiModel(view, options);
  if (view.type === "trend") return trendModel(view, options);
  if (view.type === "ranking") return rankingModel(view, options);
  return tableModel(view, options);
}

/**
 * Feature 067: the `Subtotal de la búsqueda` row — the sum of the rows a search matched, with each
 * share divided by the same grand total, so subtotal and total are comparable. Only additive
 * metrics are summed; a formula recomputed from totals cannot be summed from rows.
 */
export function searchSubtotal(model: DataTableModel, matched: DataRow[]): DataRow | null {
  if (!model.totals || matched.length === 0) return null;
  const sums = new Map<string, number>();
  for (const row of matched) {
    model.columns.forEach((column, index) => {
      const metric = column.metricId ?? column.id;
      if (column.kind !== "metric" || column.additive === false || column.compare) return;
      const value = row.values[index];
      if (typeof value === "number") sums.set(metric, (sums.get(metric) ?? 0) + value);
    });
  }
  return {
    id: "subtotal",
    values: model.columns.map((column, index) => {
      if (index === 0) return t.reportParams.dataTable.subtotalSearch;
      if (column.shareOf) {
        const sum = sums.get(column.shareOf);
        if (sum === undefined) return null;
        return shareValue(sum, model.totalsByMetric?.[column.shareOf]);
      }
      if (column.kind !== "metric" || column.additive === false || column.compare) return null;
      return sums.get(column.metricId ?? column.id) ?? null;
    }),
  };
}

/** Feature 067: the CSV id of a column — a share is `pct_<metric>` so a spreadsheet can average. */
export function csvColumn(column: DataColumn): CsvColumn {
  if (column.shareOf) return { id: `pct_${column.shareOf}`, label: `pct_${column.shareOf}` };
  return { id: column.id, label: column.label };
}

/** Feature 067: one CSV row; a share leaves as a fraction (`0.073`), the display shows `7,3 %`. */
export function csvRow(model: DataTableModel, row: DataRow): Record<string, CsvValue> {
  return Object.fromEntries(model.columns.map((column, index) => {
    const value = row.values[index];
    if (column.shareOf) {
      return [`pct_${column.shareOf}`, typeof value === "number" ? value / 100 : null];
    }
    return [column.id, value];
  }));
}

/** The display string of one cell, in the report's formats. */
export function formatCell(
  value: string | number | null,
  column: DataColumn,
  currency: string,
  grain = "day",
): string {
  if (column.format === "bucket") return typeof value === "string" ? formatBucket(value, grain) : "—";
  if (column.kind === "dimension" || column.kind === "derived" && column.format === undefined) {
    return value === null || value === undefined ? "—" : String(value);
  }
  return formatValue(value, column.format as MetricFormat | undefined, currency);
}

export { selected };
