import { ApiError } from "../api/client";
import { currentLocale } from "../i18n/live";
import type { AnalyticsResult, AnalyticsSelection, AnalyticsStatus } from "../analytics/types";

const CACHE = { cache: "no-store" as RequestCache };

export async function fetchAnalyticsStatus(): Promise<AnalyticsStatus> {
  const response = await fetch("/api/analytics/status", {
    credentials: "same-origin", ...CACHE,
    headers: { Accept: "application/json", "Accept-Language": currentLocale() },
  });
  if (!response.ok) throw await errorOf(response);
  return response.json() as Promise<AnalyticsStatus>;
}

export async function askAnalyticsJson(
  question: string, reportId: string, selection: AnalyticsSelection,
  choiceId?: string, previousQuery?: Record<string, unknown>,
  previousScope?: Record<string, unknown> | null,
): Promise<AnalyticsResult> {
  const response = await fetch("/api/analytics/ask", {
    method: "POST", credentials: "same-origin", ...CACHE,
    headers: { Accept: "application/json", "Accept-Language": currentLocale(),
      "Content-Type": "application/json", "X-Requested-With": "fetch" },
    body: JSON.stringify({ question, report_id: reportId, selection,
      choice_id: choiceId ?? null, previous_query: previousQuery ?? null,
      previous_scope: previousScope ?? null, locale: currentLocale() }),
  });
  if (!response.ok) throw await errorOf(response);
  return response.json() as Promise<AnalyticsResult>;
}

export async function askAnalyticsAudio(
  blob: Blob, durationMs: number, reportId: string, selection: AnalyticsSelection,
  previousScope?: Record<string, unknown> | null,
): Promise<AnalyticsResult> {
  const response = await fetch("/api/analytics/ask/audio", {
    method: "POST", credentials: "same-origin", ...CACHE,
    headers: {
      Accept: "application/json", "Accept-Language": currentLocale(),
      "Content-Type": blob.type || "application/octet-stream",
      "X-Requested-With": "fetch",
      "X-Analytics-Duration-Ms": String(Math.round(durationMs)),
      "X-Analytics-Report": reportId,
      "X-Analytics-Selection": JSON.stringify(selection),
      ...(previousScope ? { "X-Analytics-Previous-Scope": JSON.stringify(previousScope) } : {}),
      "X-Analytics-Locale": currentLocale(),
    },
    body: blob,
  });
  if (!response.ok) throw await errorOf(response);
  return response.json() as Promise<AnalyticsResult>;
}

async function errorOf(response: Response): Promise<ApiError> {
  let data: { error?: Record<string, unknown> } | null = null;
  try { data = await response.json(); } catch { data = null; }
  const error = (data?.error ?? {}) as { code?: string; message?: string;
    fields?: Record<string, string>; retry_after_seconds?: number };
  return new ApiError(response.status, error.code ?? "error",
    error.message ?? "Analytics question failed", error.fields ?? {},
    error.retry_after_seconds, error as Record<string, unknown>);
}

export async function setMyAnalytics(enabled: boolean): Promise<{ enabled: boolean }> {
  const response = await fetch("/api/me/analytics", {
    method: "PATCH", credentials: "same-origin", ...CACHE,
    headers: { Accept: "application/json", "Accept-Language": currentLocale(),
      "Content-Type": "application/json", "X-Requested-With": "fetch" },
    body: JSON.stringify({ enabled }),
  });
  if (!response.ok) throw await errorOf(response);
  return response.json() as Promise<{ enabled: boolean }>;
}

export async function grantAnalytics(
  role: "user" | "admin", enabled: boolean,
): Promise<{ count: number }> {
  const response = await fetch("/api/admin/analytics/grant", {
    method: "POST", credentials: "same-origin", ...CACHE,
    headers: { Accept: "application/json", "Accept-Language": currentLocale(),
      "Content-Type": "application/json", "X-Requested-With": "fetch" },
    body: JSON.stringify({ role, enabled }),
  });
  if (!response.ok) throw await errorOf(response);
  return response.json() as Promise<{ count: number }>;
}

export interface SpokenFacts {
  metric: string;
  value: number | null;
  previous?: number | null;
  change_pct?: number | null;
  format?: string;
  currency?: string;
  period?: string;
  compare?: string;
  locale?: string;
}

export async function speakAnalytics(facts: SpokenFacts): Promise<Blob> {
  const response = await fetch("/api/analytics/speak", {
    method: "POST", credentials: "same-origin", ...CACHE,
    headers: { Accept: "audio/wav", "Accept-Language": currentLocale(),
      "Content-Type": "application/json", "X-Requested-With": "fetch" },
    body: JSON.stringify(facts),
  });
  if (!response.ok) throw await errorOf(response);
  return response.blob();
}
