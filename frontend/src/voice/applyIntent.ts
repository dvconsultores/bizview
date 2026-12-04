/** Turn a server-validated voice intent into the dashboard's URL state (feature 069).
 *
 * This is the only bridge between voice and the report page: the same `ReportSelection` Parámetros,
 * Filtros and cross-filter write, so a spoken change is shareable, undoable with Back and honoured
 * by PDF/CSV. Nothing here trusts the transcript; `resolved` was checked against the definition and
 * the user's access by the backend.
 */
import type { CompareMode, PeriodPreset, ReportDefinition } from "../api/types";
import type { ReportSelection } from "../lib/reportQuery";
import type { ResolvedIntent } from "./types";

export interface VoiceView {
  maximized: string | null;
  table: string | null;
}

export interface VoiceApplication {
  selection: ReportSelection;
  maximized: string | null | undefined;
  table: string | null | undefined;
  navigate: string | null;
}

function copySelection(selection: ReportSelection): ReportSelection {
  return {
    ...selection,
    filters: Object.fromEntries(
      Object.entries(selection.filters).map(([key, values]) => [key, [...values]]),
    ),
  };
}

function queryOf(selection: ReportSelection): string {
  const params = new URLSearchParams();
  params.set("period", selection.period);
  params.set("compare", selection.compare);
  if (selection.period === "custom") {
    if (selection.from) params.set("from", selection.from);
    if (selection.to) params.set("to", selection.to);
  }
  if (selection.compare === "custom") {
    if (selection.compareFrom) params.set("compare_from", selection.compareFrom);
    if (selection.compareTo) params.set("compare_to", selection.compareTo);
  }
  for (const dimension of Object.keys(selection.filters).sort()) {
    for (const value of selection.filters[dimension] ?? []) {
      params.append(`filter.${dimension}`, value);
    }
  }
  return params.toString();
}

export function applyVoiceIntent(
  resolved: ResolvedIntent,
  def: ReportDefinition,
  current: ReportSelection,
  view: VoiceView,
): VoiceApplication {
  const selection = copySelection(current);
  let maximized: string | null | undefined;
  let table: string | null | undefined;

  if (resolved.period) {
    selection.period = resolved.period.preset as PeriodPreset;
    if (selection.period === "custom") {
      selection.from = resolved.period.from;
      selection.to = resolved.period.to;
    } else {
      selection.from = "";
      selection.to = "";
    }
  }
  if (resolved.compare) {
    selection.compare = resolved.compare.mode as CompareMode;
    if (selection.compare === "custom") {
      selection.compareFrom = resolved.compare.from ?? "";
      selection.compareTo = resolved.compare.to ?? "";
    } else {
      delete selection.compareFrom;
      delete selection.compareTo;
    }
  }

  if (resolved.clear) selection.filters = {};
  for (const filter of resolved.filters) {
    if (!def.dimensions[filter.dimension]) continue;
    selection.filters[filter.dimension] = [...filter.values].slice(0, 50);
  }
  for (const filter of resolved.unfilter) {
    if (!def.dimensions[filter.dimension]) continue;
    if (filter.values.length === 0) {
      delete selection.filters[filter.dimension];
    } else {
      const remaining = (selection.filters[filter.dimension] ?? []).filter(
        (value) => !filter.values.includes(value),
      );
      if (remaining.length === 0) delete selection.filters[filter.dimension];
      else selection.filters[filter.dimension] = remaining;
    }
  }

  if (resolved.action === "maximize" || resolved.action === "next"
      || resolved.action === "previous") {
    if (resolved.component) {
      maximized = resolved.component.id;
      if (view.table && view.maximized === view.table) table = resolved.component.id;
    }
  } else if (resolved.action === "table") {
    if (resolved.component) table = resolved.component.id;
  } else if (resolved.action === "close") {
    maximized = null;
    table = null;
  } else if (resolved.action === "open" && resolved.dashboard) {
    const query = queryOf(selection);
    return {
      selection,
      maximized: undefined,
      table: undefined,
      navigate: query ? `${resolved.dashboard.path}?${query}` : resolved.dashboard.path,
    };
  }

  return { selection, maximized, table, navigate: null };
}
