import { useEffect, useState } from "react";
import { api } from "../../api/client";
import { Alert } from "../Alert";
import { Button } from "../Button";
import { Card } from "../Card";
import { Switch } from "../Switch";
import { useT } from "../../i18n";

interface Settings {
  enabled: boolean;
  spoken_replies: boolean;
  monthly_questions: number;
  store_questions: boolean;
  retention_days: number;
}
interface AdminData { settings: Settings; asr_configured: boolean; model_configured: boolean;
  outcomes?: { outcome: string; count: number }[] }
interface AdminQuestion { id: number; at: string | null; user: string | null; report: string | null;
  question: string | null; outcome: string; engine: string }

export function AnalyticsAdminCard() {
  const t = useT();
  const [data, setData] = useState<AdminData | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [questions, setQuestions] = useState<AdminQuestion[] | null>(null);
  const loadQuestions = () => {
    api.get<{ items: AdminQuestion[] }>("/api/admin/analytics/questions?limit=20")
      .then((result) => setQuestions(Array.isArray(result.items) ? result.items : []))
      .catch(() => setQuestions([]));
  };
  useEffect(() => {
    api.get<AdminData>("/api/admin/analytics").then((value) => { setData(value); loadQuestions(); })
      .catch(() => setData(null));
  }, []);
  if (!data?.settings) return null;
  const patch = (changes: Partial<Settings>) => {
    setSaving(true);
    setSaved(false);
    api.patch<AdminData>("/api/admin/analytics", changes)
      .then((next) => { setData(next); setSaved(true); })
      .catch(() => undefined)
      .finally(() => setSaving(false));
  };
  return (
    <Card className="space-y-4 p-5 sm:p-6">
      <div>
        <h2 className="text-lg font-semibold text-ink">{t.analytics.admin.title}</h2>
        <p className="text-sm text-ink-muted">{t.analytics.admin.hint}</p>
      </div>
      {!data.asr_configured || !data.model_configured ? (
        <Alert tone="warning">{t.analytics.unavailable}</Alert>
      ) : null}
      <label className="flex items-center justify-between gap-3">
        <span>{t.analytics.admin.enabled}</span>
        <Switch checked={data.settings.enabled} label={t.analytics.admin.enabled} disabled={saving}
          onChange={(value) => patch({ enabled: value })} />
      </label>
      <label className="flex items-center justify-between gap-3">
        <span>{t.analytics.admin.store}</span>
        <Switch checked={data.settings.store_questions} label={t.analytics.admin.store}
          disabled={saving} onChange={(value) => patch({ store_questions: value })} />
      </label>
      <label className="flex items-center justify-between gap-3">
        <span>{t.analytics.admin.spoken}</span>
        <Switch checked={data.settings.spoken_replies} label={t.analytics.admin.spoken}
          disabled={saving} onChange={(value) => patch({ spoken_replies: value })} />
      </label>
      <label className="block text-sm">
        <span>{t.analytics.admin.monthly}</span>
        <input type="number" min={1} max={100000} defaultValue={data.settings.monthly_questions}
          className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2"
          onBlur={(event) => patch({ monthly_questions: Number(event.target.value) })} />
      </label>
      <label className="block text-sm">
        <span>{t.analytics.admin.retention}</span>
        <input type="number" min={1} max={365} defaultValue={data.settings.retention_days}
          className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2"
          onBlur={(event) => patch({ retention_days: Number(event.target.value) })} />
      </label>
      <div className="space-y-2 border-t border-line pt-4">
        <h3 className="text-sm font-semibold text-ink">{t.analytics.review.title}</h3>
        <p className="text-xs text-ink-muted">{t.analytics.review.hint}</p>
        {questions === null ? <p className="text-sm text-ink-muted">{t.common.loading}</p>
          : questions.length === 0 ? <p className="text-sm text-ink-muted">{t.analytics.review.empty}</p>
          : (
            <ul className="divide-y divide-line text-sm">
              {questions.map((item) => (
                <li key={item.id} className="flex justify-between gap-3 py-2">
                  <span className="min-w-0 truncate">{item.question ?? t.analytics.review.notStored}</span>
                  <span className="shrink-0 text-ink-muted">{item.outcome}</span>
                </li>
              ))}
            </ul>
          )}
        <Button variant="ghost" onClick={() => api.del<{ removed: number }>(
          "/api/admin/analytics/questions").then(() => { setQuestions([]); }).catch(() => undefined)}>
          {t.analytics.review.purge}
        </Button>
      </div>
      {data.outcomes?.length ? (
        <ul className="space-y-1 text-sm text-ink-muted">
          {data.outcomes.map((item) => (
            <li key={item.outcome} className="flex justify-between gap-3">
              <span>{item.outcome}</span><span>{item.count}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <Button variant="secondary" loading={saving} onClick={() => patch({})}>{saved ? t.analytics.admin.saved : t.analytics.admin.save}</Button>
    </Card>
  );
}
