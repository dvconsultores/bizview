import { useEffect, useRef, useState } from "react";
import { useT } from "../../i18n";
import { formatValue } from "../../lib/numbers";
import { speakAnalytics } from "../../api/analytics";
import { CopyButton } from "../CopyButton";
import { Button } from "../Button";
import type { MetricFormat } from "../../api/types";
import type { AnalyticsResult } from "../../analytics/types";
import { ScopeChip } from "./ScopeChip";

function valueText(value: number | null, format: string, currency = "USD"): string {
  return value === null ? "—" : formatValue(value, format as MetricFormat, currency);
}

export function AnswerPanel({ result, spokenReplies = false }:
  { result: AnalyticsResult; spokenReplies?: boolean }) {
  const t = useT();
  const [playing, setPlaying] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  useEffect(() => () => {
    audio.current?.pause();
    audio.current = null;
  }, []);
  if (result.status === "refused" || result.status === "error") {
    return <p role="alert" className="text-sm text-ink-muted">{result.message ?? t.analytics.empty}</p>;
  }
  const currency = result.scope?.report.currency ?? "USD";
  const text = [result.headline, ...result.facts.map((fact) =>
    `${fact.key ?? fact.label}: ${valueText(fact.value, fact.format, currency)}`)]
    .filter(Boolean).join("\n");
  const play = async () => {
    const fact = result.facts[0];
    if (!fact || playing) return;
    setPlaying(true);
    try {
      const blob = await speakAnalytics({
        metric: fact.label, value: fact.value, previous: fact.previous,
        change_pct: fact.change_pct, format: fact.format,
        period: result.scope?.selection.period_label ?? "",
        compare: result.scope?.selection.compare ?? "",
        currency,
        locale: document.documentElement.lang === "en" ? "en" : "es",
      });
      const url = URL.createObjectURL(blob);
      const player = new Audio(url);
      audio.current = player;
      player.onended = () => { URL.revokeObjectURL(url); setPlaying(false); };
      player.onerror = () => { URL.revokeObjectURL(url); setPlaying(false); };
      await player.play();
    } catch {
      setPlaying(false);
    }
  };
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
        {spokenReplies && result.facts.length > 0 ? (
          <Button variant="secondary" loading={playing} onClick={() => void play()}>
            {t.analytics.listen}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
