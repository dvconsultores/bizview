/**
 * Feature 067: the KPI numeral always fits its card.
 *
 * `fitPlan` is the whole decision, as pure maths so it can be tested without a layout engine:
 * given the candidate strings (widest first), the width each one measures at the base size, the
 * card's content box, the base size and the floor, it returns which candidate to draw, at what
 * size, and whether the text ends up truncated.
 *
 * The numeral keeps one size rule in every text-size step; the label and the comparison row are
 * what the steps move. Nothing in this file measures the DOM — `useFitText` does that and calls
 * here.
 */

/** The size the numeral never goes below; under it the compact format loses a precision step. */
export const KPI_FIT_FLOOR = 20;

export interface FitPlan {
  /** Index into `texts` of the string to draw. */
  index: number;
  /** Font size in px (or SVG units); `0` means "keep the class/token size". */
  size: number;
  /** No candidate fits at the floor: the renderer cuts the text short. */
  truncated: boolean;
}

/** The plan when nothing has been measured yet: draw the first candidate at its own size. */
export const FIT_PLAN_UNMEASURED: FitPlan = { index: 0, size: 0, truncated: false };

export interface FitPlanArgs {
  texts: readonly string[];
  /** Measured width of `texts[i]` at `base`; `0`/missing means "not measured, assume it fits". */
  widths: readonly number[];
  /** The card's content box, in px. */
  available: number;
  /** The size the token computed to, in px (the size the text was measured at). */
  base: number;
  /** The floor, in px (or SVG units). */
  floor?: number;
}

export function samePlan(a: FitPlan, b: FitPlan): boolean {
  return a.index === b.index && a.size === b.size && a.truncated === b.truncated;
}

export function fitPlan(args: FitPlanArgs): FitPlan {
  const { texts, widths, available, base } = args;
  const floor = args.floor ?? KPI_FIT_FLOOR;
  if (texts.length === 0) return FIT_PLAN_UNMEASURED;
  if (!(available > 0) || !(base > 0)) return { index: 0, size: base, truncated: false };

  const last = texts.length - 1;
  for (let index = 0; index <= last; index += 1) {
    const width = widths[index] ?? 0;
    // A string that was never measured is assumed to fit: jsdom and a hidden card both report 0,
    // and shrinking a numeral that is not being drawn is the worse failure.
    if (!(width > 0) || width <= available) return { index, size: base, truncated: false };
    const scaled = Math.min(base, Math.floor(((base * available) / width) * 10) / 10);
    if (scaled >= floor) return { index, size: scaled, truncated: false };
  }
  return { index: last, size: floor, truncated: true };
}

/**
 * A cheap width estimate for a string drawn by an SVG `<text>`: used only when the browser cannot
 * answer `getComputedTextLength()` (jsdom) or the element is not mounted yet. Digits and the
 * currency code are the costliest characters, so the factor is deliberately conservative.
 */
export function estimateTextWidth(text: string, size: number): number {
  return text.length * size * 0.62;
}
