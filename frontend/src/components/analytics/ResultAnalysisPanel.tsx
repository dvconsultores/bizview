import {
  AlertTriangle, ArrowUpDown, ChevronDown, Eye, HelpCircle, Info, Lightbulb, Sparkles, Target,
} from "lucide-react";
import { useId, useState, type KeyboardEvent } from "react";
import type { KpiItem, ReportData } from "../../api/types";
import { useT } from "../../i18n";
import type { AnalyticsSelection, ResultAnalysis, ResultAnalysisItem } from "../../analytics/types";
import { useAnalyze, type AnalyzeError } from "../../analytics/useAnalyze";
import { evidenceLabel, formatEvidenceText, splitEvidence } from "../../lib/evidence";
import { changeTone, formatChange, formatIsoDate, formatValueCompact } from "../../lib/numbers";
import { Badge } from "../Badge";
import { Button } from "../Button";
import { Card } from "../Card";
import { CopyButton } from "../CopyButton";
import { Spinner } from "../Spinner";

type SectionKey = "observations" | "changes" | "risks" | "opportunities" | "recommendations";

/** Each section keeps its own semantic tone, so a risk never looks like an opportunity. The classes
 * are literals (not built from the key) because Tailwind only sees the source text. */
const SECTIONS: { key: SectionKey; icon: typeof Info; chip: string }[] = [
  { key: "observations", icon: Eye, chip: "bg-surface-2 text-ink-3" },
  { key: "changes", icon: ArrowUpDown, chip: "bg-accent-soft text-accent" },
  { key: "risks", icon: AlertTriangle, chip: "bg-danger-soft text-danger" },
  { key: "opportunities", icon: Lightbulb, chip: "bg-success-soft text-success" },
  { key: "recommendations", icon: Target, chip: "bg-accent-soft-2 text-accent-deep" },
];

/** Findings shown before "show more": enough to read the shape of the section, not the whole list. */
const VISIBLE_FINDINGS = 4;

function readableText(analysis: ResultAnalysis, titles: Record<SectionKey, string>,
                      limitationsTitle: string): string {
  const scope = analysis.scope;
  const period = scope?.selection.period_label ?? scope?.selection.current
    ? `${scope.selection.current.from}–${scope.selection.current.to}` : "";
  const filters = (scope?.filters ?? [])
    .map((f) => `${f.label}: ${f.values.join(", ")}`).join("; ");
  const lines = [
    `${scope?.report.title ?? ""} — ${period}`,
    filters ? `Filtros: ${filters}` : "",
    "",
    formatEvidenceText(analysis.summary),
  ];
  for (const { key } of SECTIONS) {
    const items = analysis[key];
    if (!items.length) continue;
    lines.push("", titles[key] ?? key);
    for (const item of items) {
      lines.push(`- ${formatEvidenceText(item.text)}`);
      for (const evidence of item.evidence) {
        lines.push(`  · ${splitEvidence(evidence)
          .map((part) => [part.label, formatEvidenceText(part.value, part.label)]
            .filter(Boolean).join(": ")).join(" — ")}`);
      }
    }
  }
  if (analysis.limitations.length) {
    lines.push("", limitationsTitle);
    for (const limitation of analysis.limitations) {
      lines.push(`- ${formatEvidenceText(limitation)}`);
    }
  }
  return lines.filter(Boolean).join("\n");
}

/** One evidence entry: the facts it chains become rows, so `Marca: X — Ventas netas: 12,3 —
 * Unidades: 40` reads as three lines instead of one run-on sentence. Long names wrap; nothing is
 * truncated and nothing is dropped. */
function EvidenceEntry({ entry }: { entry: string }) {
  const labels = useT().analytics.analysis.evidenceLabels;
  return (
    <dl className="space-y-0.5">
      {splitEvidence(entry).map((part, index) => (
        <div key={`${part.label}-${index}`}
          className="flex flex-col gap-x-2 sm:flex-row sm:items-baseline">
          {part.label ? (
            <dt className="shrink-0 font-medium text-ink-3">{evidenceLabel(part.label, labels)}:</dt>
          ) : null}
          <dd className="min-w-0 break-words">{formatEvidenceText(part.value, part.label)}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Evidence sits under its finding, visually subordinate. A long list folds behind a summary so a
 * finding with eight figures stops pushing the next one off the screen. */
function Evidence({ evidence }: { evidence: string[] }) {
  const t = useT();
  if (!evidence.length) return null;
  if (evidence.length <= 3) {
    return (
      <ul className="mt-2 space-y-1.5 border-t border-line-soft pt-2 text-sm text-ink-muted">
        {evidence.map((entry) => (
          <li key={entry} className="min-w-0"><EvidenceEntry entry={entry} /></li>
        ))}
      </ul>
    );
  }
  return (
    <details className="mt-2 border-t border-line-soft pt-2" data-testid="analysis-evidence">
      <summary className="cursor-pointer text-sm font-semibold text-ink-3">
        {t.analytics.analysis.evidenceLabel} ({evidence.length})
      </summary>
      <ul className="mt-1 space-y-1.5 text-sm text-ink-muted">
        {evidence.map((entry) => (
          <li key={entry} className="min-w-0"><EvidenceEntry entry={entry} /></li>
        ))}
      </ul>
    </details>
  );
}

/** A finding's first sentence becomes its title when the text runs on: the eye needs a line to
 * land on before the explanation. A single long sentence is left as body text. */
function splitFinding(text: string): { title: string; body: string } {
  const match = /^(.{10,120}?[.!?])\s+([\s\S]+)$/.exec(text.trim());
  return match ? { title: match[1], body: match[2] } : { title: "", body: text };
}

function Finding({ item, index, numbered }: { item: ResultAnalysisItem; index: number; numbered: boolean }) {
  const { title, body } = splitFinding(item.text);
  return (
    <li data-testid="analysis-finding"
      className="flex gap-3 rounded-xl border border-line bg-surface-2 p-3 sm:p-4">
      {numbered ? (
        <span aria-hidden
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-xs font-bold text-accent">
          {index + 1}
        </span>
      ) : null}
      <div className="min-w-0">
        {title ? (
          <p className="break-words text-base font-semibold text-ink">{formatEvidenceText(title)}</p>
        ) : null}
        <p className={`break-words text-base leading-relaxed ${title ? "mt-1 text-ink-2" : "text-ink"}`}>
          {formatEvidenceText(body)}
        </p>
        <Evidence evidence={item.evidence} />
      </div>
    </li>
  );
}

/** The four figures an executive reads first, in the order they read them. Selection is by stable
 * metric id, never by array position: a report that reorders its KPI view must not reorder the
 * summary. A metric the payload does not carry is omitted, never defaulted. */
const PRIMARY_METRICS = ["ingresos", "egresos", "resultado", "margen"] as const;

/** The result's own KPI view, when the panel still has the payload: the same figures the user is
 * looking at above, never a number the model produced. */
function resultKpis(result: ReportData | null | undefined): KpiItem[] {
  const view = (result?.views ?? []).find((entry) => entry.type === "kpis");
  if (!view || view.type !== "kpis") return [];
  const byMetric = new Map(view.items.map((item) => [item.metric, item]));
  return PRIMARY_METRICS
    .map((metric) => byMetric.get(metric))
    .filter((item): item is KpiItem => item !== undefined);
}

function KpiTile({ item, currency }: { item: KpiItem; currency: string }) {
  const tone = changeTone(item.change, item.better);
  const toneClass = tone === "good" ? "text-success" : tone === "bad" ? "text-danger" : "text-ink-muted";
  return (
    <li className="rounded-xl border border-line bg-surface-2 p-3">
      <p className="truncate text-kpi-label font-medium text-ink-muted" title={item.label}>{item.label}</p>
      <p className="mt-1 break-words text-kpi-value font-semibold text-ink">
        {formatValueCompact(item.value, item.format, currency)}
      </p>
      <p className={`mt-1 text-delta font-semibold ${toneClass}`}>{formatChange(item.change)}</p>
    </li>
  );
}

function Summary({ analysis, result }: { analysis: ResultAnalysis; result: ReportData | null | undefined }) {
  const t = useT();
  const T = t.analytics.analysis;
  const scope = analysis.scope;
  const selection = scope?.selection;
  const current = selection?.current;
  const previous = selection?.previous;
  const partial = result?.selection?.partial ?? false;
  const filters = scope?.filters ?? [];
  const period = selection?.period_label
    ?? (current ? `${formatIsoDate(current.from)} – ${formatIsoDate(current.to)}` : "");
  const comparison = previous
    ? `${formatIsoDate(previous.from)} – ${formatIsoDate(previous.to)}`
    : "";
  return (
    <Card tone="accent" className="space-y-3 p-4 sm:p-5" data-testid="analysis-summary">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-base font-semibold text-ink">{T.executiveSummary}</h3>
        {partial ? <Badge tone="amber">{T.partialPeriod}</Badge> : null}
      </div>
      <p className="max-w-prose text-base leading-relaxed break-words text-ink sm:text-lg">
        {formatEvidenceText(analysis.summary)}
      </p>
      {period || comparison || filters.length || analysis.result_version ? (
        <dl className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-ink-muted">
          {period ? (
            <div className="flex flex-wrap gap-1">
              <dt className="font-semibold">{T.period}:</dt>
              <dd className="break-words">{period}</dd>
            </div>
          ) : null}
          {comparison ? (
            <div className="flex flex-wrap gap-1">
              <dt className="font-semibold">{T.comparison}:</dt>
              <dd className="break-words">{comparison}</dd>
            </div>
          ) : null}
          {filters.length ? (
            <div className="flex flex-wrap items-baseline gap-1">
              <dt className="font-semibold">{T.filtersLabel}:</dt>
              {filters.map((filter) => (
                <dd key={filter.dimension}>
                  <Badge tone="gray">{`${filter.label}: ${filter.values.join(", ")}`}</Badge>
                </dd>
              ))}
            </div>
          ) : null}
          {analysis.result_version ? (
            <div className="flex flex-wrap gap-1">
              <dt className="font-semibold">{T.resultVersion}:</dt>
              <dd className="font-mono">{analysis.result_version}</dd>
            </div>
          ) : null}
        </dl>
      ) : null}
    </Card>
  );
}

/** The structured analysis, rendered consistently and copyable (feature 077).
 *
 * Feature 079: an executive summary, the result's own key figures, one section at a time with its
 * count, and the long tail (limitations, follow-up questions) below the findings. */
export function ResultAnalysisView({ analysis, result }:
  { analysis: ResultAnalysis; result?: ReportData | null }) {
  const t = useT();
  const T = t.analytics.analysis;
  const baseId = useId();
  const [activeKey, setActiveKey] = useState<SectionKey | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const sections = SECTIONS
    .map((meta) => ({ ...meta, items: analysis[meta.key] }))
    .filter((section) => section.items.length > 0);
  const active = sections.find((section) => section.key === activeKey) ?? sections[0];
  const kpis = resultKpis(result);
  const currency = analysis.scope?.report.currency ?? "USD";

  const tabId = (key: SectionKey) => `${baseId}-tab-${key}`;
  const panelId = `${baseId}-panel`;

  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!active) return;
    const index = sections.findIndex((section) => section.key === active.key);
    if (index < 0) return;
    let next: number | null = null;
    if (event.key === "ArrowRight") next = (index + 1) % sections.length;
    else if (event.key === "ArrowLeft") next = (index - 1 + sections.length) % sections.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = sections.length - 1;
    if (next === null) return;
    event.preventDefault();
    setActiveKey(sections[next].key);
    document.getElementById(tabId(sections[next].key))?.focus();
  };

  return (
    <div className="space-y-4" data-testid="result-analysis" aria-live="polite">
      <Summary analysis={analysis} result={result} />

      {kpis.length ? (
        <section className="space-y-2" aria-label={T.keyFigures} data-testid="analysis-kpis">
          <h3 className="text-base font-semibold text-ink">{T.keyFigures}</h3>
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {kpis.map((item) => <KpiTile key={item.metric} item={item} currency={currency} />)}
          </ul>
        </section>
      ) : null}

      {active ? (
        <div className="space-y-3">
          <div role="tablist" aria-label={T.sectionsLabel}
            className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1" data-testid="analysis-section-tabs">
            {sections.map((section) => {
              const selected = section.key === active.key;
              return (
                <button key={section.key} id={tabId(section.key)} type="button" role="tab"
                  aria-selected={selected} aria-controls={panelId} tabIndex={selected ? 0 : -1}
                  onClick={() => setActiveKey(section.key)} onKeyDown={onTabKeyDown}
                  className={`flex min-h-tap shrink-0 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 ${
                    selected ? "bg-accent-soft text-accent" : "text-ink-2 hover:bg-subtle hover:text-ink"
                  }`}>
                  {T[section.key]}
                  <span className={`rounded-full px-1.5 text-xs font-bold ${
                    selected ? "bg-surface text-accent" : "bg-surface-2 text-ink-3"}`}>
                    {section.items.length}
                  </span>
                </button>
              );
            })}
          </div>

          <div role="tabpanel" id={panelId} aria-labelledby={tabId(active.key)} tabIndex={0}
            data-testid="analysis-section-panel" data-section={active.key}
            className="space-y-3 rounded-card border border-line bg-surface p-3 focus-visible:outline focus-visible:outline-2 sm:p-4">
            <div className="flex items-center gap-2">
              <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${active.chip}`}>
                <active.icon className="h-4 w-4" aria-hidden />
              </span>
              <h3 className="text-base font-semibold text-ink">{T[active.key]}</h3>
            </div>
            <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
              {(expanded[active.key] ? active.items : active.items.slice(0, VISIBLE_FINDINGS))
                .map((item, index) => (
                  <Finding key={`${item.text}-${index}`} item={item} index={index}
                    numbered={active.key === "recommendations"} />
                ))}
            </ul>
            {active.items.length > VISIBLE_FINDINGS ? (
              <button type="button" aria-expanded={Boolean(expanded[active.key])}
                onClick={() => setExpanded((current) => ({ ...current, [active.key]: !current[active.key] }))}
                className="flex min-h-tap items-center rounded-lg text-xs font-semibold text-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2">
                {expanded[active.key]
                  ? T.showLess
                  : T.showMore(active.items.length - VISIBLE_FINDINGS)}
                <ChevronDown aria-hidden
                  className={`ml-1 h-3.5 w-3.5 transition-transform ${expanded[active.key] ? "rotate-180" : ""}`} />
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <p className="text-sm text-ink-muted">{T.noFindings}</p>
      )}

      {analysis.limitations.length ? (
        <details className="rounded-card border border-line bg-surface-2 p-3 sm:p-4"
          data-testid="analysis-limitations">
          <summary className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-ink-3">
            <Info className="h-4 w-4 shrink-0" aria-hidden />
            {T.limitations}
            <span className="rounded-full bg-surface px-1.5 text-xs font-bold text-ink-3">
              {analysis.limitations.length}
            </span>
          </summary>
          <ul className="mt-2 space-y-1 text-sm text-ink-muted">
            {analysis.limitations.map((limitation) => (
              <li key={limitation} className="break-words">
                {formatEvidenceText(limitation)}
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {analysis.follow_up_questions.length ? (
        <Card className="space-y-2 p-3 sm:p-4" data-testid="analysis-follow-up">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
            <HelpCircle className="h-4 w-4 shrink-0 text-accent" aria-hidden />
            {T.followUp}
          </h3>
          <ul className="space-y-1">
            {analysis.follow_up_questions.map((question) => (
              <li key={question}
                className="rounded-lg bg-subtle px-3 py-2 text-sm break-words text-ink-2">
                {formatEvidenceText(question)}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <CopyButton text={readableText(analysis, {
        observations: T.observations, changes: T.changes, risks: T.risks,
        opportunities: T.opportunities, recommendations: T.recommendations,
      }, T.limitations)} />
    </div>
  );
}

function errorText(error: AnalyzeError, t: ReturnType<typeof useT>): string {
  const errors = t.analytics.analysis.errors;
  if (error.status === 403 || error.status === 404) return errors.accessDenied;
  switch (error.code) {
    case "ai_disabled":
    case "not_configured":
    case "model_unavailable":
      return errors.aiDisabled;
    case "opp_unavailable":
    case "opp_not_configured":
      return errors.oppUnavailable;
    case "mapping_missing":
    case "mapping_invalid":
    case "mapping_error":
      return errors.mapping;
    case "question_out_of_scope":
      return errors.outOfScope;
    case "off_topic":
      return errors.offTopic;
    case "stale_result":
      return errors.stale;
    case "invalid_result":
    case "context_missing":
      return errors.context;
    case "user_cap":
    case "installation_cap":
    case "limit_reached":
      return errors.limit;
    case "rate_limited":
    case "busy":
      return errors.rateLimited;
    case "saving_disabled":
      return errors.savingDisabled;
    case "disabled":
      return errors.disabled;
    case "no_grant":
    case "self_disabled":
      return errors.accessDenied;
    case "invalid_analysis":
      return errors.invalid;
    default:
      return errors.provider;
  }
}

function blockedText(reason: string | null, t: ReturnType<typeof useT>): string | null {
  if (!reason) return null;
  return errorText({ code: reason, message: "", status: null }, t);
}

/** The "Ask about this dashboard result" form (features 077/078). */
export function ResultAnalysisPanel({ reportId, selection, resultVersion, result }:
  { reportId: string; selection: AnalyticsSelection; resultVersion: string | null;
    result: ReportData | null }) {
  const t = useT();
  const ask = useAnalyze(reportId, selection, resultVersion, result);
  const [question, setQuestion] = useState("");

  if (!ask.contextReady) {
    return (
      <p role="alert" className="text-sm text-danger" data-testid="analysis-context-missing">
        {t.analytics.analysis.errors.context}
      </p>
    );
  }

  const blocked = blockedText(ask.blockedReason, t);
  const submitting = ask.state === "submitting";
  const canSubmit = Boolean(question.trim()) && !submitting && !blocked;

  return (
    <div className="space-y-5" data-testid="analysis-panel">
      <p className="text-sm text-ink-muted">{t.analytics.analysis.questionIntro}</p>
      {blocked ? (
        <p role="alert" className="text-sm text-danger" data-testid="analysis-blocked">
          {blocked}
        </p>
      ) : null}
      {ask.statusError ? (
        <p className="text-xs text-ink-muted">{t.analytics.analysis.errors.status}</p>
      ) : null}

      <form className="space-y-2" data-testid="analysis-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!canSubmit) return;
          void ask.analyze(question);
        }}>
        <label className="sr-only" htmlFor="analysis-question">
          {t.analytics.analysis.questionPlaceholder}
        </label>
        <textarea
          id="analysis-question"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          placeholder={t.analytics.analysis.questionPlaceholder}
          rows={3}
          disabled={submitting || Boolean(blocked)}
          className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-base text-ink focus:ring-2 focus:ring-focus"
        />
        <Button type="submit" variant="primary" icon={<Sparkles className="h-5 w-5" aria-hidden />}
          disabled={!canSubmit}>
          {t.analytics.analysis.ask}
        </Button>
      </form>

      {submitting ? (
        <div role="status" className="flex items-center gap-2 text-sm text-ink-muted"
          data-testid="analysis-loading">
          <Spinner className="h-5 w-5" />
          {t.analytics.analysis.searching}
        </div>
      ) : null}

      {ask.state === "error" && ask.error ? (
        <div className="space-y-3" data-testid="analysis-error">
          <p role="alert" className="text-sm text-danger">{errorText(ask.error, t)}</p>
          <Button variant="secondary" disabled={Boolean(blocked)}
            onClick={() => void ask.analyze(question)}>
            {t.analytics.retry}
          </Button>
        </div>
      ) : null}

      {ask.state === "success" && ask.analysis ? (
        <div className="space-y-3">
          <ResultAnalysisView analysis={ask.analysis} result={result} />
          {ask.storeQuestions ? (
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="secondary" disabled={ask.saved || !question.trim()}
                onClick={() => void ask.saveQuestion(question)}>
                {ask.saved ? t.analytics.analysis.saved : t.analytics.analysis.save}
              </Button>
              <span className="text-xs text-ink-muted">
                {ask.saved ? t.analytics.analysis.savedHint : t.analytics.analysis.saveHint}
              </span>
            </div>
          ) : (
            <p className="text-xs text-ink-muted">{t.analytics.analysis.notStored}</p>
          )}
        </div>
      ) : null}

      {ask.storeQuestions && ask.recent.length ? (
        <section className="space-y-2" data-testid="analysis-recent">
          <h3 className="text-sm font-semibold text-ink">{t.analytics.analysis.recent}</h3>
          <ul className="space-y-1 text-sm text-ink-2">
            {ask.recent.map((item) => (
              <li key={item.id} className="break-words">
                · {item.question}
                {item.occurred_at ? (
                  <span className="text-xs text-ink-muted">
                    {" "}{new Date(item.occurred_at).toLocaleDateString()}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
