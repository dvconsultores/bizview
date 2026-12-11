import { useCallback, useEffect, useRef, useState } from "react";
import type { ReportData } from "../api/types";
import { analyzeResultJson, fetchAnalyticsStatus } from "../api/analytics";
import type { AnalyticsSelection, AnalyticsStatus, ResultAnalysis } from "./types";

export type AnalyzeState = "idle" | "loading" | "answered" | "error";

/**
 * Feature 077: one "Analyze this dashboard result" flow, bound to the fetched result's version.
 * Follow-up questions reuse the same result payload and version, so a dashboard change cannot
 * silently widen the analysis scope.
 */
export function useAnalyze(reportId: string, selection: AnalyticsSelection,
                           resultVersion: string | null, result: ReportData | null) {
  const [status, setStatus] = useState<AnalyticsStatus | null>(null);
  const [state, setState] = useState<AnalyzeState>("idle");
  const [analysis, setAnalysis] = useState<ResultAnalysis | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  const reload = useCallback(() => {
    fetchAnalyticsStatus().then(setStatus).catch(() => undefined);
  }, []);

  useEffect(() => { reload(); }, [reload]);

  const send = useCallback(async (fn: () => Promise<ResultAnalysis>) => {
    if (busy.current) return;
    busy.current = true;
    setState("loading");
    setError(null);
    try {
      const answer = await fn();
      setAnalysis(answer);
      setState("answered");
      reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "error");
      setState("error");
    } finally {
      busy.current = false;
    }
  }, [reload]);

  const analyze = useCallback(() => {
    if (!result || !resultVersion) return;
    void send(() => analyzeResultJson(reportId, selection, resultVersion, result));
  }, [reportId, selection, resultVersion, result, send]);

  const askFollowUp = useCallback((question: string) => {
    if (!question.trim() || !result || !resultVersion) return;
    void send(() => analyzeResultJson(reportId, selection, resultVersion, result, question,
                                      analysis ?? undefined));
  }, [reportId, selection, resultVersion, result, analysis, send]);

  const clear = useCallback(() => {
    setAnalysis(null);
    setError(null);
    setState("idle");
  }, []);

  return { status, state, analysis, error, analyze, askFollowUp, clear, reload,
           visible: !!status?.enabled && !!result && !!resultVersion };
}
