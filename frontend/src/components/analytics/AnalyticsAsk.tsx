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
  const [text, setText] = useState("");
  if (!ask.visible) return null;
  return (
    <>
      <Button variant="secondary" icon={<MessageCircleQuestion className="h-5 w-5" aria-hidden />}
        onClick={() => { setOpen(true); ask.reload(); }}>
        {t.analytics.ask}
      </Button>
      <View open={open} title={t.analytics.title}
        onClose={() => { ask.clear(); setText(""); setOpen(false); }}>
        <div className="space-y-5">
          <p className="text-sm text-ink-muted">{t.analytics.intro}</p>
          <p className="text-xs text-ink-muted">{t.analytics.questionsLeft(ask.status?.questions.left ?? 0)}</p>
          <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(event) => {
            event.preventDefault();
            void ask.askText(text).then(() => setText(""));
          }}>
            <input
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder={t.analytics.title}
              aria-label={t.analytics.ask}
              className="min-h-tap flex-1 rounded-xl border border-line bg-surface px-3 text-base text-ink focus:ring-2 focus:ring-focus"
            />
            <Button type="submit" loading={ask.state === "transcribing"} disabled={!text.trim()}>
              {t.analytics.send}
            </Button>
          </form>
          {ask.error ? <p role="alert" className="text-sm text-danger">{ask.error}</p> : null}
          {ask.result ? <AnswerPanel result={ask.result} /> : null}
          {ask.result?.choices.length ? (
            <ClarifyChoices choices={ask.result.choices}
              onChoose={(choice) => void ask.choose(choice)} />
          ) : null}
        </div>
      </View>
    </>
  );
}
