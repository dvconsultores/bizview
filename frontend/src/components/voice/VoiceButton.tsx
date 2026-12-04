import { Mic } from "lucide-react";
import { useT } from "../../i18n";
import type { UseVoice } from "../../voice/useVoice";
import { VoiceChip } from "./VoiceChip";

/** The floating push-to-talk mic (feature 069).
 *
 * 56 px, bottom-right, above the 56 px phone bottom bar, so it never covers a card or the bar
 * (the 068 geometry helper asserts it). Designed on the phone first; desktop shows it only when
 * the super user enables «Mostrar también en escritorio».
 */
export function VoiceButton({ voice, label }: { voice: UseVoice; label?: string }) {
  const t = useT();
  if (!voice.visible) return null;
  const listening = voice.state === "listening";
  const busy = voice.state === "transcribing";
  const blocked = voice.status?.enabled === false;
  const blockedText = blocked ? blockedMessage(voice.status, t) : null;
  return (
    <div
      data-voice-mic
      className="fixed bottom-[calc(4.25rem+env(safe-area-inset-bottom))] right-4 z-40 flex flex-col items-end lg:bottom-6"
    >
      <VoiceChip
        state={voice.state === "idle" ? "understood" : voice.state}
        transcript={voice.transcript}
        message={voice.message}
        choices={voice.choices}
        onChoose={voice.choose}
        onRetry={voice.canRetry ? voice.retry : undefined}
      />
      {blockedText ? (
        <p role="status" className="mb-2 max-w-[min(22rem,calc(100vw-2rem))] rounded-xl bg-toast px-3 py-1.5 text-center text-xs font-medium text-white shadow-raised">
          {blockedText}
        </p>
      ) : null}
      <button
        type="button"
        aria-label={blockedText ?? label ?? t.voice.mic.label}
        aria-pressed={listening}
        disabled={busy || blocked}
        onPointerDown={(event) => {
          event.preventDefault();
          void voice.pressStart();
        }}
        onPointerUp={() => voice.pressEnd()}
        onPointerLeave={() => {
          if (listening) voice.pressEnd();
        }}
        onKeyDown={(event) => {
          if (event.code === "Space" && !event.repeat) {
            event.preventDefault();
            void voice.pressStart();
          }
        }}
        onKeyUp={(event) => {
          if (event.code === "Space") {
            event.preventDefault();
            voice.pressEnd();
          }
        }}
        data-state={voice.state}
        className={`relative inline-flex h-[56px] w-[56px] items-center justify-center rounded-full text-white shadow-raised transition-transform motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 ${
          listening ? "scale-105 bg-danger" : "bg-primary hover:bg-primary-hover"
        } ${busy || blocked ? "opacity-60" : ""}`}
      >
        <Mic className="h-6 w-6" aria-hidden />
        {listening ? (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0 rounded-full ring-2 ring-danger/60"
            style={{ transform: `scale(${1 + Math.min(0.35, voice.level * 0.35)})`, opacity: 0.4 + voice.level }}
          />
        ) : null}
      </button>
      <span className="sr-only" aria-live="polite">
        {voice.message ?? voice.transcript}
      </span>
    </div>
  );
}

function blockedMessage(status: UseVoice["status"], t: ReturnType<typeof useT>): string | null {
  switch (status?.reason) {
    case "user_cap": return t.voice.error.userCap;
    case "installation_cap": return t.voice.error.installationCap;
    case "rate_limited": return t.voice.error.rateLimited(
      status.retry_after_seconds ?? 120);
    default: return null;
  }
}
