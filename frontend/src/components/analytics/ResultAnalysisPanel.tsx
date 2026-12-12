import { Sparkles } from "lucide-react";
import { useState } from "react";
import type { ReportData } from "../../api/types";
import { useT } from "../../i18n";
import type { AnalyticsSelection, ResultAnalysis, ResultAnalysisItem } from "../../analytics/types";
import { useAnalyze, type AnalyzeError } from "../../analytics/useAnalyze";
import { Button } from "../Button";
import { CopyButton } from "../CopyButton";
import { Spinner } from "../Spinner";

type SectionKey = "observations" | "changes" | "risks" | "opportunities" | "recommendations";

const SECTIONS: { key: SectionKey; titleKey: SectionKey }[] = [
  { key: "observations", titleKey: "observations" },
  { key: "changes", titleKey: "changes" },
  { key: "risks", titleKey: "risks" },
  { key: "opportunities", titleKey: "opportunities" },
  { key: "recommendations", titleKey: "recommendations" },
];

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
    analysis.summary,
  ];
  for (const { titleKey } of SECTIONS) {
    const items = analysis[titleKey];
    if (!items.length) continue;
    lines.push("", titles[titleKey] ?? titleKey);
    for (const item of items) {
      lines.push(`- ${item.text}`);
      for (const evidence of item.evidence) lines.push(`  · ${evidence}`);
    }
  }
  if (analysis.limitations.length) {
    lines.push("", limitationsTitle);
    for (const limitation of analysis.limitations) lines.push(`- ${limitation}`);
  }
  return lines.filter(Boolean).join("\n");
}

function EvidenceList({ evidence }: { evidence: string[] }) {
  if (!evidence.length) return null;
  return (
    <ul className="mt-1 space-y-0.5 text-xs text-ink-muted">
      {evidence.map((entry) => (
        <li key={entry} className="break-words">· {entry}</li>
      ))}
    </ul>
  );
}

function Section({ title, items }: { title: string; items: ResultAnalysisItem[] }) {
  if (!items.length) return null;
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      <ul className="space-y-3">
        {items.map((item) => (
          <li key={item.text} className="text-sm text-ink-2">
            <p className="break-words">{item.text}</p>
            <EvidenceList evidence={item.evidence} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The structured analysis, rendered consistently and copyable (feature 077). */
export function ResultAnalysisView({ analysis }: { analysis: ResultAnalysis }) {
  const t = useT();
  return (
    <div className="space-y-4" data-testid="result-analysis" aria-live="polite">
      <p className="text-base text-ink">{analysis.summary}</p>
      {SECTIONS.map(({ key, titleKey }) => (
        <Section key={key} title={t.analytics.analysis[titleKey]} items={analysis[key]} />
      ))}
      {analysis.limitations.length ? (
        <section className="space-y-1 text-xs text-ink-muted">
          <h3 className="text-sm font-semibold text-ink">{t.analytics.analysis.limitations}</h3>
          <ul className="space-y-1">
            {analysis.limitations.map((limitation) => (
              <li key={limitation} className="break-words">· {limitation}</li>
            ))}
          </ul>
        </section>
      ) : null}
      {analysis.follow_up_questions.length ? (
        <section className="space-y-1 text-xs text-ink-muted">
          <h3 className="text-sm font-semibold text-ink">{t.analytics.analysis.followUp}</h3>
          <ul className="space-y-1">
            {analysis.follow_up_questions.map((question) => (
              <li key={question} className="break-words">· {question}</li>
            ))}
          </ul>
        </section>
      ) : null}
      <CopyButton text={readableText(analysis, t.analytics.analysis, t.analytics.analysis.limitations)} />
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
          <ResultAnalysisView analysis={ask.analysis} />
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
