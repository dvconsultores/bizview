import type { CompareMode, PeriodPreset, ReportDefinition } from "../api/types";
import { t } from "../i18n/live";

export interface ReportSelection {
  period: PeriodPreset;
  from: string;
  to: string;
  compare: CompareMode;
  /** Feature 065: the custom comparison range, carried only when `compare: "custom"`. */
  compareFrom?: string;
  compareTo?: string;
  filters: Record<string, string[]>;
}

/** Feature 065: the custom comparison range may not exceed the custom period limit. */
export const MAX_COMPARE_DAYS = 3 * 366;

export const MAX_FILTER_VALUES = 50;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function compareChoices(def: ReportDefinition): CompareMode[] {
  const deduped = Array.from(new Set<CompareMode>(def.compare.allowed));
  if (!deduped.includes(def.compare.default)) {
    deduped.unshift(def.compare.default);
  }
  if (deduped.length === 0) {
    deduped.push(def.compare.default);
  }
  return deduped;
}

export function defaultSelection(def: ReportDefinition): ReportSelection {
  return {
    period: def.periods.default,
    from: "",
    to: "",
    compare: def.compare.default,
    filters: {},
  };
}

export function parseSelection(params: URLSearchParams, def: ReportDefinition): ReportSelection {
  const allowedPeriods = new Set<PeriodPreset>(def.periods.allowed);
  allowedPeriods.add(def.periods.default);
  const periodParam = params.get("period") as PeriodPreset | null;
  const period: PeriodPreset = periodParam && allowedPeriods.has(periodParam) ? periodParam : def.periods.default;

  const allowedCompare = new Set<CompareMode>(compareChoices(def));
  const compareParam = params.get("compare") as CompareMode | null;
  const compare: CompareMode = compareParam && allowedCompare.has(compareParam) ? compareParam : def.compare.default;

  let from = "";
  let to = "";
  if (period === "custom") {
    const rawFrom = params.get("from") ?? "";
    const rawTo = params.get("to") ?? "";
    if (DATE_RE.test(rawFrom)) from = rawFrom;
    if (DATE_RE.test(rawTo)) to = rawTo;
  }

  // Feature 065: the custom comparison range round-trips with the selection.
  let compareFrom = "";
  let compareTo = "";
  if (compare === "custom") {
    const rawFrom = params.get("compare_from") ?? "";
    const rawTo = params.get("compare_to") ?? "";
    if (DATE_RE.test(rawFrom)) compareFrom = rawFrom;
    if (DATE_RE.test(rawTo)) compareTo = rawTo;
  }

  // Feature 063: a click can filter any declared dimension, not only the ones the sheet lists.
  const ids = new Set<string>(def.filters);
  for (const [key] of params) {
    if (key.startsWith("filter.")) ids.add(key.slice("filter.".length));
  }
  const filters: Record<string, string[]> = {};
  for (const id of ids) {
    if (!def.dimensions[id]) continue;
    const rawValues = params.getAll(`filter.${id}`);
    const seen = new Set<string>();
    const values: string[] = [];
    for (const raw of rawValues) {
      if (raw === "" || seen.has(raw)) continue;
      seen.add(raw);
      values.push(raw);
      if (values.length >= MAX_FILTER_VALUES) break;
    }
    if (values.length > 0) filters[id] = values;
  }

  return {
    period, from, to, compare,
    // Feature 065: the comparison dates only exist while the comparison is custom.
    ...(compare === "custom" ? { compareFrom, compareTo } : {}),
    filters,
  };
}

/** Feature 030 edge case: filter ids the URL carries that the report no longer declares. They are
 * ignored by `parseSelection`; the sheet tells the reader instead of silently dropping them. */
export function unknownFilterIds(params: URLSearchParams, def: ReportDefinition): string[] {
  const declared = new Set(Object.keys(def.dimensions));
  const unknown = new Set<string>();
  for (const [key] of params) {
    if (!key.startsWith("filter.")) continue;
    const id = key.slice("filter.".length);
    if (id && !declared.has(id)) unknown.add(id);
  }
  return [...unknown];
}

export function serializeSelection(s: ReportSelection, def?: ReportDefinition): URLSearchParams {
  const params = new URLSearchParams();
  params.set("period", s.period);
  params.set("compare", s.compare);
  if (s.period === "custom") {
    if (s.from) params.set("from", s.from);
    if (s.to) params.set("to", s.to);
  }
  if (s.compare === "custom") {
    if (s.compareFrom) params.set("compare_from", s.compareFrom);
    if (s.compareTo) params.set("compare_to", s.compareTo);
  }

  const ids = def
    ? [...def.filters, ...Object.keys(s.filters).filter((id) => !def.filters.includes(id)).sort()]
    : Object.keys(s.filters).sort();
  for (const id of ids) {
    const values = s.filters[id] ?? [];
    for (const value of values) {
      params.append(`filter.${id}`, value);
    }
  }

  return params;
}

/**
 * Feature 067: applying a cross-filter rewrites the selection from scratch, so the dialog the click
 * came from (`?tabla=`) and the maximized card (`?ampliar=`) have to be copied back or the table
 * would close instead of refreshing in place.
 */
export function preserveDialogKeys(
  next: URLSearchParams,
  params: URLSearchParams,
): URLSearchParams {
  for (const key of ["tabla", "ampliar"]) {
    const value = params.get(key);
    if (value !== null) next.set(key, value);
  }
  return next;
}

export function selectionQuery(s: ReportSelection, def?: ReportDefinition): string {
  return `?${serializeSelection(s, def).toString()}`;
}

/** Feature 063b: the card that owns each filtered dimension travels in the *data request* as
 * `source.<dimension>=<component id>`, so only that card is computed without its own dimension's
 * filter. It is never written to the address bar: a reload has no source card and every card is
 * filtered, with the chips showing the state. */
export function sourceQuery(
  sources: Record<string, string>,
  filters: Record<string, string[]>,
): string {
  const parts: string[] = [];
  for (const dimension of Object.keys(sources).sort()) {
    const card = sources[dimension];
    if (!card || (filters[dimension] ?? []).length === 0) continue;
    parts.push(`source.${encodeURIComponent(dimension)}=${encodeURIComponent(card)}`);
  }
  return parts.length > 0 ? `&${parts.join("&")}` : "";
}

export function filterOptionsQuery(s: ReportSelection, q?: string): string {
  const params = new URLSearchParams();
  params.set("period", s.period);
  if (s.period === "custom") {
    if (s.from) params.set("from", s.from);
    if (s.to) params.set("to", s.to);
  }
  params.set("compare", "none");
  const trimmedQ = q?.trim() ?? "";
  if (trimmedQ !== "") params.set("q", trimmedQ);
  return `?${params.toString()}`;
}

function arraysEqualIgnoreOrder(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const aSorted = [...a].sort();
  const bSorted = [...b].sort();
  for (let i = 0; i < aSorted.length; i++) {
    if (aSorted[i] !== bSorted[i]) return false;
  }
  return true;
}

export function sameSelection(a: ReportSelection, b: ReportSelection): boolean {
  if (a.period !== b.period) return false;
  if (a.compare !== b.compare) return false;
  if (a.period === "custom") {
    if (a.from !== b.from || a.to !== b.to) return false;
  }
  if (a.compare === "custom") {
    if ((a.compareFrom ?? "") !== (b.compareFrom ?? "")
        || (a.compareTo ?? "") !== (b.compareTo ?? "")) return false;
  }
  const keys = new Set([...Object.keys(a.filters), ...Object.keys(b.filters)]);
  for (const key of keys) {
    const aValues = a.filters[key] ?? [];
    const bValues = b.filters[key] ?? [];
    if (!arraysEqualIgnoreOrder(aValues, bValues)) return false;
  }
  return true;
}

export function countChanges(draft: ReportSelection, applied: ReportSelection): number {
  let changes = 0;
  if (draft.period !== applied.period) {
    changes += 1;
  } else if (draft.period === "custom" && (draft.from !== applied.from || draft.to !== applied.to)) {
    changes += 1;
  }
  if (draft.compare !== applied.compare) {
    changes += 1;
  } else if (draft.compare === "custom"
    && ((draft.compareFrom ?? "") !== (applied.compareFrom ?? "")
      || (draft.compareTo ?? "") !== (applied.compareTo ?? ""))) {
    changes += 1;
  }
  const keys = new Set([...Object.keys(draft.filters), ...Object.keys(applied.filters)]);
  for (const key of keys) {
    const draftValues = draft.filters[key] ?? [];
    const appliedValues = applied.filters[key] ?? [];
    if (!arraysEqualIgnoreOrder(draftValues, appliedValues)) changes += 1;
  }
  return changes;
}

export function isIncompleteCustom(s: ReportSelection): boolean {
  if (s.period === "custom" && (s.from === "" || s.to === "")) return true;
  return s.compare === "custom" && (!s.compareFrom || !s.compareTo);
}

export interface RangeErrors {
  from?: string;
  to?: string;
  compareFrom?: string;
  compareTo?: string;
}

export function validateSelection(s: ReportSelection): RangeErrors {
  const errors: RangeErrors = {};
  if (s.period === "custom") {
    if (s.from === "") errors.from = t.reportParams.fromRequired;
    if (s.to === "") errors.to = t.reportParams.toRequired;
    if (s.from !== "" && s.to !== "" && s.to < s.from) {
      errors.to = t.reportParams.toBeforeFrom;
    }
  }
  if (s.compare === "custom") {
    const from = s.compareFrom ?? "";
    const to = s.compareTo ?? "";
    if (from === "") errors.compareFrom = t.reportParams.compareFromRequired;
    if (to === "") errors.compareTo = t.reportParams.compareToRequired;
    if (from !== "" && to !== "" && to < from) {
      errors.compareTo = t.reportParams.compareToBeforeFrom;
    }
    const days = from !== "" && to !== "" && to >= from
      ? Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1
      : 0;
    if (days > MAX_COMPARE_DAYS) errors.compareTo = t.reportParams.compareTooLong;
  }
  return errors;
}

export function withFilterValues(
  s: ReportSelection,
  id: string,
  values: string[],
): ReportSelection {
  const newFilters = { ...s.filters };
  const deduped = Array.from(new Set(values.filter((v) => v !== "")));
  const capped = deduped.slice(0, MAX_FILTER_VALUES);
  if (capped.length === 0) {
    delete newFilters[id];
  } else {
    newFilters[id] = capped;
  }
  return { ...s, filters: newFilters };
}

export function withoutFilterValue(
  s: ReportSelection,
  id: string,
  value: string,
): ReportSelection {
  const current = s.filters[id] ?? [];
  const next = current.filter((v) => v !== value);
  return withFilterValues(s, id, next);
}
