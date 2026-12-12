import { formatNumber } from "./numbers";

/** The model writes one evidence fact per string, and sometimes chains several with a dash
 * (`Marca: X — Ventas netas: 12,3 — Unidades: 40`). Presentation is the only place that can turn
 * that into rows, because the payload is plain text by contract (feature 077's schema keeps it
 * that way, so nothing internal can be smuggled into the client). */

export interface EvidencePart {
  /** `""` when the entry is a bare sentence rather than a `label: value` pair. */
  label: string;
  value: string;
}

/** An em or en dash surrounded by spaces, or a pipe: the separators the model actually uses. */
const SEPARATOR = /\s+[—–]\s+|\s+\|\s+/;

/** Units a bare integer must be followed by before it is treated as a figure. Without this a
 * product name such as `PROVIDEAN 1500 ML` would gain a thousands separator and stop matching
 * the catalogue. */
const UNIT_AFTER = /^\s*(?:usd|unidades|uds|proformas|documentos|clientes|facturas|registros|movimientos)\b/i;

/** A numeric token that is not part of an identifier, a date or a version: `1313337.85` yes,
 * `2026-12-01` no, `v12-r2627` no, `10P` no. */
const NUMBER = /(^|[^\w.,/-])(-?\d+(?:\.\d+)?)(?![\w.,/-])/g;

/** Longest label we accept before a colon: past this it is prose, not a label. */
const MAX_LABEL = 48;

/** Split one evidence entry into the facts it carries, keeping every character of the original. */
export function splitEvidence(entry: string): EvidencePart[] {
  const parts: EvidencePart[] = [];
  for (const chunk of entry.split(SEPARATOR)) {
    const text = chunk.trim();
    if (!text) continue;
    const colon = text.indexOf(":");
    if (colon <= 0 || colon > MAX_LABEL) {
      parts.push({ label: "", value: text });
      continue;
    }
    const label = text.slice(0, colon).trim();
    const value = text.slice(colon + 1).trim();
    parts.push(value ? { label, value } : { label: "", value: text });
  }
  return parts;
}

/**
 * Format the figures the model wrote with a dot decimal, using the installation's locale:
 * `1313337.85` becomes `1.313.337,85` in Spanish and `1,313,337.85` in English.
 *
 * Conservative on purpose. A decimal number is a figure. A bare integer is only a figure when a
 * unit follows it, so codes, model numbers and names keep their digits exactly as written.
 */
export function formatEvidenceText(text: string, unitHint = ""): string {
  // `Unidades: 1046` splits the unit off into the label, so the label is the only context left
  // that tells a count from a model number.
  const hinted = Boolean(unitHint) && UNIT_AFTER.test(unitHint);
  return text.replace(NUMBER, (match, prefix: string, digits: string, offset: number) => {
    const decimal = digits.includes(".");
    // `1.046` is Spanish grouping as often as it is a decimal: three digits after the dot are
    // ambiguous, so we take the text at face value and touch nothing.
    if (decimal && digits.split(".")[1].length === 3) return match;
    if (!decimal && !hinted && !UNIT_AFTER.test(text.slice(offset + match.length))) return match;
    const value = Number(digits);
    if (!Number.isFinite(value)) return match;
    const places = decimal ? 2 : 0;
    return prefix + formatNumber(value, {
      minimumFractionDigits: places,
      maximumFractionDigits: places,
    });
  });
}

/** Internal field names that occasionally reach the evidence text. They are renamed, never
 * dropped: hiding a fact because its label is ugly would lose the ground under a finding. */
export interface EvidenceLabels {
  valueText: string;
  value: string;
  previous: string;
  changePct: string;
  periodLabel: string;
  metric: string;
  dimension: string;
  truncated: string;
}

const INTERNAL_LABELS: Record<string, keyof EvidenceLabels> = {
  value_text: "valueText",
  value: "value",
  previous: "previous",
  change_pct: "changePct",
  period_label: "periodLabel",
  metric: "metric",
  dimension: "dimension",
  truncated: "truncated",
};

const ACRONYMS = new Set(["id", "pct", "kpi", "url", "sku", "json"]);

/** `total_ventas` → `Total ventas`; `id` stays `ID`. A last resort for keys we have not named. */
export function humaniseLabel(label: string): string {
  const words = label.replace(/[_-]+/g, " ").trim().split(/\s+/);
  if (!words[0]) return label;
  return words
    .map((word, index) => {
      const lower = word.toLowerCase();
      if (ACRONYMS.has(lower)) return lower.toUpperCase();
      return index === 0 ? lower.charAt(0).toUpperCase() + lower.slice(1) : lower;
    })
    .join(" ");
}

/** The label a person reads: the catalogue's name for a known internal key, a humanised form for
 * a key we do not know, and the model's own words for everything else. */
export function evidenceLabel(label: string, labels: EvidenceLabels): string {
  const key = label.trim().toLowerCase();
  const known = INTERNAL_LABELS[key];
  if (known) return labels[known];
  return /_/.test(key) ? humaniseLabel(label) : label;
}
