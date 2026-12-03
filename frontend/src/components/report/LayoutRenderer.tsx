import type {
  ColorRole,
  ReportData,
  ReportDefinition,
  ReportImageSet,
  ReportView,
  TrendPoint,
  WebComponent,
  WebLayout,
} from "../../api/types";
import { Maximize2, Table2 } from "lucide-react";
import { formatBucket } from "../../lib/numbers";
import { cardTitle } from "../../lib/cardTitle";
import { csvFileName, downloadCsv, toCsv } from "../../lib/csv";
import { viewDataTable } from "../../lib/dataTable";
import type { TableOpenOptions } from "../../lib/reportTable";
import { localized } from "../../lib/labels";
import { useT } from "../../i18n";
import { CardMenu } from "./CardMenu";
import { DataTable } from "./DataTable";
import { KpiGrid } from "./KpiGrid";
import { FiltersBlock, SpacerBlock, TextBlock, type LayoutParamsWiring } from "./LayoutBlocks";
import { componentRoles, roleAt } from "./layoutRoles";
import { NoDataCard, RenderErrorCard } from "./RenderErrorCard";
import { AssetGrid } from "./tiles/AssetGrid";
import { GaugeTile } from "./tiles/GaugeTile";
import { IndexTile } from "./tiles/IndexTile";
import { ShareTile } from "./tiles/ShareTile";
import { AreaChart } from "./charts/AreaChart";
import { BarChart } from "./charts/BarChart";
import { LineChart } from "./charts/LineChart";
import { PieChart } from "./charts/PieChart";
import { toNumber, type ChartCategory, type ChartFrame, type ChartSecondary, type ChartSeries } from "./charts/series";
import { cardCrossFilter, type CrossFilterState } from "./crossFilter";

/** Feature 026: renders a `layout.web` (contracts/layout-web.md). One column on phones, `span`
 * columns of 12 from the md breakpoint, declared order as the DOM order (constitution 2.1).
 * Nothing is `eval`ed and no component reads a URL, an HTML string or a colour literal. */

type Table = Extract<ReportView, { type: "table" }>;

const SPAN: Record<number, string> = {
  1: "md:col-span-1",
  2: "md:col-span-2",
  3: "md:col-span-3",
  4: "md:col-span-4",
  5: "md:col-span-5",
  6: "md:col-span-6",
  7: "md:col-span-7",
  8: "md:col-span-8",
  9: "md:col-span-9",
  10: "md:col-span-10",
  11: "md:col-span-11",
  12: "md:col-span-12",
};

const GUTTER: Record<string, string> = { sm: "gap-3", md: "gap-5", lg: "gap-8" };

/** The component catalogue (data-model §3). An unknown type is an error card, never a blank cell. */
const VIEW_TYPES: readonly string[] = ["kpi", "line", "area", "bar", "pie", "donut", "table",
                                       "gauge", "share", "index", "asset"];

/** Feature 056: the smallest a card may be, so a KPI never collapses and charts stay readable. */
const MIN_HEIGHT: Record<string, number> = {
  kpi: 150, line: 320, area: 320, bar: 320, pie: 320, donut: 320,
};

const DEFAULT_TOP_N = 6;
const DEFAULT_PAGE_SIZE = 25;

export interface LayoutRendererProps {
  layout: WebLayout;
  data: ReportData;
  def: ReportDefinition;
  size?: "normal" | "tv";
  csvBase?: string;
  /** The report screen's own filter wiring, so a `filters` component reuses the same controls. */
  params?: LayoutParamsWiring;
  /** Feature 063: click-to-filter state, shared by every data card. */
  crossFilter?: CrossFilterState;
  /** Feature 056: opens the card full screen; the screen owns `?ampliar=` so it can be shared. */
  onMaximize?: (id: string) => void;
  /** Feature 064: opens the card's rows as a table; the screen owns `?tabla=`. */
  onViewAsTable?: (id: string, options?: TableOpenOptions) => void;
  /** Feature 056b: the grid and its single cell stretch to the container (the dialog). */
  fill?: boolean;
  /** Feature 056b: the card is drawn inside the dialog: no own title, no menu, no chrome. */
  maximized?: boolean;
}

export function LayoutRenderer({
  layout,
  data,
  def,
  size = "normal",
  csvBase,
  params,
  crossFilter,
  onMaximize,
  onViewAsTable,
  fill = false,
  maximized = false,
}: LayoutRendererProps) {
  const t = useT();
  const components = layout.components ?? [];
  if (components.length === 0) return null;

  return (
    <div className={`grid grid-cols-1 md:grid-cols-12 ${GUTTER[layout.gutter ?? "md"] ?? GUTTER.md}${fill ? " h-full min-h-0" : ""}`} data-testid="layout-grid">
      {components.map((component, index) => {
        const base = resolveView(component, data);
        const shown = base ? componentView(component, base, data, crossFilter) : null;
        const title = cardTitle(def, component.id) ?? component.type;
        const model = shown ? viewDataTable(shown, { component, def, filters: crossFilter?.filters }) : null;
        const tableAllowed = !!model && !maximized && def.interactions?.data_table !== false
          && component.data_table !== false && !!onViewAsTable;
        const ownMenu = component.type === "table";
        const exportCsv = () => {
          if (!model) return;
          downloadCsv(csvFileName(model.title), toCsv(
            model.columns.map((column) => ({ id: column.id, label: column.label })),
            model.rows.map((row) => Object.fromEntries(
              model.columns.map((column, i) => [column.id, row.values[i]]))),
          ));
        };
        const openTable = tableAllowed ? () => onViewAsTable?.(component.id) : undefined;
        // Feature 067: the caption's negatives sentence opens the table ascending, returns first.
        const openNegatives = tableAllowed
          ? () => onViewAsTable?.(component.id, { dir: "asc" })
          : undefined;
        return (
        <div
          key={`${component.id}-${index}`}
          className={`group/cell relative min-w-0 ${fill ? "h-full" : "h-full"} ${SPAN[clampSpan(component)]}${TILE_TYPES.has(component.type) && component.span === undefined ? " xl:col-span-3" : ""}`}
          style={MIN_HEIGHT[component.type] ? { minHeight: MIN_HEIGHT[component.type] } : undefined}
          data-layout-id={component.id}
          data-layout-type={component.type}
          data-layout-span={clampSpan(component)}
          tabIndex={openTable ? -1 : undefined}
          onDoubleClick={(event) => {
            const target = event.target as Element;
            if (target.closest('button, a, input, textarea, select, [role="button"]')) return;
            openTable?.();
          }}
          onKeyDown={(event) => {
            if (!openTable || (event.key !== "t" && event.key !== "T")) return;
            const target = event.target as Element;
            if (target.closest('input, textarea, select, [role="button"]')) return;
            event.preventDefault();
            openTable();
          }}
        >
          <Component component={component} data={data} def={def} size={size} csvBase={csvBase}
                     params={params} crossFilter={crossFilter} maximized={maximized}
                     onViewAsTable={tableAllowed ? openTable : undefined}
                     onViewNegatives={openNegatives}
                     onMaximize={maximized ? undefined : onMaximize ? () => onMaximize(component.id) : undefined} />
          {!maximized && (tableAllowed || onMaximize || !ownMenu) && MAXIMIZABLE.has(component.type) ? (
            // Feature 068: one rail, one tab order. Cards reserve its width (charts, KPI, tables) or
            // a top band (tiles) below 640 px, so the ring can no longer cover these 44 px targets.
            <span data-card-actions=""
                  className="absolute right-1 top-1 z-10 flex items-center gap-1 opacity-80 transition-opacity group-hover/cell:opacity-100">
              {tableAllowed ? (
                <button type="button" onClick={openTable}
                        aria-label={t.reportParams.dataTable.title(title)}
                        title={t.reportParams.dataTable.action}
                        data-table-action={component.id}
                        className="hidden h-11 w-11 items-center justify-center rounded-lg text-ink-faint hover:bg-subtle hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus sm:inline-flex">
                  <Table2 className="h-5 w-5" aria-hidden />
                </button>
              ) : null}
              {!ownMenu ? (
                <CardMenu title={title} onDownloadCsv={exportCsv}
                          onViewAsTable={openTable}
                          onMaximize={onMaximize ? () => onMaximize(component.id) : undefined} />
              ) : null}
              {onMaximize ? (
                <button type="button" onClick={() => onMaximize(component.id)}
                        aria-label={t.layout.maximize(title)}
                        title={t.layout.maximize(title)}
                        data-maximize={component.id}
                        className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-ink-faint hover:bg-subtle hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
                  <Maximize2 className="h-5 w-5" aria-hidden />
                </button>
              ) : null}
            </span>
          ) : null}
        </div>
        );
      })}
    </div>
  );
}

const TILE_TYPES = new Set(["gauge", "share", "index"]);

/** Every card that draws data can be opened full screen; text, filters and spacers cannot. */
const MAXIMIZABLE = new Set([...VIEW_TYPES, "asset"]);

function clampSpan(component: WebComponent): number {
  const value = component.span;
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 12
    ? value
    : TILE_TYPES.has(component.type)
      ? 6
      : 12;
}

/** A component binds to a payload view by its declared id and by nothing else. */
function resolveView(component: WebComponent, data: ReportData): ReportView | null {
  if (!component.view) return null;
  return data.views.find((view) => view.id === component.view) ?? null;
}

function ErrorCard({ message, component, code = "dataset_missing", type, reference }: {
  message: string;
  component: string;
  code?: "layout_component_unknown" | "dataset_missing";
  type?: string;
  reference?: string;
}) {
  return (
    <RenderErrorCard error={{ code, message, reference, component, type }} />
  );
}

/** Feature 063b: the layout's validation warnings are not drawn here — they belong to the project
 * editor's «Problemas» panel and never reach a viewer or a share link. */
function Component({
  component,
  data,
  def,
  size,
  csvBase,
  params,
  crossFilter,
  onMaximize,
  onViewAsTable,
  onViewNegatives,
  maximized,
}: {
  component: WebComponent;
  data: ReportData;
  def: ReportDefinition;
  size: "normal" | "tv";
  csvBase?: string;
  params?: LayoutParamsWiring;
  crossFilter?: CrossFilterState;
  onMaximize?: () => void;
  onViewAsTable?: () => void;
  /** Feature 067: the pie/donut negatives legend opens the complete table ascending. */
  onViewNegatives?: () => void;
  maximized?: boolean;
}) {
  const t = useT();

  if (component.type === "text") return <TextBlock component={component} />;
  if (component.type === "spacer") return <SpacerBlock component={component} />;
  if (component.type === "filters") {
    return <FiltersBlock component={component} def={def} data={data} params={params} />;
  }
  if (!VIEW_TYPES.includes(component.type)) {
    return (
      <ErrorCard code="layout_component_unknown" component={component.id} type={component.type}
                 reference={data.render_reference}
                 message={t.layout.errorCard(component.id, component.type)} />
    );
  }

  const resolved = resolveView(component, data);
  if (!resolved) {
    return (
      <ErrorCard component={component.id} reference={data.render_reference}
                 message={t.layout.missingView(component.id, component.view ?? "")} />
    );
  }
  const view = componentView(component, resolved, data, crossFilter);
  // Feature 063b: the marks credit this component as the source of the dimension they filter.
  const interactive = component.cross_filter === false
    ? undefined
    : cardCrossFilter(crossFilter, component.id);
  // Feature 038: the engine names what failed; the component shows that card, not a blank cell.
  if (view.error) return <RenderErrorCard error={view.error} />;
  if (view.empty) return <NoDataCard error={view.empty} />;

  switch (component.type) {
    case "gauge":
    case "share":
    case "index": {
      if (view.type !== "kpis") {
        return (
          <ErrorCard component={component.id} type={component.type}
                     reference={data.render_reference}
                     message={t.layout.errorCard(component.id, component.type)} />
        );
      }
      if (component.type === "gauge") return <GaugeTile component={component} items={view.items} />;
      if (component.type === "share") return <ShareTile component={component} items={view.items} />;
      return <IndexTile component={component} items={view.items} />;
    }
    case "asset": {
      if (view.type !== "table") {
        return (
          <ErrorCard component={component.id} type={component.type}
                     reference={data.render_reference}
                     message={t.layout.errorCard(component.id, component.type)} />
        );
      }
      const titleColumn = Array.isArray(component.columns) ? component.columns[1] : undefined;
      return <AssetGrid component={component} view={view} image={imageSet(def, component)}
                        dimension={titleColumn && def.dimensions[titleColumn] ? titleColumn : undefined}
                        secondary={secondaryMetric(component, view)}
                        crossFilter={interactive} />;
    }
    case "kpi":
      return <KpiComponent component={component} view={view} data={data} def={def} size={size}
                           maximized={maximized} />;
    case "line":
    case "area":
    case "bar":
    case "pie":
    case "donut":
      return <ChartComponent component={component} view={view} def={def} maximized={maximized}
                             crossFilter={interactive}
                             onViewNegatives={onViewNegatives}
                             dimension={resolvedDimension(component, view)} />;
    case "table":
      return <TableComponent component={component} view={view} def={def} csvBase={csvBase}
                             size={size} onMaximize={onMaximize} onViewAsTable={onViewAsTable}
                             maximized={maximized} crossFilter={interactive} />;
    default:
      return (
        <ErrorCard code="layout_component_unknown" component={component.id} type={component.type}
                   reference={data.render_reference}
                   message={t.layout.errorCard(component.id, component.type)} />
      );
  }
}

/** The category dimension of a view (ranking's dimension; table's first dimension column). */
function resolvedDimension(component: WebComponent, view: ReportView): string | undefined {
  if (view.type === "ranking") return view.dimension;
  if (view.type === "table") {
    const wanted = component.x ?? component.category;
    return wanted ?? view.columns.find((column) => column.kind === "dimension")?.id;
  }
  return undefined;
}

function viewUsesDimension(component: WebComponent, view: ReportView, dimension: string): boolean {
  if (view.type === "ranking") return view.dimension === dimension;
  if (view.type === "table") {
    const wanted = component.columns?.length ? component.columns : view.columns.map((c) => c.id);
    return wanted.includes(dimension);
  }
  return false;
}

/** Feature 063: `ignore` uses the unfiltered-by-cross view; the source chart keeps its dimension. */
export function componentView(
  component: WebComponent,
  view: ReportView,
  data: ReportData,
  crossFilter?: CrossFilterState,
): ReportView {
  if (!crossFilter?.enabled || component.cross_filter === false) return view;
  const id = view.id;
  if (component.cross_filter === "ignore") {
    return (id && data.ignore_views?.[id]) || view;
  }
  for (const dimension of Object.keys(crossFilter.filters)) {
    if (!viewUsesDimension(component, view, dimension)) continue;
    const source = id ? data.source_views?.[dimension]?.[id] : undefined;
    if (source) return source;
  }
  return view;
}

/** Feature 044: the set a component names, or `undefined` when it names none or an unknown one. */
function imageSet(def: ReportDefinition, component: WebComponent): ReportImageSet | undefined {
  if (!component.image) return undefined;
  return def.images?.[component.image];
}

/** A table draws the image in the cell of the column the set is keyed by; no such column, no image. */
function tableImage(
  def: ReportDefinition,
  component: WebComponent,
): { set: ReportImageSet; column: string } | undefined {
  const set = imageSet(def, component);
  if (!set || !set.key || !component.view) return undefined;
  return { set, column: set.key };
}

function KpiComponent({
  component,
  view,
  data,
  def,
  size,
  maximized,
}: {
  component: WebComponent;
  view: ReportView;
  data: ReportData;
  def: ReportDefinition;
  size: "normal" | "tv";
  maximized?: boolean;
}) {
  const t = useT();
  if (view.type !== "kpis") {
    return <ErrorCard component={component.id} reference={data.render_reference}
                      message={t.layout.viewShape(component.id, component.view ?? "")} />;
  }
  if (component.metric && !view.items.some((item) => item.metric === component.metric)) {
    return <ErrorCard component={component.id} reference={data.render_reference}
                      message={t.layout.missingMetric(component.id, component.metric)} />;
  }

  // The sparkline needs a series, which a KPI view does not carry: the trend view of the same
  // metric provides it (a report that shows both is the usual shape).
  const sparkline = component.sparkline
    ? view.items
        .map((item) => ({ metric: item.metric, points: trendPoints(item.metric, data) }))
        .filter((entry): entry is { metric: string; points: TrendPoint[] } => entry.points !== null)
    : undefined;

  return (
    <KpiGrid
      mode="single"
      maximized={maximized}
      items={view.items}
      currency={def.currency}
      compared={component.delta !== "none" && Boolean(data.selection.previous)}
      size={size}
      metric={component.metric}
      sparkline={sparkline}
      sparklineRole={roleAt(componentRoles(component), 0)}
      image={imageSet(def, component)}
    />
  );
}

function trendPoints(metric: string, data: ReportData): TrendPoint[] | null {
  const trend = data.views.find((view) => view.type === "trend" && view.metric === metric);
  // Feature 038: a trend with an error card carries no series to spark.
  return trend && trend.type === "trend" && !trend.error ? trend.points : null;
}

function viewTitle(view: ReportView): string | undefined {
  if (view.type === "trend") return localized(view, "label");
  if (view.type === "ranking") return localized(view, "title") ?? localized(view, "label");
  if (view.type === "table") return localized(view, "title") ?? undefined;
  return undefined;
}

/** Feature 065: the primary metric a component draws, for the share denominator. */
function primaryMetric(component: WebComponent, view: ReportView): string | undefined {
  if (component.value) return component.value;
  if (component.series && component.series.length > 0) return component.series[0];
  if (view.type === "ranking" || view.type === "trend") return view.metric;
  return undefined;
}

/** Feature 065: the second metric, read from the bound view the payload already carries. */
function secondaryMetric(component: WebComponent, view: ReportView): ChartSecondary | undefined {
  const id = component.secondary;
  if (!id) return undefined;
  if (view.type === "ranking") {
    if (view.secondary !== id) return undefined;
    return {
      id,
      label: localized(view, "secondary_label") ?? id,
      format: view.secondary_format ?? "number",
      values: view.items.map((item) => item.secondary_value ?? null),
      total: view.total?.[id] ?? null,
    };
  }
  if (view.type === "table") {
    const column = view.columns.find((entry) => entry.id === id && entry.kind === "metric");
    if (!column) return undefined;
    return {
      id,
      label: localized(column, "label"),
      format: column.format ?? "number",
      values: view.rows.map((row) => toNumber(row[id])),
      total: view.total?.[id] ?? null,
    };
  }
  return undefined;
}

function chartFrame(component: WebComponent, view: ReportView, def: ReportDefinition, fallbackTitle: string): ChartFrame {
  const primary = primaryMetric(component, view);
  const total = (view.type === "ranking" || view.type === "table") && primary
    ? view.total?.[primary] ?? null
    : null;
  return {
    title: localized(component, "title") ?? viewTitle(view) ?? fallbackTitle,
    summary: localized(view, "summary") ?? "",
    showSummary: component.summary !== false,
    currency: def.currency,
    total,
    secondary: secondaryMetric(component, view),
  };
}

interface ChartData {
  categories: ChartCategory[];
  series: ChartSeries[];
  /** True when the categories are an ordered time axis (a trend view), which is what a line needs. */
  ordered: boolean;
}

function buildChartData(
  component: WebComponent,
  view: ReportView,
  roles: ColorRole[],
  previousLabel: string,
): ChartData | { problem: string } | { shape: true } {
  if (view.type === "trend") {
    const declared = component.series;
    if (declared && declared.length > 0 && declared[0] !== view.metric) {
      return { problem: declared[0] };
    }
    const hasPrevious = view.points.some((point) => point.previous !== undefined);
    const series: ChartSeries[] = [
      {
        id: view.metric,
        label: localized(view, "label"),
        values: view.points.map((point) => point.value),
        format: view.format,
        role: roleAt(roles, 0),
      },
    ];
    if (hasPrevious) {
      series.push({
        id: `${view.metric}:previous`,
        label: previousLabel,
        values: view.points.map((point) => point.previous ?? null),
        format: view.format,
        role: roleAt(roles, 1),
        dashed: true,
      });
    }
    return {
      categories: view.points.map((point) => ({
        key: point.bucket,
        label: formatBucket(point.bucket, view.grain),
      })),
      series,
      ordered: true,
    };
  }

  if (view.type === "ranking") {
    if (component.value && component.value !== view.metric) return { problem: component.value };
    if (component.series && component.series.length > 0 && component.series[0] !== view.metric) {
      return { problem: component.series[0] };
    }
    if (component.category && component.category !== view.dimension) return { problem: component.category };
    return {
      categories: view.items.map((item, index) => ({
        key: `${item.key ?? ""}-${index}`,
        label: item.key === null || item.key === undefined ? "—" : String(item.key),
        value: item.filter === null || item.filter === undefined
          ? (item.key === null || item.key === undefined ? null : String(item.key))
          : String(item.filter),
      })),
      series: [
        {
          id: view.metric,
          label: localized(view, "label"),
          values: view.items.map((item) => item.value),
          format: view.format,
          role: roleAt(roles, 0),
        },
      ],
      ordered: false,
    };
  }

  if (view.type === "table") {
    const dimension = view.columns.filter((column) => column.kind === "dimension");
    const metrics = view.columns.filter((column) => column.kind === "metric");
    const wanted = component.x ?? component.category;
    const category = wanted ? dimension.find((column) => column.id === wanted) : dimension[0];
    if (!category) return { problem: wanted ?? "" };
    const wantedSeries = component.series && component.series.length > 0 ? component.series : metrics.map((column) => column.id);
    const chosen: { column: (typeof metrics)[number]; role: ColorRole }[] = [];
    for (const [index, id] of wantedSeries.entries()) {
      const column = metrics.find((entry) => entry.id === id);
      if (!column) return { problem: id };
      chosen.push({ column, role: roleAt(roles, index) });
    }
    if (chosen.length === 0) return { shape: true };
    return {
      categories: view.rows.map((row, index) => ({
        key: `${row[category.id] ?? ""}-${index}`,
        label: row[category.id] === null || row[category.id] === undefined ? "—" : String(row[category.id]),
        value: row[category.id] === null || row[category.id] === undefined ? null : String(row[category.id]),
      })),
      series: chosen.map(({ column, role }) => ({
        id: column.id,
        label: localized(column, "label"),
        values: view.rows.map((row) => toNumber(row[column.id])),
        format: column.format ?? "number",
        role,
      })),
      ordered: false,
    };
  }

  return { shape: true };
}

function ChartComponent({
  component,
  view,
  def,
  maximized,
  crossFilter,
  dimension,
  onViewNegatives,
}: {
  component: WebComponent;
  view: ReportView;
  def: ReportDefinition;
  maximized?: boolean;
  crossFilter?: CrossFilterState;
  dimension?: string;
  /** Feature 067: the folded negatives line opens the complete table ascending. */
  onViewNegatives?: () => void;
}) {
  const t = useT();
  const roles = componentRoles(component);
  const built = buildChartData(component, view, roles, t.reportParams.display.previous);
  if ("shape" in built) {
    return <ErrorCard component={component.id}
                      message={t.layout.viewShape(component.id, component.view ?? "")} />;
  }
  if ("problem" in built) {
    return <ErrorCard component={component.id}
                      message={t.layout.missingMetric(component.id, built.problem)} />;
  }

  const frame = chartFrame(component, view, def, component.id);
  // A secondary the bound view does not carry is the same class of defect as a missing metric.
  if (component.secondary && !frame.secondary) {
    return <ErrorCard component={component.id}
                      message={t.layout.missingMetric(component.id, component.secondary)} />;
  }

  if (component.type === "pie" || component.type === "donut") {
    const first = built.series[0];
    return (
      <PieChart
        frame={frame}
        categories={built.categories}
        values={first.values}
        roles={roles}
        topN={clampNumber(component.top_n, 2, 12, DEFAULT_TOP_N)}
        otherLabel={localized(component, "other_label") ?? t.layout.others}
        donut={component.type === "donut"}
        format={first.format}
        emptyText={t.reportParams.display.noData}
        labels={component.labels}
        maximized={maximized}
        crossFilter={crossFilter}
        dimension={dimension}
        negatives={component.negatives === "list" ? "list" : "hide"}
        onViewNegatives={onViewNegatives}
      />
    );
  }

  if (component.type === "bar") {
    const top = component.top_n;
    const cut = typeof top === "number" && top >= 2 && built.categories.length > top;
    const categories = cut ? built.categories.slice(0, top) : built.categories;
    const series = cut
      ? built.series.map((entry) => ({ ...entry, values: entry.values.slice(0, top) }))
      : built.series;
    // Feature 065: the secondary figures follow the same cut as the categories.
    const frameCut = cut && frame.secondary
      ? { ...frame, secondary: { ...frame.secondary, values: frame.secondary.values.slice(0, top) } }
      : frame;
    return (
      <BarChart
        frame={frameCut}
        categories={categories}
        series={series}
        orientation={component.orientation ?? "vertical"}
        // `stacked` needs two or more series; with fewer it draws as the grouped bars it is.
        stacked={component.stacked === true && series.length >= 2}
        labels={component.labels === true}
        maximized={maximized}
        crossFilter={crossFilter}
        dimension={dimension}
      />
    );
  }

  if (built.ordered) {
    const props = { frame, categories: built.categories, series: built.series,
                    labels: component.labels === true, maximized };
    return component.type === "area" ? <AreaChart {...props} /> : <LineChart {...props} />;
  }

  // Validation warns about a line over a non-ordered dimension; the documented fallback is bars.
  return (
    <BarChart
      frame={frame}
      categories={built.categories}
      series={built.series}
      orientation="vertical"
      stacked={false}
      labels={component.labels === true}
      maximized={maximized}
      crossFilter={crossFilter}
      dimension={dimension}
    />
  );
}

function clampNumber(value: number | undefined, min: number, max: number, fallback: number): number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max ? value : fallback;
}

function TableComponent({
  component,
  view,
  def,
  csvBase,
  size,
  onMaximize,
  onViewAsTable,
  maximized,
  crossFilter,
}: {
  component: WebComponent;
  view: ReportView;
  def: ReportDefinition;
  csvBase?: string;
  size: "normal" | "tv";
  onMaximize?: () => void;
  onViewAsTable?: () => void;
  maximized?: boolean;
  crossFilter?: CrossFilterState;
}) {
  const t = useT();
  if (view.type !== "table") {
    return <ErrorCard component={component.id}
                      message={t.layout.viewShape(component.id, component.view ?? "")} />;
  }
  const table: Table = view;
  const emitted = table.columns.map((column) => column.id);
  const requested = component.columns && component.columns.length > 0 ? component.columns : emitted;
  const missing = requested.find((id) => !emitted.includes(id));
  if (missing) {
    return <ErrorCard component={component.id}
                      message={t.layout.missingMetric(component.id, missing)} />;
  }
  if (component.sort && !requested.includes(component.sort.by)) {
    return <ErrorCard component={component.id}
                      message={t.layout.missingMetric(component.id, component.sort.by)} />;
  }

  return (
    <DataTable
      view={table}
      currency={def.currency}
      csvFileBase={size === "normal" ? csvBase : undefined}
      title={localized(component, "title")}
      columns={requested}
      totals={component.totals === true}
      shares={component.shares === true}
      sort={component.sort}
      pageSize={clampNumber(component.page_size, 5, 200, DEFAULT_PAGE_SIZE)}
      image={tableImage(def, component)}
      onMaximize={onMaximize}
      onViewAsTable={onViewAsTable}
      maximized={maximized}
      crossFilter={crossFilter}
    />
  );
}
