import { t } from "../i18n/live";
import { dateTimeFormat } from "./intl";
import { parseDateValue } from "./dateValues";

/** "now", "12 min", "3 h", "5 d", or a short date: how a project shortcut reads a timestamp. */
export function relativeTime(iso: string | null | undefined, now: number = Date.now()): string {
  const parsed = parseDateValue(iso);
  if (!parsed) return "—";
  const date = parsed.getTime();
  const minutes = Math.floor(Math.max(0, now - date) / 60_000);
  if (minutes < 1) return t.common.justNow;
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} d`;
  return dateTimeFormat({ day: "numeric", month: "short" }).format(parsed);
}
