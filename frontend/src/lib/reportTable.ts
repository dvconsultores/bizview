import type { ReportData, ReportDefinition, WebComponent } from "../api/types";
import { componentView } from "../components/report/LayoutRenderer";
import { VIEW_CARD_PREFIX } from "../components/report/ReportViews";
import { cardTitle } from "./cardTitle";
import { localized } from "./labels";

/**
 * Feature 064: the view, component and title behind a `?tabla=` id.
 *
 * Shared by the signed-in report page, the public share link (018) and the widget (065), so all
 * three open the same table for the same card. Copy/CSV decisions stay with the caller.
 */
export function tableEntry(id: string, data: ReportData, report: ReportDefinition) {
  if (report.interactions?.data_table === false) return null;
  if (id.startsWith(VIEW_CARD_PREFIX)) {
    const view = data.views[Number(id.slice(VIEW_CARD_PREFIX.length))];
    if (!view || view.error || view.empty) return null;
    const title = ("title" in view && localized(view as { title?: string }, "title"))
      || (view.type === "ranking" ? localized(view, "label") : undefined)
      || localized(report, "title");
    return { view, title };
  }
  const component = (report.layout?.web?.components ?? []).find((entry) => entry.id === id);
  if (!component || component.data_table === false) return null;
  const base = component.view ? data.views.find((view) => view.id === component.view) : undefined;
  if (!base || base.error || base.empty) return null;
  return {
    view: componentView(component, base, data),
    component,
    title: cardTitle(report, id, base as { title?: string }) ?? localized(report, "title"),
  };
}

/** Feature 067: how a `?tabla=` id names a view to the engine's paged table payload. */
export interface TableTarget {
  view?: string;
  viewIndex?: number;
  component?: WebComponent;
  type: "ranking" | "table";
  title: string;
}

/** Feature 067: the dialog opens descending by default; the negatives legend asks for ascending. */
export interface TableOpenOptions {
  dir?: "asc" | "desc";
}

/**
 * Feature 067: the view id (or its position) a component or a default card binds, so the table
 * dialog can ask the engine for the complete, paged result. `null` when there is no such view —
 * a KPI or a trend keeps the in-memory table of feature 064.
 */
export function tableTarget(
  id: string,
  data: ReportData,
  report: ReportDefinition,
): TableTarget | null {
  const views = report.views ?? [];
  const prefix = (view: ReportData["views"][number]): "ranking" | "table" | null =>
    view.type === "ranking" || view.type === "table" ? view.type : null;
  if (id.startsWith(VIEW_CARD_PREFIX)) {
    const index = Number(id.slice(VIEW_CARD_PREFIX.length));
    const view = data.views[index];
    const type = view ? prefix(view) : null;
    if (!view || !type || view.error || view.empty) return null;
    const title = ("title" in view && localized(view as { title?: string }, "title"))
      || (view.type === "ranking" ? localized(view, "label") : undefined)
      || localized(report, "title");
    return { view: view.id, viewIndex: index, type, title };
  }
  const component = (report.layout?.web?.components ?? []).find((entry) => entry.id === id);
  if (!component?.view) return null;
  const view = data.views.find((entry) => entry.id === component.view);
  const type = view ? prefix(view) : null;
  if (!view || !type) return null;
  const viewIndex = views.findIndex((entry) => entry.id === component.view);
  return {
    view: component.view,
    viewIndex: viewIndex >= 0 ? viewIndex : undefined,
    component,
    type,
    title: cardTitle(report, id) ?? localized(report, "title"),
  };
}
