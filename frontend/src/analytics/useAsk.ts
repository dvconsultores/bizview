import { useCallback, useEffect, useRef, useState } from "react";
import { askAnalyticsAudio, askAnalyticsJson, fetchAnalyticsStatus } from "../api/analytics";
import { requestMicrophone } from "../voice/microphone";
import type { AnalyticsChoice, AnalyticsResult, AnalyticsSelection, AnalyticsStatus } from "./types";

export type AskState = "idle" | "listening" | "transcribing" | "answered" | "error";

export function useAsk(reportId: string, selection: AnalyticsSelection) {
  const [status, setStatus] = useState<AnalyticsStatus | null>(null);
  const [state, setState] = useState<AskState>("idle");
  const [level, setLevel] = useState(0);
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState<AnalyticsResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const recorder = useRef<import("../voice/recorder").VoiceRecorder | null>(null);
  const busy = useRef(false);
  const autoStopping = useRef(false);
  const previousScope = useRef<Record<string, unknown> | null>(null);

  const reload = useCallback(() => {
    fetchAnalyticsStatus().then(setStatus).catch(() => undefined);
  }, []);

  useEffect(() => { reload(); }, [reload]);

  const send = useCallback(async (fn: () => Promise<AnalyticsResult>) => {
    setState("transcribing");
    setError(null);
    try {
      const answer = await fn();
      setResult(answer);
      previousScope.current = (answer.scope as Record<string, unknown> | null) ?? null;
      setState(answer.status === "error" ? "error" : "answered");
      if (answer.status === "error") setError(answer.message);
      reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "error");
      setState("error");
    }
  }, [reload]);

  const start = useCallback(async () => {
    if (busy.current || !status?.enabled) return;
    busy.current = true;
    setError(null);
    setResult(null);
    try {
      // Keep the user gesture: request the stream before the lazy recorder import.
      const stream = requestMicrophone();
      const { VoiceRecorder } = await import("../voice/recorder");
      const rec = new VoiceRecorder();
      rec.onLevel = setLevel;
      rec.onAutoStop = () => {
        if (!autoStopping.current) {
          autoStopping.current = true;
          void stop();
        }
      };
      recorder.current = rec;
      await rec.start(stream);
      setState("listening");
    } catch (err) {
      setError(err instanceof Error ? err.message : "microphone");
      setState("error");
      busy.current = false;
    }
  }, [status?.enabled]);

  const stop = useCallback(async () => {
    const rec = recorder.current;
    if (!rec || !busy.current) return;
    recorder.current = null;
    autoStopping.current = false;
    setState("transcribing");
    try {
      const recording = await rec.stop();
      if (!recording) {
        setError("No audio");
        setState("error");
        busy.current = false;
        return;
      }
      await send(() => askAnalyticsAudio(recording.blob, recording.durationMs,
                                         reportId, selection, previousScope.current));
    } catch (err) {
      setError(err instanceof Error ? err.message : "error");
      setState("error");
    } finally {
      busy.current = false;
      setLevel(0);
    }
  }, [reportId, selection, send]);

  const askText = useCallback(async (text: string) => {
    if (!text.trim() || busy.current) return;
    busy.current = true;
    setQuestion(text);
    await send(() => askAnalyticsJson(text, reportId, selection, undefined, undefined,
                                      previousScope.current));
    busy.current = false;
  }, [reportId, selection, send]);

  const choose = useCallback(async (choice: AnalyticsChoice) => {
    if (busy.current) return;
    busy.current = true;
    setQuestion(choice.label);
    await send(() => askAnalyticsJson(choice.label, reportId, selection, choice.id,
                                      choice.query, previousScope.current));
    busy.current = false;
  }, [reportId, selection, send]);

  const clear = useCallback(() => {
    previousScope.current = null;
    setResult(null);
    setError(null);
    setQuestion("");
    setState("idle");
  }, []);

  return { status, state, level, question, result, error, start, stop, askText, choose,
           clear, reload, visible: !!status?.enabled };
}
