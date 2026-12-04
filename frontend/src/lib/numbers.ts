import type { Change, MetricFormat } from "../api/types";
import { currentLocale, t } from "../i18n/live";
import { dateTimeFormat, numberFormat } from "./intl";
import { parseDateValue } from "./dateValues";

function percentSuffix(): string {
  return currentLocale() === "es" ? " %" : "%";
}

/** Feature 068: the one numeric entry point of the frontend. Every figure a person reads goes
 * through `numberFormat`, which asks Intl for grouping from 1.000 (Spanish leaves four-digit
 * numbers ungrouped with the boolean `true`). */
export function formatNumber(value: number, options: Intl.NumberFormatOptions = {}): string {
  return numberFormat(options).format(value);
}

/** Figures as the PDF prints them (backend `engine/pdf.py` uses the same rules). */
export function formatValue(value: number | string | null | undefined, format: MetricFormat = "number", currency = "USD"): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "string" || format === "text") return String(value);
  if (format === "currency") {
    return formatNumber(value, { style: "currency", currency, currencyDisplay: "code", minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  if (format === "integer") return formatNumber(value, { maximumFractionDigits: 0 });
  if (format === "percent") return `${formatNumber(value, { maximumFractionDigits: 1 })}${percentSuffix()}`;
  return formatNumber(value, { maximumFractionDigits: 2 });
}

/** Short form for chart axes: 1,2 mil / 1.2K. */
export function formatCompact(value: number): string {
  return formatNumber(value, { notation: "compact", maximumFractionDigits: 1 });
}

/** Feature 042: KPI tiles never wrap — big magnitudes compact (es «2,66 B», en "2.66T"), full
 * value in the tooltip. Currency keeps its code via Intl compact.
 *
 * Feature 067: `precision` lets the fit hook drop one decimal step (`242,75 mil USD` →
 * `242,8 mil USD`) before it has to cut the value short. */
export function formatValueCompact(
  value: number | string | null | undefined,
  format: MetricFormat = "number",
  currency = "USD",
  precision: 2 | 1 = 2,
): string {
  if (value === null || value === undefined || value === "" || typeof value === "string") {
    return formatValue(value, format, currency);
  }
  if (format === "text" || format === "percent" || Math.abs(value) < 100_000) {
    return formatValue(value, format, currency);
  }
  if (format === "currency") {
    return formatNumber(value, {
      style: "currency",
      currency,
      currencyDisplay: "code",
      notation: "compact",
      maximumFractionDigits: precision,
    });
  }
  return formatNumber(value, { notation: "compact", maximumFractionDigits: precision });
}

/**
 * Feature 067: the fit candidates of a numeral, widest first. A value that is not compacted (under
 * 100 000, or a percent/text) has one candidate: dropping a decimal there would change the figure
 * the chart drew.
 */
export function compactPrecisionSteps(
  value: number | string | null | undefined,
  format: MetricFormat = "number",
  currency = "USD",
): string[] {
  const wide = formatValueCompact(value, format, currency, 2);
  const narrow = formatValueCompact(value, format, currency, 1);
  return wide === narrow ? [wide] : [wide, narrow];
}

export function formatChange(change: Change | null | undefined): string {
  if (!change) return "—";
  if (change.new) return t.common.new;
  if (change.pct === null) return "—";
  const sign = change.pct > 0 ? "+" : "";
  return `${sign}${formatNumber(change.pct, { maximumFractionDigits: 1 })}${percentSuffix()}`;
}

/** "good" | "bad" | "flat" for colouring a change, honouring whether higher is better. */
export function changeTone(change: Change | null | undefined, better: "higher" | "lower" = "higher"): "good" | "bad" | "flat" {
  if (!change || change.pct === null || Math.abs(change.pct) < 0.05) return "flat";
  const up = change.pct > 0;
  return up === (better === "higher") ? "good" : "bad";
}

/** ISO date (YYYY-MM-DD) → "29 sept 2026" / "Sep 29, 2026"; parsed as UTC so the day never shifts. */
export function formatIsoDate(iso: string | null | undefined): string {
  const date = parseDateValue(iso);
  if (!date) return "—";
  return dateTimeFormat({ day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(date);
}

export function formatBucket(iso: string | null | undefined, grain: string): string {
  const date = parseDateValue(iso);
  if (!date) return "—";
  return grain === "month"
    ? dateTimeFormat({ month: "short", year: "2-digit", timeZone: "UTC" }).format(date)
    : dateTimeFormat({ day: "numeric", month: "short", timeZone: "UTC" }).format(date);
}

export function formatRange(r: { from: string | null | undefined; to: string | null | undefined }): string {
  if (!parseDateValue(r.from) || !parseDateValue(r.to)) return "—";
  return r.from === r.to ? formatIsoDate(r.from) : `${formatIsoDate(r.from)} – ${formatIsoDate(r.to)}`;
}
