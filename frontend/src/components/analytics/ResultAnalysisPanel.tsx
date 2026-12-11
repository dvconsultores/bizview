import { Sparkles } from "lucide-react";
import { useState } from "react";
import type { ReportData } from "../../api/types";
import { useT } from "../../i18n";
import type { AnalyticsSelection, ResultAnalysis, ResultAnalysisItem } from "../../analytics/types";
import { useAnalyze } from "../../analytics/useAnalyze";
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

/** The "Analyze this dashboard result" action, bound to the fetched result and its version. */
export function ResultAnalysisPanel({ reportId, selection, resultVersion, result }:
  { reportId: string; selection: AnalyticsSelection; resultVersion: string | null;
    result: ReportData | null }) {
  const t = useT();
  const ask = useAnalyze(reportId, selection, resultVersion, result);
  const [question, setQuestion] = useState("");

  if (!ask.visible) {
    return <p role="alert" className="text-sm text-ink-muted">{t.analytics.unavailable}</p>;
  }

  return (
    <div className="space-y-5">
      <p className="text-sm text-ink-muted">{t.analytics.analysis.intro}</p>
      {ask.state === "idle" ? (
        <Button variant="primary" icon={<Sparkles className="h-5 w-5" aria-hidden />}
          onClick={() => void ask.analyze()}>
          {t.analytics.analyze}
        </Button>
      ) : null}
      {ask.state === "loading" ? (
        <div role="status" className="flex items-center gap-2 text-sm text-ink-muted">
          <Spinner className="h-5 w-5" />
          {t.analytics.analysis.loading}
        </div>
      ) : null}
      {ask.state === "error" ? (
        <div className="space-y-3">
          <p role="alert" className="text-sm text-danger">{ask.error}</p>
          <Button variant="secondary" onClick={() => void ask.analyze()}>
            {t.analytics.retry}
          </Button>
        </div>
      ) : null}
      {ask.state === "answered" && ask.analysis ? (
        <>
          <ResultAnalysisView analysis={ask.analysis} />
          <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(event) => {
            event.preventDefault();
            const text = question.trim();
            if (!text) return;
            setQuestion("");
            void ask.askFollowUp(text);
          }}>
            <input
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              placeholder={t.analytics.analysis.followUpPlaceholder}
              aria-label={t.analytics.analysis.followUp}
              className="min-h-tap flex-1 rounded-xl border border-line bg-surface px-3 text-base text-ink focus:ring-2 focus:ring-focus"
            />
            <Button type="submit" disabled={!question.trim()}>
              {t.analytics.send}
            </Button>
          </form>
        </>
      ) : null}
    </div>
  );
}
