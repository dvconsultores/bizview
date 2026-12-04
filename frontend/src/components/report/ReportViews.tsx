import { memo } from "react";
import { csvFileName, downloadCsv, toCsv } from "../../lib/csv";
import { viewDataTable } from "../../lib/dataTable";
import { CardActionsProvider } from "./CardActions";
import type { ReportData, ReportDefinition, ReportView } from "../../api/types";
import { useT } from "../../i18n";
import { localized } from "../../lib/labels";
import { DataTable } from "./DataTable";
import { NoDataCard, RenderErrorCard } from "./RenderErrorCard";
import { KpiGrid } from "./KpiGrid";
import { LayoutRenderer } from "./LayoutRenderer";
import { RankingTable } from "./RankingTable";
import { TrendChart } from "./TrendChart";
import type { LayoutParamsWiring } from "./LayoutBlocks";
import type { TableOpenOptions } from "../../lib/reportTable";
import { cardCrossFilter, type CrossFilterState } from "./crossFilter";

/** Feature 056: the id a default view card uses for `?ampliar=`; a layout uses the component id. */
export const VIEW_CARD_PREFIX = "view-";

interface CardProps {
  data: ReportData;
  def: ReportDefinition;
  kpiSize?: "normal" | "tv";
  csvBase?: string;
  params?: LayoutParamsWiring;
  crossFilter?: CrossFilterState;
  onMaximize?: (id: string) => void;
  /** Feature 064: opens a default card's rows as a table. Feature 067: ascending on request. */
  onViewAsTable?: (id: string, options?: TableOpenOptions) => void;
  /** Feature 056b: this card is the one the dialog draws. */
  maximized?: boolean;
  /** Feature 072: the report page's persisted table comparison switch. */
  tableCompare?: boolean;
  onTableCompareChange?: (enabled: boolean) => void;
}

/** Feature 063: a default card keeps its own dimension while it is cross-filtered.
 *
 * 063b: the payload carries a source view only for the card that was clicked, and the engine drops
 * every dimension that card owns, so the first source view this view has is the right one. */
export function sourceView(view: ReportView, data: ReportData, crossFilter?: CrossFilterState): ReportView {
  if (!crossFilter?.enabled || !view.id) return view;
  const used = view.type === "ranking"
    ? [view.dimension]
    : view.type === "table"
      ? view.columns.filter((column) => column.kind === "dimension").map((column) => column.id)
      : [];
  for (const dimension of Object.keys(crossFilter.filters)) {
    if (!used.includes(dimension)) continue;
    const source = data.source_views?.[dimension]?.[view.id];
    if (source) return source;
  }
  return view;
}

/** One payload view as a card; `id` is what the full-screen dialog needs to find it again. */
function ViewCard({ index, view, card }: { index: number; view: ReportView; card: CardProps }) {
  const { data, def, kpiSize = "normal", csvBase, crossFilter, onMaximize, onViewAsTable, maximized,
    tableCompare, onTableCompareChange } = card;
  const shown = sourceView(view, data, crossFilter);
  const compared = !!data.selection.previous;
  const id = `${VIEW_CARD_PREFIX}${index}`;
  // Feature 063b: the card knows it is the one that was clicked, so only it is computed without
  // its own dimension's filter.
  const scoped = cardCrossFilter(crossFilter, id);
  const table = onViewAsTable && def.interactions?.data_table !== false && !shown.error && !shown.empty
    ? () => onViewAsTable(id) : undefined;
  const maximize = onMaximize ? () => onMaximize(id) : undefined;

  // Feature 038: a view that failed (or came back empty) is its own card; the rest still draws.
  if (view.error) return <RenderErrorCard error={view.error} />;
  if (view.empty) return <NoDataCard error={view.empty} />;
  if (shown.type === "kpis") {
    return <KpiGrid items={shown.items} currency={def.currency} compared={compared} size={kpiSize}
                    maximized={maximized} />;
  }
  if (shown.type === "trend") {
    return <TrendChart view={shown} currency={def.currency} maximized={maximized} />;
  }
  if (shown.type === "ranking") {
    return (
      <RankingTable view={shown} currency={def.currency} compared={compared}
                    better={def.metrics[shown.metric]?.better ?? "higher"}
                    csvFileBase={kpiSize === "normal" ? csvBase : undefined}
                    onMaximize={maximize} onViewAsTable={table} maximized={maximized}
                    crossFilter={scoped} />
    );
  }
  return (
    <DataTable view={shown} currency={def.currency}
               csvFileBase={kpiSize === "normal" ? csvBase : undefined}
               onMaximize={maximize} onViewAsTable={table} maximized={maximized}
               crossFilter={scoped} tableCompare={tableCompare}
               onTableCompareChange={onTableCompareChange}
               metricBetter={(id) => def.metrics[id]?.better ?? "higher"} />
  );
}

/** The views of a report payload, shared by the report screen, the TV layout and the preview. */
function ReportViewsView({ data, def, kpiSize = "normal", csvBase, params, crossFilter, onMaximize, onViewAsTable, tableCompare, onTableCompareChange }: CardProps) {
  const t = useT();

  // Feature 026: a declared layout composes the dashboard; without one the payload order stands.
  if (def.layout?.web) {
    return (
      <LayoutRenderer
        layout={def.layout.web}
        data={data}
        def={def}
        size={kpiSize}
        csvBase={kpiSize === "normal" ? csvBase : undefined}
        params={params}
        crossFilter={crossFilter}
        onMaximize={onMaximize}
        onViewAsTable={onViewAsTable}
        tableCompare={tableCompare}
        onTableCompareChange={onTableCompareChange}
      />
    );
  }

  const card = { data, def, kpiSize, csvBase, params, crossFilter, onMaximize, onViewAsTable,
    tableCompare, onTableCompareChange };
  return (
    <>
      {data.views.map((view, index) => {
        const id = `${VIEW_CARD_PREFIX}${index}`;
        const title = ("title" in view && localized(view as { title?: string }, "title")) || t.reportParams.detailTitle;
        // Convergence of 056/064: the toolbar lives in the card's own header, so it never spreads
        // across the top-right corner nor covers the title.
        const model = viewDataTable(sourceView(view, data, crossFilter), { def, filters: crossFilter?.filters });
        const exportCsv = model ? () => downloadCsv(csvFileName(model.title), toCsv(
          model.columns.map((column) => ({ id: column.id, label: column.label })),
          model.rows.map((row) => Object.fromEntries(
            model.columns.map((column, i) => [column.id, row.values[i]]))),
        )) : undefined;
        return (
        <div key={view.id ?? id} className="relative h-full" data-view-id={id}
             tabIndex={onViewAsTable ? -1 : undefined}
             onDoubleClick={(event) => {
               const target = event.target as Element;
               if (def.interactions?.data_table === false
                 || target.closest('button, a, input, textarea, select, [role="button"]')) return;
               onViewAsTable?.(id);
             }}
             onKeyDown={(event) => {
               if (def.interactions?.data_table === false || (event.key !== "t" && event.key !== "T")) return;
               const target = event.target as Element;
               if (target.closest('input, textarea, select, [role="button"]')) return;
               event.preventDefault();
               onViewAsTable?.(id);
             }}>
          <CardActionsProvider value={{
            id,
            title: model?.title ?? title,
            onDownloadCsv: exportCsv,
            onMaximize: onMaximize ? () => onMaximize(id) : undefined,
            onViewAsTable: onViewAsTable && def.interactions?.data_table !== false
              ? () => onViewAsTable(id) : undefined,
          }}>
            <ViewCard index={index} view={view} card={card} />
          </CardActionsProvider>
        </div>
        );
      })}
    </>
  );
}

/** Feature 073: an automatic refresh that skipped `setData` must not re-render the cards. `memo`
 * keeps the whole dashboard out of the parent's re-render when its props are unchanged. */
export const ReportViews = memo(ReportViewsView);

/** One default view, rendered alone: what the full-screen dialog draws for a `view-<n>` id. */
export function SingleView({ index, data, def, csvBase, params, crossFilter }: Omit<CardProps, "onMaximize" | "onViewAsTable" | "kpiSize"> & {
  index: number;
}) {
  const view = data.views[index];
  if (!view) return null;
  return <ViewCard index={index} view={view} card={{ data, def, csvBase, params, crossFilter, maximized: true }} />;
}
