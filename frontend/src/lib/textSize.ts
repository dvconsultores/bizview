import type { TextSize } from "../api/types";

/**
 * Feature 065: the dashboard text scale is three named steps, never free-form.
 *
 * `grande` is the product's own scale, `normal` is the scale the product had before the feature,
 * and `muy_grande` is one step above `grande` (KPI label and comparison row 22 px, chart titles
 * `text-2xl`, legend and axis text +2 px). The CSS tokens are applied by `data-text-size` on the
 * report area, so a card, a chart, a table and the maximized dialog all follow one attribute.
 */

export const TEXT_SIZES: readonly TextSize[] = ["normal", "grande", "muy_grande"];
export const DEFAULT_TEXT_SIZE: TextSize = "grande";

/**
 * Resolution order: the viewer's own choice, then the report's `appearance.text_size`, then the
 * installation's setting. Share links, widgets and PDFs resolve without the viewer (`null`).
 */
export function resolveTextSize(
  viewer: TextSize | null | undefined,
  report: TextSize | undefined,
  installation: TextSize | undefined,
): TextSize {
  return viewer ?? report ?? installation ?? DEFAULT_TEXT_SIZE;
}
