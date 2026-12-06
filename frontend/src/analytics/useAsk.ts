import { useCallback, useEffect, useRef, useState } from "react";
import { askAnalyticsJson, fetchAnalyticsStatus } from "../api/analytics";
import type { AnalyticsChoice, AnalyticsResult, AnalyticsSelection, AnalyticsStatus } from "./types";

export type AskState = "idle" | "transcribing" | "answered" | "error";

export function useAsk(reportId: string, selection: AnalyticsSelection) {
  const [status, setStatus] = useState<AnalyticsStatus | null>(null);
  const [state, setState] = useState<AskState>("idle");
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState<AnalyticsResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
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

  return { status, state, question, result, error, askText, choose, clear, reload,
           visible: !!status?.enabled };
}
