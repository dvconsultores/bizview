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
  store_questions?: boolean;
  model_configured?: boolean;
  model?: string | null;
  /** Feature 078: the report analysis has its own availability. */
  analysis?: {
    available: boolean;
    reason: string | null;
    opp_configured?: boolean;
    ai_enabled?: boolean;
  };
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

// --- Feature 077: result-based AI analysis ----------------------------------------------------

export interface ResultAnalysisItem {
  text: string;
  evidence: string[];
}

export interface ResultAnalysis {
  status: "answered";
  engine: "model" | "none";
  scope: {
    report: { id: string; title: string; currency?: string };
    selection: {
      period: string; period_label?: string;
      current: { from: string; to: string };
      compare: string; previous: { from: string; to: string } | null;
    };
    filters: { dimension: string; label: string; values: string[] }[];
  };
  summary: string;
  observations: ResultAnalysisItem[];
  changes: ResultAnalysisItem[];
  risks: ResultAnalysisItem[];
  opportunities: ResultAnalysisItem[];
  recommendations: ResultAnalysisItem[];
  limitations: string[];
  follow_up_questions: string[];
  result_version: string;
  duration_ms: number;
  remaining: { questions?: number; month?: string };
  /** Feature 078: the project that owns the report and whether the question was stored. */
  project?: { slug: string | null };
  saved?: boolean;
  store_questions?: boolean;
}

export interface SavedQuestion {
  id: number;
  question: string;
  report_id: string | null;
  occurred_at: string | null;
  outcome: string;
}

export interface RecentQuestions {
  store_questions: boolean;
  items: SavedQuestion[];
}

export interface SaveQuestionResult {
  saved: boolean;
  already?: boolean;
  id?: number;
}
