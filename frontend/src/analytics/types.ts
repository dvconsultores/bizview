export interface AnalyticsFact {
  metric: string;
  label: string;
  format: string;
  better: "higher" | "lower";
  value: number | null;
  previous: number | null;
  change_pct: number | null;
  change_new: boolean;
  dimension: string | null;
  key: string | number | null;
  share: number | null;
}

export interface AnalyticsChoice {
  id: string;
  kind: "metric" | "dimension";
  label: string;
  value: string;
  query?: Record<string, unknown>;
}

export interface AnalyticsResult {
  status: "answered" | "clarification" | "refused" | "error";
  kind: string | null;
  engine: "parser" | "model" | "none";
  scope: {
    report: { id: string; title: string; currency?: string };
    selection: { period: string; period_label?: string; current: { from: string; to: string };
      compare: string; previous: { from: string; to: string } | null };
    filters: { dimension: string; label: string; values: string[] }[];
    metric: { id: string; label: string; format: string } | null;
    dimension: { id: string; label: string } | null;
  } | null;
  headline: string | null;
  facts: AnalyticsFact[];
  method: "aggregate" | "mean_by_dimension" | "mean_by_bucket" | null;
  series: { bucket: string; value: number | null }[];
  recommendation: { code: string; label: string; evidence: Record<string, unknown> } | null;
  caveats: string[];
  choices: AnalyticsChoice[];
  message: string | null;
  error?: string | null;
  duration_ms: number;
  remaining: { questions?: number; month?: string };
}

export interface AnalyticsStatus {
  installed: boolean;
  granted: boolean;
  self_disabled: boolean;
  enabled: boolean;
  reason: string | null;
  spoken_replies: boolean;
  questions: { used: number; limit: number; left: number };
  limits: { max_seconds: number; max_bytes: number; max_ranking: number };
}

export interface AnalyticsSelection {
  period?: string;
  from?: string | null;
  to?: string | null;
  compare?: string;
  compare_from?: string | null;
  compare_to?: string | null;
  filters?: Record<string, string[]>;
}
