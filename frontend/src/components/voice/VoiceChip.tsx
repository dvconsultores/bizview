import { AlertCircle, Check, Loader2 } from "lucide-react";
import { useT } from "../../i18n";
import type { VoiceChoice } from "../../voice/types";

export type VoiceChipState = "listening" | "transcribing" | "understood" | "not_understood";

/** The transcript chip and the ambiguity choices (feature 069). Kept outside the button so the
 * level meter and the text never overlap the 56 px target. */
export function VoiceChip({
  state,
  transcript,
  message,
  choices,
  onChoose,
  onRetry,
}: {
  state: VoiceChipState;
  transcript: string;
  message: string | null;
  choices: VoiceChoice[];
  onChoose: (choice: VoiceChoice) => void;
  onRetry?: () => void;
}) {
  const t = useT();
  if (choices.length > 0) {
    return (
      <div
        role="group"
        aria-label={t.voice.choices.title}
        className="pointer-events-auto mb-2 w-[min(20rem,calc(100vw-2rem))] rounded-xl border border-line bg-surface p-3 shadow-raised"
      >
        <p className="mb-2 text-sm font-medium text-ink">{t.voice.choices.title}</p>
        <ul className="flex flex-wrap gap-2">
          {choices.map((choice) => (
            <li key={`${choice.dimension}:${choice.value}`}>
              <button
                type="button"
                onClick={() => onChoose(choice)}
                className="min-h-tap rounded-full border border-line bg-subtle px-3 text-sm font-medium text-ink hover:bg-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                {choice.value}
              </button>
            </li>
          ))}
        </ul>
      </div>
    );
  }
  if (state === "listening") {
    return (
      <p className="pointer-events-none mb-2 rounded-full bg-toast px-3 py-1.5 text-center text-xs font-medium text-white shadow-raised">
        {t.voice.state.listening}
      </p>
    );
  }
  if (state === "transcribing") {
    return (
      <p
        role="status"
        className="pointer-events-none mb-2 flex items-center justify-center gap-1.5 rounded-full bg-toast px-3 py-1.5 text-center text-xs font-medium text-white shadow-raised"
      >
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
        {t.voice.state.transcribing}
      </p>
    );
  }
  if (message) {
    return (
      <p
        role="status"
        className="pointer-events-none mb-2 flex max-w-[min(22rem,calc(100vw-2rem))] items-start gap-1.5 rounded-xl bg-toast px-3 py-1.5 text-left text-xs text-white shadow-raised"
      >
        {state === "not_understood"
          ? <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          : <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />}
        <span className="min-w-0 flex-1">{message}</span>
        {state === "not_understood" && onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className="pointer-events-auto min-h-tap shrink-0 rounded-full bg-primary px-2 text-[11px] font-semibold text-white hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            {t.voice.retry}
          </button>
        ) : null}
      </p>
    );
  }
  if (transcript) {
    return (
      <p className="pointer-events-none mb-2 max-w-[min(22rem,calc(100vw-2rem))] rounded-xl bg-toast px-3 py-1.5 text-center text-xs font-medium text-white shadow-raised">
        {transcript}
      </p>
    );
  }
  return null;
}
