/** Voice command transport (feature 069). Raw audio body: no multipart dependency, and the
 * provider is reached only by the backend. */
import { ApiError } from "../api/client";
import { currentLocale } from "../i18n/live";
import type { VoiceResult, VoiceStatus } from "../voice/types";

const CACHE = { cache: "no-store" as RequestCache };

export async function fetchVoiceStatus(): Promise<VoiceStatus> {
  const response = await fetch("/api/voice/status", {
    credentials: "same-origin",
    ...CACHE,
    headers: { Accept: "application/json", "Accept-Language": currentLocale() },
  });
  if (!response.ok) throw await errorOf(response);
  return response.json() as Promise<VoiceStatus>;
}

export interface CommandContext {
  maximized?: string | null;
  table?: string | null;
  selection?: Record<string, unknown>;
}

export async function sendVoiceCommand(
  blob: Blob,
  options: {
    durationMs: number;
    reportId?: string | null;
    context?: CommandContext;
  },
): Promise<VoiceResult> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 30_000);
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Accept-Language": currentLocale(),
    "Content-Type": blob.type || "application/octet-stream",
    "X-Requested-With": "fetch",
    "X-Voice-Duration-Ms": String(Math.round(options.durationMs)),
    "X-Voice-Locale": currentLocale(),
  };
  if (options.reportId) headers["X-Voice-Report"] = options.reportId;
  if (options.context) headers["X-Voice-Context"] = JSON.stringify(options.context);
  try {
    const response = await fetch("/api/voice/command", {
      method: "POST",
      credentials: "same-origin",
      ...CACHE,
      headers,
      body: blob,
      signal: controller.signal,
    });
    if (!response.ok) throw await errorOf(response);
    return response.json() as Promise<VoiceResult>;
  } finally {
    window.clearTimeout(timer);
  }
}

export interface ReplyFacts {
  metric: string;
  value: number | null;
  previous: number | null;
  change_pct: number | null;
  format: string;
  currency: string;
  period: string;
  compare: string;
  locale: string;
}

/** The spoken reply: Bizview builds the sentence; this only sends structured facts. */
export async function speakReply(facts: ReplyFacts): Promise<Blob | null> {
  const response = await fetch("/api/voice/speak", {
    method: "POST",
    credentials: "same-origin",
    ...CACHE,
    headers: {
      Accept: "audio/wav",
      "Accept-Language": currentLocale(),
      "Content-Type": "application/json",
      "X-Requested-With": "fetch",
    },
    body: JSON.stringify(facts),
  });
  if (!response.ok) return null;
  return response.blob();
}

async function errorOf(response: Response): Promise<ApiError> {
  let data: { error?: Record<string, unknown> } | null = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  const error = (data?.error ?? {}) as {
    code?: string;
    message?: string;
    fields?: Record<string, string>;
    retry_after_seconds?: number;
  };
  return new ApiError(
    response.status,
    error.code ?? "error",
    error.message ?? "Voice command failed",
    error.fields ?? {},
    error.retry_after_seconds,
    error as Record<string, unknown>,
  );
}

export interface AdminVoiceSettings {
  settings: {
    enabled: boolean;
    provider: string;
    language: "es" | "en" | "auto";
    spoken_replies: boolean;
    monthly_minutes: number;
    desktop_visible: boolean;
    store_transcripts: boolean;
  };
  key_configured: boolean;
  provider_available: boolean;
  provider_env: string;
  base_url: string;
  options: { providers: string[]; languages: string[] };
  month: string;
  usage: { minutes: number; limit: number };
  granted_users: number;
  outcomes: { outcome: string; count: number }[];
}

export interface AdminVoiceUser {
  id: number;
  email: string;
  full_name: string;
  role: string;
  voice_enabled: boolean;
  voice_self_disabled: boolean;
  months: { minutes: number; commands: number };
  limits: { minutes: number; commands: number };
}

export interface VoiceTranscript {
  id: number;
  at: string | null;
  user: string | null;
  dashboard: string | null;
  transcript: string | null;
  engine: string;
  outcome: string;
  duration_ms: number;
  intent: Record<string, unknown>;
  error: string | null;
}

export const voiceAdmin = {
  get: () => fetchJson<AdminVoiceSettings>("/api/admin/voice"),
  update: (body: Record<string, unknown>) =>
    sendJson<AdminVoiceSettings>("/api/admin/voice", "PATCH", body),
  users: (q = "") =>
    fetchJson<{ items: AdminVoiceUser[]; total: number }>(
      `/api/admin/voice/users${q ? `?q=${encodeURIComponent(q)}` : ""}`,
    ),
  grant: (role: "user" | "admin", enabled: boolean) =>
    sendJson<{ count: number }>("/api/admin/voice/grant", "POST", { role, enabled }),
  transcripts: (limit = 100) =>
    fetchJson<{ items: VoiceTranscript[]; store_transcripts: boolean }>(
      `/api/admin/voice/transcripts?limit=${limit}`,
    ),
  clearTranscripts: () =>
    sendJson<{ removed: number }>("/api/admin/voice/transcripts", "DELETE", {}),
  setUserVoice: (userId: number, body: Record<string, unknown>) =>
    sendJson<{ voice: unknown }>(`/api/admin/users/${userId}/voice`, "PATCH", body),
};

export async function setMyVoice(enabled: boolean): Promise<{ enabled: boolean }> {
  return sendJson<{ enabled: boolean }>("/api/me/voice", "PATCH", { enabled });
}

async function fetchJson<T>(path: string): Promise<T> {
  const response = await fetch(path, {
    credentials: "same-origin",
    ...CACHE,
    headers: { Accept: "application/json", "Accept-Language": currentLocale() },
  });
  if (!response.ok) throw await errorOf(response);
  return response.json() as Promise<T>;
}

async function sendJson<T>(
  path: string,
  method: "POST" | "PATCH" | "DELETE",
  body: Record<string, unknown>,
): Promise<T> {
  const response = await fetch(path, {
    method,
    credentials: "same-origin",
    ...CACHE,
    headers: {
      Accept: "application/json",
      "Accept-Language": currentLocale(),
      "Content-Type": "application/json",
      "X-Requested-With": "fetch",
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw await errorOf(response);
  return response.json() as Promise<T>;
}
