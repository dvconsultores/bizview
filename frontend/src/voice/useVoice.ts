/** The voice command state machine (feature 069): status, recording, upload and choices.
 *
 * No provider code is loaded while voice is disabled: the recorder module is imported the first
 * time the mic is pressed, so an installation without a key never downloads the audio path.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "../api/client";
import { fetchVoiceStatus, sendVoiceCommand, type CommandContext } from "../api/voice";
import { t as liveT } from "../i18n/live";
import { microphoneProblem, requestMicrophone, stopStream } from "./microphone";
import type { ResolvedIntent, VoiceChoice, VoiceResult, VoiceStatus } from "./types";
import { formatValue } from "../lib/numbers";
import type { AutoStopReason, Recording } from "./recorder";

export type VoiceState = "idle" | "listening" | "transcribing" | "understood" | "not_understood";

const CHIP_MS = 6_000;
const TAP_MS = 400;

function useNarrow(): boolean {
  const query = "(max-width: 1023px)";
  const [narrow, setNarrow] = useState(
    () => typeof window !== "undefined" && typeof window.matchMedia === "function"
      && window.matchMedia(query).matches,
  );
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const media = window.matchMedia(query);
    const update = () => setNarrow(media.matches);
    update();
    media.addEventListener?.("change", update);
    return () => media.removeEventListener?.("change", update);
  }, []);
  return narrow;
}

/** The viewport rule of the brief: phones/tablets always, desktop only when enabled. */
export function voiceVisible(status: VoiceStatus | null, narrow: boolean): boolean {
  if (!status || !status.installed || !status.granted || !(narrow || status.desktop_visible)) {
    return false;
  }
  // A cap or a cool-down keeps the mic on screen but disabled, so the reason is visible; a missing
  // grant, a missing key or the installation switch removes it.
  return !["disabled", "no_key", "not_granted", "inactive", "self_disabled"].includes(
    status.reason ?? "",
  );
}

export interface UseVoiceOptions {
  reportId?: string | null;
  context: () => CommandContext;
  onApply: (resolved: ResolvedIntent) => void;
  /** called after a successful command so the page can refresh its status/remaining minutes */
  onAfterCommand?: () => void;
}

export interface UseVoice {
  status: VoiceStatus | null;
  visible: boolean;
  state: VoiceState;
  level: number;
  transcript: string;
  message: string | null;
  choices: VoiceChoice[];
  canRetry: boolean;
  pressStart: () => Promise<void>;
  pressEnd: () => void;
  choose: (choice: VoiceChoice) => void;
  retry: () => void;
  clear: () => void;
  reload: () => void;
}

export function useVoice(options: UseVoiceOptions): UseVoice {
  const narrow = useNarrow();
  const [status, setStatus] = useState<VoiceStatus | null>(null);
  const [state, setState] = useState<VoiceState>("idle");
  const [level, setLevel] = useState(0);
  const [transcript, setTranscript] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [choices, setChoices] = useState<VoiceChoice[]>([]);
  const [canRetry, setCanRetry] = useState(false);
  const lastRecording = useRef<Recording | null>(null);
  const recorder = useRef<import("./recorder").VoiceRecorder | null>(null);
  const busy = useRef(false);
  const starting = useRef(false);
  const autoStopped = useRef(false);
  const finishing = useRef(false);
  const pressedAt = useRef(0);
  const chipTimer = useRef<number | undefined>(undefined);
  const errorTimer = useRef<number | undefined>(undefined);
  const lastIntentAction = useRef("filter");
  const statusRef = useRef<VoiceStatus | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const load = useCallback(() => {
    if (typeof window === "undefined") return;
    fetchVoiceStatus()
      .then((data) => {
        statusRef.current = data;
        setStatus(data);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    load();
    return () => {
      recorder.current?.cancel();
      if (chipTimer.current) window.clearTimeout(chipTimer.current);
      if (errorTimer.current) window.clearTimeout(errorTimer.current);
    };
  }, [load]);

  const visible = voiceVisible(status, narrow);

  const showChip = useCallback((text: string) => {
    setTranscript(text);
    if (chipTimer.current) window.clearTimeout(chipTimer.current);
    chipTimer.current = window.setTimeout(() => {
      setTranscript("");
      setState((current) => (current === "understood" ? "idle" : current));
    }, CHIP_MS);
  }, []);

  const fail = useCallback((text: string) => {
    setState("not_understood");
    setMessage(text);
    if (errorTimer.current) window.clearTimeout(errorTimer.current);
    errorTimer.current = window.setTimeout(() => {
      setState((current) => (current === "not_understood" ? "idle" : current));
      setMessage(null);
    }, 4_000);
  }, []);

  const send = useCallback(async (recording: Recording) => {
    if (busy.current) return;
    busy.current = true;
    setState("transcribing");
    setChoices([]);
    lastRecording.current = recording;
    setCanRetry(false);
    try {
      const result: VoiceResult = await sendVoiceCommand(recording.blob, {
        durationMs: recording.durationMs,
        reportId: optionsRef.current.reportId,
        context: optionsRef.current.context(),
      });
      if (result.transcript) showChip(`“${result.transcript}”`);
      if (result.status === "applied" && result.resolved) {
        lastIntentAction.current = result.resolved.action;
        if (result.resolved.analytics) {
          const analytics = result.resolved.analytics;
          const fact = analytics.facts?.[0];
          const value = fact && fact.value !== null
            ? formatValue(fact.value, fact.format as never,
                          analytics.scope?.report?.currency ?? "USD") : null;
          setMessage(analytics.headline || (value ? `${fact?.label}: ${value}` : analytics.message));
          if (result.resolved.filters.length || result.resolved.period || result.resolved.compare) {
            optionsRef.current.onApply(result.resolved);
          }
          setState("understood");
          lastRecording.current = null;
        } else {
          optionsRef.current.onApply(result.resolved);
          setState("understood");
          setMessage(null);
          lastRecording.current = null;
        }
        lastRecording.current = null;
      } else if (result.status === "ambiguous") {
        setState("understood");
        setChoices(result.choices);
        setMessage(result.message ?? liveT.voice.message.ambiguous);
        lastRecording.current = null;
      } else {
        setCanRetry(true);
        fail(result.message ?? liveT.voice.message.notUnderstood);
      }
    } catch (error) {
      const apiError = error instanceof ApiError ? error : null;
      setCanRetry(true);
      if (apiError?.code === "rate_limited" && apiError.retryAfter) {
        fail(liveT.voice.error.rateLimited(apiError.retryAfter));
      } else {
        fail(apiError?.message ?? liveT.voice.message.notUnderstood);
      }
    } finally {
      busy.current = false;
      optionsRef.current.onAfterCommand?.();
      load();
    }
  }, [fail, load, showChip]);

  const stopAndSend = useCallback(async () => {
    if (finishing.current || !recorder.current) return;
    finishing.current = true;
    try {
      const recording = await recorder.current.stop();
      recorder.current = null;
      setLevel(0);
      if (!recording) {
        setState("idle");
        return;
      }
      const limit = statusRef.current?.limits.max_bytes ?? 1_048_576;
      if (recording.blob.size > limit) {
        fail(liveT.voice.error.audioTooLarge);
        return;
      }
      if (recording.durationMs > (statusRef.current?.limits.max_seconds ?? 20) * 1_000) {
        fail(liveT.voice.error.audioTooLong);
        return;
      }
      await send(recording);
    } finally {
      finishing.current = false;
    }
  }, [fail, send]);

  const autoStop = useCallback((_reason: AutoStopReason) => {
    if (autoStopped.current) return;
    autoStopped.current = true;
    // The level meter is only a hint. Some mobile browsers keep the analyser silent while the
    // recorder still captures audio, so a "no speech" reading must still upload the clip and let
    // the provider transcribe it instead of discarding a valid recording.
    void stopAndSend();
  }, [stopAndSend]);

  const pressStart = useCallback(async () => {
    if (!visible || busy.current || starting.current || !statusRef.current?.enabled) return;
    if (state === "listening") {
      await stopAndSend();
      return;
    }
    pressedAt.current = Date.now();
    autoStopped.current = false;
    lastRecording.current = null;
    setCanRetry(false);
    setMessage(null);
    starting.current = true;
    let pending: Promise<MediaStream> | null = null;
    try {
      // Ask while the pointer/key event is still a user gesture. On Firefox and Safari, awaiting
      // the lazy recorder import first loses that activation, so the permission prompt never
      // appears. The stream is then handed to the recorder once its module has loaded.
      pending = requestMicrophone();
      const module = await import("./recorder");
      const instance = new module.VoiceRecorder();
      instance.onLevel = (value) => setLevel(value);
      instance.onAutoStop = (reason) => autoStop(reason);
      recorder.current = instance;
      await instance.start(pending);
      // Set this immediately after the recorder is ready. Otherwise the user can release a
      // normal tap before React commits `listening`, leaving the stream open until auto-stop.
      setState("listening");
    } catch (error) {
      if (pending) void pending.then(stopStream).catch(() => undefined);
      recorder.current?.cancel();
      recorder.current = null;
      setLevel(0);
      fail(microphoneMessage(error));
    } finally {
      starting.current = false;
    }
  }, [autoStop, fail, state, stopAndSend, visible]);

  const pressEnd = useCallback(() => {
    if (state !== "listening") return;
    if (Date.now() - pressedAt.current < TAP_MS) return; // a tap keeps recording until the next tap
    void stopAndSend();
  }, [state, stopAndSend]);

  const retry = useCallback(() => {
    const recording = lastRecording.current;
    if (!recording || busy.current) return;
    void send(recording);
  }, [send]);

  const choose = useCallback((choice: VoiceChoice) => {
    const action = lastIntentAction.current === "unfilter" ? "unfilter" : "filter";
    setChoices([]);
    setMessage(null);
    optionsRef.current.onApply({
      action,
      dashboard: null,
      period: null,
      compare: null,
      filters: action === "filter"
        ? [{ dimension: choice.dimension, label: choice.label, values: [choice.value] }]
        : [],
      unfilter: action === "unfilter"
        ? [{ dimension: choice.dimension, label: choice.label, values: [choice.value] }]
        : [],
      clear: false,
      component: null,
      noop: false,
      reason: null,
    });
    showChip(`${choice.label}: ${choice.value}`);
  }, [showChip]);

  const clear = useCallback(() => {
    setChoices([]);
    setMessage(null);
    setTranscript("");
    setState("idle");
    lastRecording.current = null;
    setCanRetry(false);
  }, []);

  return {
    status,
    visible,
    state,
    level,
    transcript,
    message,
    choices,
    canRetry,
    pressStart,
    pressEnd,
    choose,
    retry,
    clear,
    reload: load,
  };
}

function microphoneMessage(error: unknown): string {
  switch (microphoneProblem(error)) {
    case "denied": return liveT.voice.permissionDenied;
    case "not_found": return liveT.voice.error.noMicrophone;
    case "busy": return liveT.voice.error.microphoneBusy;
    case "insecure": return liveT.voice.error.insecure;
    case "unsupported": return liveT.voice.error.unsupported;
    default: return liveT.voice.error.recorder;
  }
}
