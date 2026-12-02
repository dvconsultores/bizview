import type { ReactElement } from "react";
import type { ReportData, ReportDefinition } from "../../api/types";
import { useT } from "../../i18n";
import { comparisonLabel } from "../../lib/comparison";
import { freshnessText } from "../../lib/freshness";
import { formatRange } from "../../lib/numbers";
import type { ReportSelection } from "../../lib/reportQuery";
import type { ThemeMode } from "../../theme/themes";
import { FilterChips } from "./FilterChips";
import { ParameterChips, type ParameterChip } from "./ParameterChips";

interface ReportMetaLineProps {
  def: ReportDefinition;
  applied: ReportSelection;
  data: ReportData | null;
  onRemoveFilter: (filterId: string, value: string) => void;
  onRemoveAllFilters?: (filterId: string) => void;
  /** Feature 063b: «Limpiar» in the chip row removes every applied filter. */
  onClearAllFilters?: () => void;
  onOpenFilters: () => void;
  /** Feature 053: the reader's palette preview and light/dark, shown as removable chips. */
  view?: {
    theme: string | null;
    mode: ThemeMode | null;
    declaredTheme: string | null;
    onRemove: (chip: ParameterChip) => void;
  };
}

/**
 * Feature 030 (FR-002, US2.1): one compact meta line under the title — period · compared with ·
 * updated — plus the applied-filter chips. Replaces the old "Parámetros del reporte" card; on phones
 * the period keeps the first line and the rest wraps to a second. "Consultado por" is no longer
 * shown here (it lives in the PDF footer and the audit).
 */
export function ReportMetaLine({
  def,
  applied,
  data,
  onRemoveFilter,
  onRemoveAllFilters,
  onClearAllFilters,
  onOpenFilters,
  view,
}: ReportMetaLineProps) {
  const t = useT();
  const periodText = t.reportParams.periodLabels[applied.period] ?? applied.period;
  const rangeText = data ? formatRange(data.selection.current) : null;
  // Feature 065: a custom comparison is its own range; a quarter/month compared with last year
  // says «Mismo trimestre/mes del año anterior» instead of the generic "vs <range>".
  const comparisonWord = comparisonLabel(
    t.reportParams.compareLabels,
    applied.compare,
    applied.period,
    { quarter: t.reportParams.compareSameQuarter, month: t.reportParams.compareSameMonth },
  );
  const samePeriod = applied.compare === "same_period_previous_year"
    || (applied.compare === "previous_year"
      && (applied.period === "qtd" || applied.period === "mtd" || applied.period === "last_month"));
  const comparedText =
    applied.compare === "none"
      ? null
      : data?.selection.previous
        ? samePeriod
          ? `${comparisonWord} · ${formatRange(data.selection.previous)}`
          : applied.compare === "custom"
            ? `${comparisonWord} · ${formatRange(data.selection.previous)}`
            : `${t.reportParams.metaCompared} ${formatRange(data.selection.previous)}`
        : comparisonWord;
  const updatedText = freshnessText(data, def);

  const parts = [
    <span key="period" className="font-semibold text-ink-2">
      {periodText}
    </span>,
    rangeText ? <span key="range">{rangeText}</span> : null,
    comparedText ? <span key="compared">{comparedText}</span> : null,
    updatedText ? <span key="updated">{updatedText}</span> : null,
  ].filter((part): part is ReactElement => part !== null);

  return (
    <div className="space-y-2">
      <p
        data-testid="report-meta-line"
        className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 text-sm text-ink-muted [overflow-wrap:anywhere]"
      >
        {parts.map((part, index) => (
          <span key={index} className="inline-flex min-w-0 items-baseline gap-2">
            {index > 0 ? (
              <span aria-hidden className="text-ink-faint">
                ·
              </span>
            ) : null}
            {part}
          </span>
        ))}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {view ? (
          <ParameterChips
            def={def}
            applied={applied}
            theme={view.theme}
            mode={view.mode}
            declaredTheme={view.declaredTheme}
            onRemove={view.onRemove}
          />
        ) : null}
        <FilterChips def={def} applied={applied} onRemove={onRemoveFilter}
                     onRemoveAll={onRemoveAllFilters ?? (() => undefined)}
                     onClearAll={onClearAllFilters}
                     onMore={onOpenFilters} />
      </div>
    </div>
  );
}
