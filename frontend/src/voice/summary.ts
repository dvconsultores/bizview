/** The toast sentence that says what a voice command changed (feature 069). */
import { t } from "../i18n/live";
import { formatRange } from "../lib/numbers";
import type { ResolvedIntent } from "./types";

export function summarizeIntent(resolved: ResolvedIntent): string {
  const parts: string[] = [];
  const s = t.voice.summary;
  if (resolved.dashboard) parts.push(s.open(resolved.dashboard.title));
  if (resolved.period) {
    const preset = resolved.period.preset;
    parts.push(
      preset === "custom"
        ? formatRange({ from: resolved.period.from, to: resolved.period.to })
        : (t.reportParams.periodLabels[preset] ?? preset),
    );
  }
  if (resolved.compare) {
    const mode = resolved.compare.mode;
    parts.push(
      mode === "custom" && resolved.compare.from && resolved.compare.to
        ? `${t.reportParams.metaCompared} ${formatRange({
            from: resolved.compare.from,
            to: resolved.compare.to,
          })}`
        : `${t.reportParams.metaCompared} ${t.reportParams.compareLabels[mode] ?? mode}`,
    );
  }
  if (resolved.clear) parts.push(s.cleared);
  for (const filter of resolved.filters) {
    parts.push(`${filter.label}: ${filter.values.join(", ")}`);
  }
  for (const filter of resolved.unfilter) {
    parts.push(
      filter.values.length === 0
        ? s.unfiltered(filter.label)
        : s.unfilteredValues(filter.label, filter.values.join(", ")),
    );
  }
  if (resolved.component) {
    if (resolved.action === "table") parts.push(s.table(resolved.component.title));
    else if (resolved.action === "close") parts.push(s.close);
    else parts.push(resolved.component.title);
  }
  if (resolved.action === "close" && !resolved.component) parts.push(s.close);
  return parts.length > 0 ? parts.join(" · ") : t.voice.state.done;
}
