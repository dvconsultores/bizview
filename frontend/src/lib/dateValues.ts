/** Safe parsing for values that are explicitly dates or period buckets. Free-text dimensions must
 * never be sent here. */
export type DateInput = string | null | undefined;

function trim(value: DateInput): string {
  return typeof value === "string" ? value.trim() : "";
}

/** Parse an ISO date, timestamp, or YYYY-MM month bucket without ever returning Invalid Date. */
export function parseDateValue(value: DateInput): Date | null {
  const raw = trim(value);
  if (!raw) return null;
  const normalized = /^\d{4}-\d{2}$/.test(raw) ? `${raw}-01T00:00:00Z`
    : /^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T00:00:00Z`
      : raw;
  const date = new Date(normalized);
  return Number.isFinite(date.getTime()) ? date : null;
}

export function isMonthBucket(value: DateInput): boolean {
  return /^\d{4}-\d{2}$/.test(trim(value));
}
