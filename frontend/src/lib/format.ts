import { dateTimeFormat } from "./intl";
import { parseDateValue } from "./dateValues";

export function formatDateTime(iso: string | null | undefined, timeZone?: string): string {
  const date = parseDateValue(iso);
  if (!date) return "—";
  const dateTimeOptions: Intl.DateTimeFormatOptions = {
    dateStyle: "medium",
    timeStyle: "short",
  };
  if (timeZone) {
    try {
      return dateTimeFormat({ ...dateTimeOptions, timeZone }).format(date);
    } catch {
      // Unknown time zone: fall back to the browser zone.
    }
  }
  return dateTimeFormat(dateTimeOptions).format(date);
}

export function formatDate(iso: string | null | undefined): string {
  const date = parseDateValue(iso);
  return date ? dateTimeFormat({ dateStyle: "medium" }).format(date) : "—";
}

export function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] ?? fullName;
}

export function initials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : (parts[0] ?? "?").slice(0, 2);
  return letters.toUpperCase();
}

export function isLocked(lockedUntil: string | null): boolean {
  return !!lockedUntil && new Date(lockedUntil).getTime() > Date.now();
}
