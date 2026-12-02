import type { CompareMode, PeriodPreset } from "../api/types";

/**
 * Feature 065: the comparison select's wording.
 *
 * `previous_year` stays the engine path; when the period is a quarter or a month the label says so
 * («Mismo trimestre del año anterior» / «Mismo mes del año anterior»). `same_period_previous_year`
 * is the explicit spelling of the same comparison, accepted in the URL and by the schema.
 */

export function isQuarterPeriod(period: PeriodPreset): boolean {
  return period === "qtd";
}

export function isMonthPeriod(period: PeriodPreset): boolean {
  return period === "mtd" || period === "last_month";
}

export interface SamePeriodTexts {
  quarter: string;
  month: string;
}

export function comparisonLabel(
  labels: Record<string, string>,
  compare: CompareMode,
  period: PeriodPreset,
  same: SamePeriodTexts,
): string {
  if (compare === "previous_year") {
    if (isQuarterPeriod(period)) return same.quarter;
    if (isMonthPeriod(period)) return same.month;
  }
  if (compare === "same_period_previous_year") {
    if (isQuarterPeriod(period)) return same.quarter;
    if (isMonthPeriod(period)) return same.month;
  }
  return labels[compare] ?? compare;
}
