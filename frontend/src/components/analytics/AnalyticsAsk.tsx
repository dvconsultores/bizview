import { MessageCircleQuestion } from "lucide-react";
import { useMemo, useState } from "react";
import { useT } from "../../i18n";
import type { AnalyticsSelection } from "../../analytics/types";
import { useAsk } from "../../analytics/useAsk";
import { Button } from "../Button";
import { View } from "../View";
import { AnswerPanel } from "./AnswerPanel";
import { ClarifyChoices } from "./ClarifyChoices";

export function AnalyticsAsk({ reportId, selection }:
  { reportId: string; selection: AnalyticsSelection }) {
  const t = useT();
  const ask = useAsk(reportId, useMemo(() => selection, [selection]));
  const [open, setOpen] = useState(false);
  if (!ask.visible) return null;
  return (
    <>
      <Button variant="secondary" icon={<MessageCircleQuestion className="h-5 w-5" aria-hidden />}
        onClick={() => { setOpen(true); ask.reload(); }}>
        {t.analytics.ask}
      </Button>
      <View open={open} title={t.analytics.title}
        onClose={() => { if (ask.state === "listening") void ask.stop(); ask.clear(); setOpen(false); }}>
        <div className="space-y-5">
          <p className="text-sm text-ink-muted">{t.analytics.intro}</p>
          <p className="text-xs text-ink-muted">{t.analytics.questionsLeft(ask.status?.questions.left ?? 0)}</p>
          <Button variant={ask.state === "listening" ? "danger" : "primary"} block
            loading={ask.state === "transcribing"}
            onClick={() => ask.state === "listening" ? void ask.stop() : void ask.start()}>
            {ask.state === "listening" ? t.analytics.stop : t.analytics.record}
          </Button>
          {ask.state === "listening" ? <p role="status" className="text-sm">{t.analytics.listening}</p> : null}
          {ask.state === "transcribing" ? <p role="status" className="text-sm">{t.analytics.transcribing}</p> : null}
          {ask.error ? <p role="alert" className="text-sm text-danger">{ask.error}</p> : null}
          {ask.result ? <AnswerPanel result={ask.result} spokenReplies={ask.status?.spoken_replies} /> : null}
          {ask.result?.choices.length ? (
            <ClarifyChoices choices={ask.result.choices}
              onChoose={(choice) => void ask.choose(choice)} />
          ) : null}
        </div>
      </View>
    </>
  );
}
