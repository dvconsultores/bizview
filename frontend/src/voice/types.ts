/** Voice command payloads (feature 069). The browser never sees the provider key or a raw intent
 * that has not been validated by the server. */

export type VoiceReason =
  | "disabled"
  | "no_key"
  | "not_granted"
  | "self_disabled"
  | "inactive"
  | "installation_cap"
  | "user_cap"
  | "rate_limited"
  | null;

export interface VoiceStatus {
  installed: boolean;
  key_configured: boolean;
  granted: boolean;
  self_disabled: boolean;
  enabled: boolean;
  desktop_visible: boolean;
  language: "es" | "en" | "auto";
  spoken_replies: boolean;
  store_transcripts: boolean;
  minutes: { used: number; limit: number; left: number };
  commands: { used: number; limit: number; left: number };
  installation: { minutes_used: number; minutes_limit: number };
  reason: VoiceReason;
  retry_after_seconds: number | null;
  limits: {
    max_seconds: number;
    max_bytes: number;
    per_window: number;
    window_seconds: number;
    cooldown_seconds: number;
  };
}

export interface ResolvedFilter {
  dimension: string;
  label: string;
  values: string[];
}

export interface ResolvedRange {
  preset: string;
  from: string;
  to: string;
}

export interface ResolvedCompare {
  mode: string;
  from: string | null;
  to: string | null;
}

export interface ResolvedIntent {
  action: string;
  dashboard: { code: string; report_id: string | null; path: string; title: string } | null;
  period: ResolvedRange | null;
  compare: ResolvedCompare | null;
  filters: ResolvedFilter[];
  unfilter: ResolvedFilter[];
  clear: boolean;
  component: { id: string; title: string } | null;
  noop: boolean;
  reason: string | null;
}

export interface VoiceChoice {
  dimension: string;
  label: string;
  value: string;
}

/** The last validated intent, kept so an ambiguity chip can be applied without a new recording. */
export interface AnalyticsVoiceAnswer {
  status: string;
  headline: string | null;
  facts: Array<{ label: string; key: string | number | null; value: number | null; format: string }>;
  scope: {
    report?: { currency?: string };
    filters: Array<{ dimension: string; label: string; values: string[] }>;
    selection: unknown;
  } | null;
  message: string | null;
}

export interface VoiceResult {
  status: "applied" | "ambiguous" | "refused" | "error";
  transcript: string;
  engine: "parser" | "model" | "none";
  intent: Record<string, unknown> | null;
  resolved: (ResolvedIntent & { analytics?: AnalyticsVoiceAnswer }) | null;
  choices: VoiceChoice[];
  message: string | null;
  duration_ms: number;
  remaining: { minutes: number; commands: number };
}
