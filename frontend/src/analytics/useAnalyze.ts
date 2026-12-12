import { useCallback, useEffect, useRef, useState } from "react";
import type { ReportData } from "../api/types";
import { ApiError } from "../api/client";
import {
  analyzeResultJson,
  fetchAnalyticsStatus,
  fetchRecentQuestions,
  saveAnalyticsQuestion,
} from "../api/analytics";
import type {
  AnalyticsSelection,
  AnalyticsStatus,
  ResultAnalysis,
  SavedQuestion,
} from "./types";

export type AnalyzeState = "idle" | "submitting" | "success" | "error";

export interface AnalyzeError {
  code: string;
  message: string;
  status: number | null;
}

/**
 * Feature 078: one report-scoped question flow, bound to the fetched result's version.
 *
 * The question and the analysis share the same payload and version, so a dashboard change cannot
 * silently widen the scope. Saving is governed by the installation's existing setting.
 */
export function useAnalyze(reportId: string, selection: AnalyticsSelection,
                           resultVersion: string | null, result: ReportData | null) {
  const [status, setStatus] = useState<AnalyticsStatus | null>(null);
  const [statusError, setStatusError] = useState(false);
  const [state, setState] = useState<AnalyzeState>("idle");
  const [analysis, setAnalysis] = useState<ResultAnalysis | null>(null);
  const [error, setError] = useState<AnalyzeError | null>(null);
  const [saved, setSaved] = useState(false);
  const [recent, setRecent] = useState<SavedQuestion[]>([]);
  const busy = useRef(false);

  const reloadRecent = useCallback(() => {
    fetchRecentQuestions()
      .then((answer) => setRecent(answer.store_questions ? answer.items : []))
      .catch(() => undefined);
  }, []);

  const reload = useCallback(() => {
    fetchAnalyticsStatus()
      .then((answer) => {
        setStatus(answer);
        setStatusError(false);
        if (answer.store_questions) reloadRecent();
      })
      .catch(() => {
        setStatusError(true);
        // A status endpoint that cannot be read must not hide the form: the analysis endpoint
        // still refuses with a safe code if the surface is unavailable.
        setStatus(null);
      });
  }, [reloadRecent]);

  useEffect(() => { reload(); }, [reload]);

  const fail = useCallback((err: unknown) => {
    if (err instanceof ApiError) {
      setError({ code: err.code, message: err.message, status: err.status });
    } else {
      setError({ code: "provider_error",
                 message: err instanceof Error ? err.message : "error", status: null });
    }
    setState("error");
  }, []);

  const analyze = useCallback(async (question?: string) => {
    if (busy.current || !result || !resultVersion) return;
    busy.current = true;
    setState("submitting");
    setError(null);
    setSaved(false);
    try {
      const answer = await analyzeResultJson(reportId, selection, resultVersion, result,
                                             question?.trim() || undefined, analysis ?? undefined);
      setAnalysis(answer);
      setSaved(Boolean(answer.saved));
      setState("success");
      if (answer.store_questions ?? status?.store_questions) reloadRecent();
      reload();
    } catch (err) {
      fail(err);
    } finally {
      busy.current = false;
    }
  }, [analysis, fail, reload, reloadRecent, reportId, result, resultVersion, selection, status]);

  const saveQuestion = useCallback(async (question: string) => {
    if (!question.trim() || busy.current) return;
    busy.current = true;
    setError(null);
    try {
      await saveAnalyticsQuestion(reportId, question.trim());
      setSaved(true);
      reloadRecent();
    } catch (err) {
      fail(err);
    } finally {
      busy.current = false;
    }
  }, [fail, reloadRecent, reportId]);

  const clear = useCallback(() => {
    setAnalysis(null);
    setError(null);
    setState("idle");
    setSaved(false);
  }, []);

  const analysisUnavailable = status?.analysis ? !status.analysis.available : false;
  const storeQuestions = Boolean(status?.store_questions ?? analysis?.store_questions);

  return {
    status, statusError, state, analysis, error, saved, recent, storeQuestions,
    blockedReason: analysisUnavailable ? (status?.analysis?.reason ?? "unavailable") : null,
    contextReady: Boolean(result && resultVersion),
    analyze, saveQuestion, clear, reload, reloadRecent,
    visible: Boolean(result && resultVersion) && !analysisUnavailable,
  };
}
