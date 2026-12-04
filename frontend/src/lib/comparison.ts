import type { CompareMode, PeriodPreset, Range } from "../api/types";
import { dateTimeFormat } from "./intl";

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

/**
 * Feature 072: the comparison period as a table header ("oct 2026", "Oct 2026", or a date range).
 *
 * A whole calendar month keeps the month and year — the reader picks November and compares with
 * October, so "oct 2026" cannot be confused with anything else. Any other range prints its days.
 */
export function comparisonRangeLabel(range: Range | null | undefined): string {
  if (!range) return "";
  const from = new Date(`${range.from}T00:00:00Z`);
  const to = new Date(`${range.to}T00:00:00Z`);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return "";
  const lastDay = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, 0))
    .getUTCDate();
  const sameMonth = from.getUTCFullYear() === to.getUTCFullYear()
    && from.getUTCMonth() === to.getUTCMonth();
  const monthYear = dateTimeFormat({ month: "short", year: "numeric", timeZone: "UTC" })
    .format(from);
  if (sameMonth && from.getUTCDate() === 1 && to.getUTCDate() === lastDay) return monthYear;
  if (sameMonth) {
    return `${from.getUTCDate()}–${to.getUTCDate()} ${monthYear}`;
  }
  const short = dateTimeFormat({ day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  return `${short.format(from)} – ${short.format(to)}`;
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
