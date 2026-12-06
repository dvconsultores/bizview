import { useT } from "../../i18n";
import { formatValue } from "../../lib/numbers";
import { CopyButton } from "../CopyButton";
import type { MetricFormat } from "../../api/types";
import type { AnalyticsResult } from "../../analytics/types";
import { ScopeChip } from "./ScopeChip";

function valueText(value: number | null, format: string, currency = "USD"): string {
  return value === null ? "—" : formatValue(value, format as MetricFormat, currency);
}

export function AnswerPanel({ result }: { result: AnalyticsResult }) {
  const t = useT();
  if (result.status === "refused" || result.status === "error") {
    return <p role="alert" className="text-sm text-ink-muted">{result.message ?? t.analytics.empty}</p>;
  }
  const currency = result.scope?.report.currency ?? "USD";
  const text = [result.headline, ...result.facts.map((fact) =>
    `${fact.key ?? fact.label}: ${valueText(fact.value, fact.format, currency)}`)]
    .filter(Boolean).join("\n");
  return (
    <div className="space-y-4" data-testid="analytics-answer" aria-live="polite">
      <p className="text-lg font-medium text-ink">{result.headline}</p>
      <ScopeChip result={result} />
      {result.facts.length > 0 ? (
        <ul className="divide-y divide-line rounded-lg border border-line">
          {result.facts.map((fact, index) => (
            <li key={`${fact.metric}-${String(fact.key ?? index)}`} className="flex justify-between gap-3 px-3 py-2 text-sm">
              <span className="min-w-0 truncate">{fact.key ?? fact.label}</span>
              <span className="shrink-0 font-medium">{valueText(fact.value, fact.format, currency)}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {result.method ? (
        <p className="text-xs text-ink-muted">{t.analytics.method[result.method]}</p>
      ) : null}
      {result.recommendation ? (
        <p className="rounded-lg bg-surface-2 px-3 py-2 text-sm">
          <span className="font-medium">{t.analytics.recommendation}: </span>
          {result.recommendation.label}
        </p>
      ) : null}
      {result.caveats.length > 0 ? (
        <ul className="space-y-1 text-xs text-ink-muted">
          {result.caveats.map((caveat) => (
            <li key={caveat}>{t.analytics.caveats[caveat as keyof typeof t.analytics.caveats] ?? caveat}</li>
          ))}
        </ul>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <CopyButton text={text} />
      </div>
    </div>
  );
}
