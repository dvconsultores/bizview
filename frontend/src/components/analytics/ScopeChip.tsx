import type { AnalyticsResult } from "../../analytics/types";

export function ScopeChip({ result }: { result: AnalyticsResult }) {
  if (!result.scope) return null;
  const { report, selection, metric, filters } = result.scope;
  return (
    <div className="flex flex-wrap gap-1.5 text-xs" data-testid="analytics-scope">
      <span className="rounded-full bg-surface-2 px-2 py-1">{report.title}</span>
      <span className="rounded-full bg-surface-2 px-2 py-1">
        {selection.period_label ?? selection.period}
      </span>
      {metric ? <span className="rounded-full bg-surface-2 px-2 py-1">{metric.label}</span> : null}
      {filters.map((filter) => (
        <span key={filter.dimension} className="rounded-full bg-surface-2 px-2 py-1">
          {filter.label}: {filter.values.join(", ")}
        </span>
      ))}
    </div>
  );
}
