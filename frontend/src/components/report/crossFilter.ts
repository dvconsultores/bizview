/** Feature 063: the click-to-filter wiring a data card receives from the report screen. */
export interface CrossFilterState {
  enabled: boolean;
  /** Feature 063b: a plain click adds to the selection (`add`, the default) or replaces it. */
  mode?: CrossFilterMode;
  /** The applied filters, keyed by dimension. */
  filters: Record<string, string[]>;
  /** Toggle/add one rendered value. `additive` is Ctrl/Cmd-click or a long press; `source` is the
   * card the click happened in, so only that card keeps its unfiltered-by-own-dimension data. */
  toggle: (dimension: string, value: string, additive: boolean, source?: string) => void;
}

/** Feature 063b: `interactions.cross_filter_mode`, defaulting to `add`. */
export type CrossFilterMode = "add" | "replace";

/** A dimension value as a mark needs it: the rendered label, the filter value, whether it is on. */
export interface MarkValue {
  dimension: string;
  value: string;
  selected: boolean;
}

export function markState(
  cross: CrossFilterState | undefined,
  dimension: string | undefined,
  value: string | null | undefined,
): MarkValue | null {
  if (!cross?.enabled || !dimension || value === null || value === undefined || value === "") {
    return null;
  }
  const selected = (cross.filters[dimension] ?? []).includes(value);
  return { dimension, value, selected };
}

/** Feature 063b: the same wiring, bound to the card it is handed to. A mark cannot know which card
 * it belongs to, so the renderer says it once here; the click then credits that card as the source
 * of the dimension. */
export function cardCrossFilter(
  cross: CrossFilterState | undefined,
  cardId: string,
): CrossFilterState | undefined {
  if (!cross) return undefined;
  return { ...cross, toggle: (dimension, value, additive) => cross.toggle(dimension, value, additive, cardId) };
}

/** Feature 063b: a source card that is no longer filtered (its last value went, or the dimension's
 * filter was removed from the sheet) stops being the source. */
export function prunedSources(
  sources: Record<string, string>,
  filters: Record<string, string[]>,
): Record<string, string> {
  const next: Record<string, string> = {};
  for (const [dimension, card] of Object.entries(sources)) {
    if (card && (filters[dimension]?.length ?? 0) > 0) next[dimension] = card;
  }
  return next;
}

/** Feature 063b: the filters a mark click produces.
 *
 * `add` (the default since 063b) is the mainstream BI gesture: a plain click joins the value to its
 * dimension's selection (`IN`) or opens a second dimension (`AND`); clicking a selected value takes
 * only that value out; Ctrl/Cmd-click or a long press is the same gesture. `replace` keeps feature
 * 063's single-selection behaviour: a plain click is one cross-filter and a value of another
 * dimension replaces it. */
export function toggledCrossFilter(
  filters: Record<string, string[]>,
  dimension: string,
  value: string,
  additive: boolean,
  mode: CrossFilterMode = "add",
): Record<string, string[]> {
  const current = filters[dimension] ?? [];
  if (mode === "replace" && !additive) {
    return current.length === 1 && current[0] === value ? {} : { [dimension]: [value] };
  }
  const values = current.includes(value)
    ? current.filter((entry) => entry !== value)
    : [...current, value];
  const next: Record<string, string[]> = { ...filters };
  if (values.length > 0) next[dimension] = values;
  else delete next[dimension];
  return next;
}
