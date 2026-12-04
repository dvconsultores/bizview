import { Headphones, KeyRound, ListChecks, Save, ShieldCheck, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { ApiError } from "../../api/client";
import { voiceAdmin, type AdminVoiceSettings, type AdminVoiceUser, type VoiceTranscript } from "../../api/voice";
import { Alert } from "../../components/Alert";
import { Badge } from "../../components/Badge";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { Input } from "../../components/Input";
import { Select } from "../../components/Select";
import { Spinner } from "../../components/Spinner";
import { Switch } from "../../components/Switch";
import { useToast } from "../../components/Toast";
import { useT } from "../../i18n";
import { formatDateTime } from "../../lib/format";

/** Administración → IA → Comandos de voz (feature 069).
 *
 * The key is read from the environment and never sent here or back; the card shows only whether it
 * is configured. The data-boundary sentence is part of the card, not the docs. */
export function VoiceAdminCard() {
  const t = useT();
  const toast = useToast();
  const [data, setData] = useState<AdminVoiceSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [minutes, setMinutes] = useState("300");
  const [transcripts, setTranscripts] = useState<VoiceTranscript[] | null>(null);
  const [showTranscripts, setShowTranscripts] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [people, setPeople] = useState<AdminVoiceUser[] | null>(null);

  const load = () => {
    setError(null);
    voiceAdmin.get()
      .then((settings) => {
        setData(settings);
        setMinutes(String(settings.settings.monthly_minutes));
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : t.common.unexpected));
  };
  useEffect(load, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    voiceAdmin.users()
      .then((result) => setPeople(result.items.filter((item) => item.voice_enabled)))
      .catch(() => setPeople([]));
  }, [data?.granted_users]);

  const save = async (patch: Record<string, unknown>) => {
    if (!data) return;
    setSaving(true);
    setError(null);
    try {
      const next = await voiceAdmin.update(patch);
      setData(next);
      toast(t.voice.admin.saved);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.unexpected);
    } finally {
      setSaving(false);
    }
  };

  const saveMinutes = async () => {
    const parsed = Number(minutes);
    if (!Number.isInteger(parsed) || parsed < 1) return;
    await save({ monthly_minutes: parsed });
  };

  const review = async () => {
    setShowTranscripts(true);
    try {
      const result = await voiceAdmin.transcripts(100);
      setTranscripts(result.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.unexpected);
    }
  };

  const clear = async () => {
    setClearing(true);
    try {
      const result = await voiceAdmin.clearTranscripts();
      setTranscripts([]);
      toast(t.voice.admin.cleared(result.removed));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.unexpected);
    } finally {
      setClearing(false);
    }
  };

  if (error && !data) {
    return (
      <Card className="p-5 sm:p-6">
        <Alert tone="error" action={<Button variant="secondary" onClick={load}>{t.common.retry}</Button>}>
          {error}
        </Alert>
      </Card>
    );
  }
  if (!data) {
    return (
      <Card className="p-5 sm:p-6">
        <div role="status" className="flex justify-center py-6 text-accent">
          <Spinner className="h-6 w-6" />
          <span className="sr-only">{t.common.loading}</span>
        </div>
      </Card>
    );
  }

  const s = data.settings;
  return (
    <Card className="space-y-5 p-5 sm:p-6">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
          <Headphones className="h-5 w-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold text-ink">{t.voice.admin.title}</h2>
          <p className="text-sm text-ink-muted">{t.voice.admin.subtitle}</p>
        </div>
        <Badge tone={s.enabled ? "green" : "gray"}>
          {s.enabled ? t.voice.admin.on : t.voice.admin.off}
        </Badge>
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}

      <div className="flex items-start justify-between gap-4 rounded-xl bg-subtle p-3">
        <div className="min-w-0">
          <p className="font-medium text-ink">{t.voice.admin.enabled}</p>
          <p className="text-sm text-ink-muted">{t.voice.admin.enabledHint}</p>
        </div>
        <Switch checked={s.enabled} label={t.voice.admin.enabled}
                disabled={saving} onChange={(value) => void save({ enabled: value })} />
      </div>

      <dl className="grid gap-4 text-sm sm:grid-cols-2">
        <div>
          <dt className="flex items-center text-ink-muted">
            <KeyRound className="mr-1.5 h-4 w-4" aria-hidden />{t.voice.admin.key}
          </dt>
          <dd className="mt-1">
            <Badge tone={data.key_configured ? "green" : "amber"}>
              {data.key_configured ? t.voice.admin.keySet : t.voice.admin.keyMissing}
            </Badge>
            <p className="mt-1 break-all text-xs text-ink-muted">
              {t.voice.admin.keyEnv}
            </p>
          </dd>
        </div>
        <div>
          <dt className="text-ink-muted">{t.voice.admin.provider}</dt>
          <dd className="mt-1 font-medium text-ink">{t.voice.admin.providerDeepSeek}</dd>
        </div>
        <div>
          <dt className="text-ink-muted">{t.voice.admin.usage}</dt>
          <dd className="mt-1 font-medium text-ink">
            {t.voice.admin.usageValue(data.usage.minutes, data.usage.limit)}
          </dd>
        </div>
        <div>
          <dt className="text-ink-muted">{t.voice.admin.granted}</dt>
          <dd className="mt-1 font-medium text-ink">{data.granted_users}</dd>
        </div>
      </dl>

      <details className="rounded-xl bg-subtle p-3 text-sm">
        <summary className="cursor-pointer font-medium text-ink">
          {t.voice.admin.whoHas(data.granted_users)}
        </summary>
        {people === null ? (
          <p className="mt-2 text-ink-muted">{t.common.loading}</p>
        ) : people.length === 0 ? (
          <p className="mt-2 text-ink-muted">{t.voice.admin.nobody}</p>
        ) : (
          <table className="mt-2 w-full text-left">
            <thead className="text-xs uppercase text-ink-muted">
              <tr>
                <th className="py-1 pr-3">{t.voice.admin.table.user}</th>
                <th className="py-1 pr-3">{t.voice.admin.table.minutes}</th>
                <th className="py-1">{t.voice.admin.table.commands}</th>
              </tr>
            </thead>
            <tbody>
              {people.map((person) => (
                <tr key={person.id} className="border-t border-line-soft">
                  <td className="py-1 pr-3">{person.full_name}</td>
                  <td className="py-1 pr-3">{person.months.minutes.toFixed(1)}</td>
                  <td className="py-1">{person.months.commands}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </details>

      <div className="grid gap-4 sm:grid-cols-2">
        <Select label={t.voice.admin.language} value={s.language} disabled={saving}
                onChange={(event) => void save({ language: event.target.value })}>
          <option value="auto">{t.voice.admin.languageAuto}</option>
          <option value="es">{t.voice.admin.languageEs}</option>
          <option value="en">{t.voice.admin.languageEn}</option>
        </Select>
        <Input label={t.voice.admin.minutes} type="number" min={1} max={100000}
               value={minutes} onChange={(event) => setMinutes(event.target.value)}
               hint={t.voice.admin.minutesHint}
               trailing={
                 <Button variant="ghost" onClick={() => void saveMinutes()} loading={saving}
                         icon={<Save className="h-4 w-4" aria-hidden />}>
                   {t.common.save}
                 </Button>
               } />
      </div>

      <div className="space-y-3">
        <label className="flex items-start justify-between gap-4">
          <span className="min-w-0">
            <span className="block font-medium text-ink">{t.voice.admin.replies}</span>
            <span className="block text-sm text-ink-muted">{t.voice.admin.repliesHint}</span>
          </span>
          <Switch checked={s.spoken_replies} label={t.voice.admin.replies} disabled={saving}
                  onChange={(value) => void save({ spoken_replies: value })} />
        </label>
        <label className="flex items-start justify-between gap-4">
          <span className="min-w-0">
            <span className="block font-medium text-ink">{t.voice.admin.desktop}</span>
            <span className="block text-sm text-ink-muted">{t.voice.admin.desktopHint}</span>
          </span>
          <Switch checked={s.desktop_visible} label={t.voice.admin.desktop} disabled={saving}
                  onChange={(value) => void save({ desktop_visible: value })} />
        </label>
        <label className="flex items-start justify-between gap-4">
          <span className="min-w-0">
            <span className="block font-medium text-ink">{t.voice.admin.transcripts}</span>
            <span className="block text-sm text-ink-muted">{t.voice.admin.transcriptsHint}</span>
          </span>
          <Switch checked={s.store_transcripts} label={t.voice.admin.transcripts} disabled={saving}
                  onChange={(value) => void save({ store_transcripts: value })} />
        </label>
      </div>

      <p className="flex items-start rounded-xl bg-accent-soft p-3 text-sm text-ink-2">
        <ShieldCheck className="mr-2 mt-0.5 h-5 w-5 shrink-0 text-accent" aria-hidden />
        <span>{t.voice.admin.dataBoundary}</span>
      </p>

      <div className="border-t border-line-soft pt-4">
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" icon={<ListChecks className="h-4 w-4" aria-hidden />}
                  onClick={() => void review()}>
            {t.voice.admin.review}
          </Button>
          <Button variant="ghost" icon={<Trash2 className="h-4 w-4" aria-hidden />}
                  loading={clearing} onClick={() => void clear()}>
            {t.voice.admin.clear}
          </Button>
        </div>
        <p className="mt-1 text-xs text-ink-muted">{t.voice.admin.reviewHint}</p>
        {showTranscripts ? (
          transcripts === null ? (
            <p className="mt-3 text-sm text-ink-muted">{t.common.loading}</p>
          ) : transcripts.length === 0 ? (
            <p className="mt-3 text-sm text-ink-muted">{t.voice.admin.noTranscripts}</p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs uppercase text-ink-muted">
                  <tr>
                    <th className="py-1 pr-3">{t.voice.admin.table.when}</th>
                    <th className="py-1 pr-3">{t.voice.admin.table.user}</th>
                    <th className="py-1 pr-3">{t.voice.admin.table.dashboard}</th>
                    <th className="py-1 pr-3">{t.voice.admin.table.transcript}</th>
                    <th className="py-1 pr-3">{t.voice.admin.table.outcome}</th>
                  </tr>
                </thead>
                <tbody>
                  {transcripts.map((row) => (
                    <tr key={row.id} className="border-t border-line-soft">
                      <td className="py-1 pr-3 whitespace-nowrap text-ink-muted">
                        {formatDateTime(row.at)}
                      </td>
                      <td className="py-1 pr-3">{row.user ?? "—"}</td>
                      <td className="py-1 pr-3">{row.dashboard ?? "—"}</td>
                      <td className="py-1 pr-3">{row.transcript ?? t.voice.admin.notStored}</td>
                      <td className="py-1 pr-3">
                        {t.voice.admin.outcomes[row.outcome] ?? row.outcome}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : null}
      </div>
    </Card>
  );
}
