import { BarChart3 } from "lucide-react";
import { useEffect, useState } from "react";
import { fetchAnalyticsStatus, setMyAnalytics } from "../../api/analytics";
import type { AnalyticsStatus } from "../../analytics/types";
import { Card } from "../Card";
import { Switch } from "../Switch";
import { useT } from "../../i18n";

export function AnalyticsProfileCard() {
  const t = useT();
  const [status, setStatus] = useState<AnalyticsStatus | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => { fetchAnalyticsStatus().then(setStatus).catch(() => setStatus(null)); }, []);
  if (!status?.granted) return null;
  const on = !status.self_disabled;
  return (
    <Card className="space-y-4 p-5 sm:p-6">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
          <BarChart3 className="h-5 w-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold text-ink">{t.analytics.profile.title}</h2>
          <p className="text-sm text-ink-muted">{t.analytics.profile.hint}</p>
        </div>
        <Switch checked={on} label={t.analytics.profile.switch} disabled={saving}
          onChange={(value) => {
            setSaving(true);
            setMyAnalytics(value).then(() => setStatus({ ...status, self_disabled: !value,
              enabled: value })).catch(() => undefined).finally(() => setSaving(false));
          }} />
      </div>
      <p className="text-sm text-ink-muted">{t.analytics.profile.usage(status.questions.used,
        status.questions.limit)}</p>
    </Card>
  );
}
