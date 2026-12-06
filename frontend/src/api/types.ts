import type { ThemePreference } from "../theme/resolve";
import type { Locale, LocalePreference } from "../i18n/resolve";
import type { Theme } from "../theme/themes";

export type { ThemePreference, Locale, LocalePreference };
export type Role = "admin" | "user";
export type DashboardStatus = "available" | "coming_soon" | "hidden";

export interface User {
  id: number;
  email: string;
  full_name: string;
  role: Role;
  is_superuser: boolean;
  is_active: boolean;
  must_change_password: boolean;
  /** Convergence 054b: false for an account created for Google/Telegram without a password. */
  has_password: boolean;
  auth_provider?: "password" | "google" | "telegram";
  locked_until: string | null;
  last_login_at: string | null;
  created_at: string;
  mfa_enabled: boolean;
  theme: ThemePreference;
  locale?: LocalePreference;
  /** Feature 065: the viewer's own text size; null follows the report, then the installation. */
  text_size?: TextSize | null;
  mfa_required?: boolean;
  reauth_valid_until?: string | null;
  recovery_codes_left?: number;
  /** Feature 024: when the user accepted the "images go to the provider" notice. */
  attachments_notice_at?: string | null;
}

/** POST /api/auth/login. With a second factor pending the response carries no user; under the
 * internet profile an administrator who has not enrolled gets `mfa_enrollment_required` and the
 * pending session may only enrol. */
export interface LoginResult {
  user?: User;
  mfa_required?: boolean;
  mfa_enrollment_required?: boolean;
}

export interface Dashboard {
  code: string;
  name: string;
  description: string;
  name_en?: string;
  description_en?: string;
  icon: string;
  status: DashboardStatus;
  path: string;
}

export interface UserDashboard {
  code: string;
  name: string;
  status: DashboardStatus;
  granted?: boolean;
}

export interface UserVoice {
  enabled: boolean;
  self_disabled: boolean;
  minutes_limit: number;
  commands_limit: number;
  usage?: { minutes: number; commands: number; cooldown_until: string | null };
}

export interface UserAnalytics {
  enabled: boolean;
  self_disabled: boolean;
  questions_limit: number;
  usage?: { questions: number; prompt_tokens: number; completion_tokens: number };
}

export interface UserDetail {
  user: User;
  dashboards: UserDashboard[];
  telegram_linked?: boolean;
  voice?: UserVoice;
  analytics?: UserAnalytics;
}

export interface Page<T> {
  items: T[];
  total: number;
}

export interface AuditItem {
  id: number;
  occurred_at: string;
  kind: string;
  actor: { id: number; email: string } | null;
  target: { id: number; email: string } | null;
  ip: string | null;
  detail: Record<string, unknown>;
}

export interface PublicConfig {
  product_name: string;
  organization_name: string;
  logo_url: string | null;
  version: string;
  source_url: string | null;
  license: string;
  ai_enabled: boolean;
  /** Who publishes this installation (`FOOTER_CREDIT`): shown after the license in the footer. */
  footer_credit?: string;
  /** The operator's public legal pages (`LEGAL_PRIVACY_URL`/`LEGAL_TERMS_URL`); null hides them. */
  legal_privacy_url?: string | null;
  legal_terms_url?: string | null;
  /** Feature 024: whether the configured model reads images (the composer shows the hint). */
  vision_enabled?: boolean;
  /** Feature 024: the limits the composer states and enforces before uploading. */
  attachments_max_mb?: number;
  attachments_max_per_message?: number;
  telegram_sign_in: boolean;
  telegram_bot: string | null;
  /** Feature 027: whether this installation offers Google as an additional sign-in method. */
  google_auth: boolean;
  default_locale?: Locale;
  /** Feature 030: the installation's palette preset (default "impacto") and the ids it may use. */
  palette_preset?: PaletteId;
  palette_presets?: PaletteId[];
  /** Feature 047: the theme the installation chose, which may be one it uploaded (`impacto` when
   * the row or the table cannot be read). */
  theme_id?: string;
  /** Feature 065: the installation's dashboard text size (`grande` by default). */
  text_size?: TextSize;
}

/** Feature 066: what text travels beside the logo (and labels the built-in tile). */
export type LogoTextMode = "organization" | "product" | "logo";
export type LogoSource = "upload" | "url" | "default";
export type LogoKind = "raster" | "svg";

/** One logo file as the browser uses it: the two stored sizes (a vector repeats its own URL). */
export interface LogoView {
  kind: LogoKind;
  width: number;
  height: number;
  urls: { "64": string; "256": string };
}

/** The branding document of `GET /api/branding`: names, text choice, logo by theme, favicon. */
export interface Branding {
  product_name: string;
  organization_name: string;
  text_mode: LogoTextMode;
  logo: {
    source: LogoSource;
    server_url: string | null;
    light: LogoView | null;
    dark: LogoView | null;
  };
  /** Size → the generated icon; `null` keeps the product's own `/favicon.svg`. */
  favicon: Record<string, { url: string; type: string }> | null;
}

/** The superuser view of `GET /api/admin/branding`, with what the card shows about each slot. */
export interface AdminBranding extends Branding {
  text_modes: LogoTextMode[];
  source: LogoSource;
  server_url: string | null;
  light: (LogoView & {
    content_type?: string;
    bytes?: number;
    created_at?: string | null;
    updated_at?: string | null;
  }) | null;
  dark: (LogoView & {
    content_type?: string;
    bytes?: number;
    created_at?: string | null;
    updated_at?: string | null;
  }) | null;
}

/** One reason the server refused an upload (feature 066); the card translates `reason`. */
export interface BrandingProblem {
  reason: string;
  detail: string;
}

export type AIProvider = "none" | "anthropic" | "openai_compatible";

export interface AIStatus {
  enabled: boolean;
  provider: AIProvider;
  model: string | null;
  base_url: string | null;
  key_configured: boolean;
  timeout_seconds: number;
  missing: string[];
  /** Feature 035: how the last call went (no key, no provider text beyond the redacted detail). */
  last_ok_at: string | null;
  last_error_code: string | null;
  last_error_at: string | null;
  last_error_detail: string | null;
  last_model: string | null;
  healthy: boolean;
  blocking_code: string | null;
}

/** 035: the unauthenticated AI block of `/api/health`, read by the pills. */
export interface AIHealth {
  configured: boolean;
  provider: AIProvider;
  model: string | null;
  last_ok_at: string | null;
  last_error_code: string | null;
  last_error_at: string | null;
}

export interface AITestResult {
  ok: boolean;
  provider: AIProvider;
  model: string | null;
  latency_ms: number | null;
  reply: string | null;
  error: { code: string; message: string; detail?: string | null;
           action?: "admin_ai" | "retry" | null } | null;
  tool_call?: { ok: boolean; name: string | null; latency_ms: number | null;
                error?: { code: string; message: string; detail?: string | null } | null } | null;
  models?: string[] | null;
}

// --- feature 004: data sources and security -----------------------------------------------

// Feature 061 adds the SQL engines and the two Google APIs; the API decides which of them a
// given installation offers (a missing driver or an unset files folder removes one).
export type SourceKind =
  | "postgresql" | "soap" | "rest" | "supabase"
  | "sqlite" | "mysql" | "mssql" | "bigquery" | "sheets";

export interface FieldDef {
  name: string;
  label: string;
  type: "string" | "integer" | "enum" | "url" | "pem" | "headers" | "files";
  required: boolean;
  secret: boolean;
  default: unknown;
  options: string[];
  show_if: Record<string, string[]>;
  min: number | null;
  max: number | null;
  help: string;
}

export type SourceTypes = Record<SourceKind, {
  label: string;
  fields: FieldDef[];
  http_allowed: boolean;
  /** False when this installation cannot use the kind (driver or folder missing). */
  available?: boolean;
  reason?: string;
}>;

/** A file a SQLite source may read (feature 061): a name inside the installation's folder. */
export interface SourceFile {
  name: string;
  size: number;
}

export interface HeaderDef {
  name: string;
  secret: boolean;
  value?: string;
}

export interface SourceTest {
  ok: boolean;
  code: string | null;
  message: string;
  latency_ms: number | null;
  warnings: string[];
  warning_messages: string[];
  details: Record<string, unknown>;
}

export interface DataSource {
  id: number;
  name: string;
  kind: SourceKind;
  description: string;
  enabled: boolean;
  direct_reports: boolean;
  /** Feature 048: the declaration, whether it is on, the limits in force and the last day. */
  bi_ready?: BiReadyDeclaration;
  bi_ready_enabled?: boolean;
  bi_ready_limits?: Partial<BiReadyDeclaration>;
  bi_ready_health?: BiReadyHealth;
  settings: Record<string, unknown>;
  secret_fields: string[];
  imported: boolean;
  last_test: (Partial<SourceTest> & { at: string; ok: boolean }) | null;
  created_at: string;
  updated_at: string;
}

export interface DirectReadCount {
  source: string;
  total: number;
  failed: number;
}

export interface SecurityOverview {
  profile: "private" | "internet";
  profile_source: string;
  http_allowed: boolean;
  checks: { id: string; ok: boolean | null; detail?: string }[];
  legacy_origin_notice: boolean;
  legacy_origin_variable_present: boolean;
  direct_reads?: DirectReadCount[];
}

export interface MfaSetup {
  otpauth_uri: string;
  secret: string;
  qr_svg: string;
}

// --- Feature 005: vibe reporting -----------------------------------------------------------------

/** Feature 065: the three steps of the dashboard text scale (never free-form). */
export type TextSize = "normal" | "grande" | "muy_grande";

export type MetricFormat = "currency" | "integer" | "number" | "percent" | "text";
export type PeriodPreset =
  | "today" | "yesterday" | "last_7_days" | "mtd" | "last_month" | "qtd" | "ytd" | "last_12_months" | "custom";
export type CompareMode =
  | "none"
  | "previous_period"
  | "previous_year"
  /** Feature 065: the same wording, explicit about the quarter/month (engine path unchanged). */
  | "same_period_previous_year"
  /** Feature 065: a second date range chosen in Parámetros. */
  | "custom";

export interface ReportDefinition {
  id: string;
  title: string;
  description: string;
  title_en?: string;
  description_en?: string;
  icon: string | null;
  currency: string;
  metrics: Record<
    string,
    {
      label: string;
      label_en?: string;
      format: MetricFormat;
      better: "higher" | "lower";
      description?: string | null;
      description_en?: string;
      /** Feature 067: a `sql` metric can be totalled and shared; a formula cannot. */
      additive?: boolean;
    }
  >;
  dimensions: Record<string, { label: string; label_en?: string }>;
  periods: { default: PeriodPreset; allowed: PeriodPreset[] };
  compare: { default: CompareMode; allowed: CompareMode[] };
  filters: string[];
  /** Feature 063: click-to-filter is on unless the report turns it off. Feature 063b: a plain click
   * accumulates (`add`, the default) or replaces (`replace`) the selection. */
  interactions?: {
    cross_filter?: boolean;
    cross_filter_mode?: "add" | "replace";
    data_table?: boolean;
    /** Feature 067: the share columns of «Ver como tabla» (default true). */
    data_table_shares?: boolean;
  };
  pdf: boolean;
  /** Deprecated and ignored since 0.2.0: the narrative generator is gone. The key stays so
   *  a project written for an older installation still validates. */
  ai_narrative?: boolean;
  direct?: { source: string; cache_seconds: number };
  /** The declared views, in payload order (`report.yaml` → `views`); `layout.web[].view` binds to
   * their `id` (feature 026). */
  views?: DeclaredView[];
  /** Feature 026: the declared dashboard/PDF composition; absent → today's behaviour (FR-009). */
  layout?: LayoutDocument;
  /** Feature 026: the layout warnings, sent with the definition; a warning never blocks the run. */
  layout_problems?: LayoutProblem[];
  /** Feature 065: the report's own text-size step; the viewer may override it in Parámetros. */
  appearance?: { text_size?: TextSize };
  /** Feature 044: the declared `images:` sets, with the URL prefix the server resolved for them. */
  images?: Record<string, ReportImageSet>;
}

/** Feature 044: one `images:` set as the report payload reads it. `url` is the report-scoped asset
 * prefix — the client appends the row key, never a file name. */
export interface ReportImageSet {
  /** The dimension or column the key comes from. */
  key: string;
  fallback: "initial" | "none";
  /** Present for a folder set: `/api/reports/<id>/assets/<set>/`. */
  url?: string;
  /** Present for a cached-URL set: the column holding the addresses. */
  column?: string;
  /** Present for a cached-URL set: the prefix a cached value (`<sha256>.<ext>`) is read from. */
  cached_url?: string;
}

export interface Change {
  pct: number | null;
  new: boolean;
}

/** Feature 072: the comparison a table payload can be labelled with. */
export interface ReportComparison {
  mode: CompareMode;
  previous: Range;
}

export interface KpiItem {
  metric: string;
  label: string;
  label_en?: string;
  format: MetricFormat;
  better: "higher" | "lower";
  value: number | null;
  previous: number | null;
  change: Change | null;
  /** Feature 038: this metric could not be computed; the tile shows its card, the row goes on. */
  error?: RenderErrorCard;
}

export interface TrendPoint {
  bucket: string;
  value: number | null;
  previous?: number | null;
  previous_bucket?: string;
}

/** Feature 038: the code of a report failure and the piece that failed — never a row value. */
export interface RenderErrorCard {
  code:
    | "preview_expired"
    | "dataset_missing"
    | "join_failed"
    | "empty_dataset"
    | "metric_error"
    | "layout_component_unknown"
    | "format_unknown"
    | "pdf_render";
  message: string;
  /** The id of the report the failing piece belongs to. */
  report?: string;
  /** Short reference of the payload: the same one the server logged. */
  reference?: string;
  dataset?: string;
  datasets?: string;
  column?: string;
  sets?: string;
  key?: string;
  metric?: string;
  view?: string;
  component?: string;
  type?: string;
  block?: string;
  reason?: string;
  format?: string;
  version?: number;
}

/** Facts the engine derives per request (feature 026, data-model §7): `summary` is always sent,
 * `totals` only when a layout asks for them on that view. `id` is the declared view id, which is
 * what a `layout.web` component binds to. */
interface DerivedViewFacts {
  id?: string;
  summary: string;
  summary_en?: string;
  totals?: Record<string, number>;
  /** Feature 065: the grand total of each metric over the filtered selection; every share divides
   * by it (and `previous_total` is its comparison counterpart). */
  total?: Record<string, number | null>;
  previous_total?: Record<string, number | null>;
  /** Feature 038: the view could not be built; it carries the card and nothing else. */
  error?: RenderErrorCard;
  /** Feature 038: the period has no data; the tile says «Sin datos» instead of failing. */
  empty?: RenderErrorCard;
  /** Feature 072: the report compares and this view may show it; keeps the switch visible when the
   * reader turned it off. */
  comparison_available?: ReportComparison;
  /** Feature 072: present when the payload really carries the comparison columns. */
  comparison?: ReportComparison;
}

export type ReportView =
  | ({ type: "kpis"; items: KpiItem[] } & DerivedViewFacts)
  | ({ type: "trend"; metric: string; label: string; label_en?: string; format: MetricFormat; grain: "day" | "week" | "month"; points: TrendPoint[] } & DerivedViewFacts)
  | ({
      type: "ranking";
      metric: string;
      dimension: string;
      title: string;
      title_en?: string;
      label: string;
      label_en?: string;
      dimension_label: string;
      dimension_label_en?: string;
      format: MetricFormat;
      /** Feature 065: a second metric shown beside the primary one. */
      secondary?: string;
      secondary_label?: string;
      secondary_label_en?: string;
      secondary_format?: MetricFormat;
      items: {
        key: string | number | null;
        filter?: string | number | null;
        value: number | null;
        share: number | null;
        secondary_value?: number | null;
        secondary_share?: number | null;
        previous: number | null;
        change: Change | null;
        /** Feature 072: the comparison figures of each metric, keyed by metric id. */
        previous_by_metric?: Record<string, number | null>;
        previous_secondary?: number | null;
        secondary_change?: Change | null;
      }[];
      /** Feature 067: the engine's safety cap cut the list, or an in-memory payload still carries
       * its old `limit` cut; the dialog normally shows the complete, paged selection. */
      truncated?: boolean;
      /** Feature 067: how many rows the selection has when `truncated`; absent otherwise. */
      row_count?: number;
    } & DerivedViewFacts)
  | ({
      type: "table";
      title: string | null;
      title_en?: string;
      columns: {
        id: string;
        label: string;
        label_en?: string;
        kind: "dimension" | "metric";
        format?: MetricFormat;
        /** Feature 065: a `sql` metric can be totalled, so it may carry a `%` column. */
        additive?: boolean;
      }[];
      rows: Record<string, string | number | null>[];
      /** Feature 064: the view's `limit` cut the rows. */
      truncated?: boolean;
      /** Feature 067: how many rows the selection has when `truncated`; absent otherwise. */
      row_count?: number;
    } & DerivedViewFacts);

/** Feature 067: one page of the full table dialog result (server-paged, never cut by `limit`). */
export interface ReportTableColumn {
  id: string;
  label: string;
  label_en?: string;
  kind: "dimension" | "metric";
  format?: MetricFormat;
  additive?: boolean;
}

export interface ReportTablePayload {
  selection?: ReportData["selection"];
  filters?: Record<string, string[]>;
  freshness?: ReportFreshness;
  render_reference?: string;
  table: {
    type: "ranking" | "table";
    id?: string;
    title?: string | null;
    title_en?: string;
    metric?: string;
    label?: string;
    label_en?: string;
    dimension?: string;
    dimension_label?: string;
    dimension_label_en?: string;
    format?: MetricFormat;
    secondary?: string;
    secondary_label?: string;
    secondary_label_en?: string;
    secondary_format?: MetricFormat;
    columns?: ReportTableColumn[];
    rows: Record<string, string | number | null>[];
    total: Record<string, number | null>;
    previous_total?: Record<string, number | null>;
    subtotal?: Record<string, number | null>;
    /** Feature 067: the safety cap (50 000 rows) was reached; the web says so. */
    truncated?: boolean;
    /** Feature 072: the comparison columns and their period label. */
    comparison_available?: ReportComparison;
    comparison?: ReportComparison;
    row_count: number;
    page: number;
    size: number;
    sort: string;
    dir: SortDirection;
    q: string;
  };
}

export interface Range {
  from: string;
  to: string;
}

export interface ReportFreshness {
  updated_at: string | null;
  data_version: string;
  mode?: "dataset" | "direct";
  source?: string;
  queried_at?: string | null;
  stale?: boolean;
  stale_reason?: "timeout" | "unreachable" | "busy" | null;
}

export interface ReportData {
  selection: { period: PeriodPreset; current: Range; compare: CompareMode; previous: Range | null; partial: boolean; grain: string };
  filters: Record<string, string[]>;
  freshness: ReportFreshness;
  views: ReportView[];
  /** Feature 063: `source_views[dimension][view id]`, computed without that dimension. */
  source_views?: Record<string, Record<string, ReportView>>;
  /** Feature 063: the view computed without cross-filters, for `cross_filter: ignore`. */
  ignore_views?: Record<string, ReportView>;
  /** Feature 038: the reference this payload's error cards carry in the server log. */
  render_reference?: string;
  /** Advisory layout warnings (feature 026); errors are refused before a version is applied. */
  layout_problems?: LayoutProblem[];
}

// --- Feature 026: declarative layouts ---------------------------------------------------------
// Field names, enums and optionality come from specs/026-declarative-layouts/data-model.md §1–§6.

/** data-model §6: a layout carries semantic roles, never colours; a hex value fails validation. */
export type ColorRole =
  | "primary"
  | "positive"
  | "negative"
  | "neutral"
  | "muted"
  | "series1"
  | "series2"
  | "series3"
  | "series4"
  | "series5"
  | "series6"
  | "series7"
  | "series8";

/** data-model §6: a closed set of named families; no font file is shipped. */
export type FontName = "sans" | "sans_bold" | "serif" | "mono";

export type LayoutGutter = "sm" | "md" | "lg";
export type LayoutProblemLevel = "error" | "warning";
export type WebComponentType =
  | "kpi"
  | "line"
  | "area"
  | "bar"
  | "pie"
  | "donut"
  | "table"
  | "gauge"
  | "share"
  | "index"
  | "asset"
  | "text"
  | "filters"
  | "spacer";
export type TextStyle = "heading" | "paragraph" | "caption";
export type SpacerSize = "sm" | "md" | "lg";
export type BarOrientation = "vertical" | "horizontal";
export type SortDirection = "asc" | "desc";

/** A declared view (`report.yaml` → `views[]`), in the order the payload returns them. */
export interface DeclaredView {
  id?: string;
  type: string;
  [key: string]: unknown;
}

/** data-model §3: every web component shares these binding fields; the rest are per type. */
export interface WebComponent {
  id: string;
  type: WebComponentType;
  /** A declared `views[].id`; required for every type except `text`, `filters` and `spacer`. */
  view?: string;
  /** Grid columns from the desktop breakpoint, 1–12; default 12 (phones stack in declared order). */
  span?: number;
  title?: string;
  title_en?: string;
  colors?: ColorRole | ColorRole[];
  /** Default true: announce and show the engine's text summary (accessibility). */
  summary?: boolean;
  /** Feature 063: `false` makes this card inert; `ignore` keeps it out of cross-filtering. */
  cross_filter?: boolean | "ignore";
  /** Feature 064: `false` hides «Ver como tabla» for this component. */
  data_table?: boolean;

  // kpi
  metric?: string;
  delta?: "previous_period" | "none";
  sparkline?: boolean;

  // gauge | index (042)
  min?: number;
  max?: number;
  low_label?: string;
  low_label_en?: string;
  high_label?: string;
  high_label_en?: string;

  // share (042): metric ids live in `items`; the remainder segment is computed to 100.
  items?: string[];
  remainder_label?: string;
  remainder_label_en?: string;

  // asset (042): `columns` is the positional role list [image, title, subtitle, value, delta].
  limit?: number;

  // table | kpi | asset (044): a declared image set; the row key picks the file.
  image?: string;

  // line | area | bar
  x?: string;
  series?: string[];
  orientation?: BarOrientation;
  stacked?: boolean;
  /** Feature 056: permanent value labels. `true` on bar/line/area; a mode on pie/donut. */
  labels?: boolean | "values" | "percent" | "both";

  // pie | donut
  category?: string;
  value?: string;
  top_n?: number;
  other_label?: string;
  other_label_en?: string;
  /** Feature 067: what a pie/donut does with negative categories — `hide` (default) leaves them
   * out of the legend and the caption names their net figure; `list` shows up to five. */
  negatives?: "hide" | "list";

  // table
  columns?: string[];
  totals?: boolean;
  sort?: { by: string; dir: SortDirection };
  page_size?: number;
  /** Feature 065: a `%` column after each additive metric. */
  shares?: boolean;

  // pie | donut | bar | asset (feature 065): a second metric shown beside the primary one.
  secondary?: string;

  // text
  text?: string;
  text_en?: string;
  style?: TextStyle;
  /** data-model §6 FontName; honoured inside a `text` block only. */
  font_name?: FontName;

  // filters
  only?: string[];

  // spacer
  size?: SpacerSize;
}

/** data-model §2: declared order is the phone order and the desktop reading order. */
export interface WebLayout {
  components: WebComponent[];
  gutter?: LayoutGutter;
}

export type PdfPageSize = "a4" | "letter";
export type PdfOrientation = "portrait" | "landscape";
export type PdfOverflow = "continue" | "truncate";
export type PdfBlockType =
  | "header"
  | "kpi_row"
  | "chart"
  | "table"
  | "text"
  | "page_break"
  | "footer";

export interface PdfPage {
  size?: PdfPageSize;
  orientation?: PdfOrientation;
  margins?: { top: number; right: number; bottom: number; left: number };
}

/** data-model §5. */
export interface PdfBlock {
  id: string;
  type: PdfBlockType;
  view?: string;
  // header
  title?: boolean;
  subtitle?: boolean;
  period?: boolean;
  logo?: boolean;
  logo_role?: "brand" | "none";
  // kpi_row
  items?: string[];
  delta?: boolean;
  // chart
  kind?: WebComponentType;
  x?: string;
  series?: string[];
  height_mm?: number;
  category?: string;
  value?: string;
  top_n?: number;
  colors?: ColorRole | ColorRole[];
  /** Feature 065: second metric in the legend/rows, and share columns on a table block. */
  secondary?: string;
  shares?: boolean;
  // table
  columns?: string[];
  widths?: number[];
  totals?: boolean;
  overflow?: PdfOverflow;
  // text
  text?: string;
  text_en?: string;
  style?: TextStyle;
  align?: "left" | "center" | "right";
  font_name?: FontName;
  // footer
  generated_at?: boolean;
  page_numbers?: boolean;
  legal?: string;
  legal_en?: string;
}

/** data-model §4. */
export interface PdfLayout {
  page?: PdfPage;
  blocks: PdfBlock[];
  overflow?: PdfOverflow;
}

/** data-model §1: both compositions are optional; absent → today's behaviour on that output. */
export interface LayoutDocument {
  web?: WebLayout;
  pdf?: PdfLayout;
  /** Feature 030: the report's own palette, overriding the installation's (026 FR-005 holds — a
   * preset id, never a colour). */
  theme?: {
    /** Feature 047: any theme of the installation, uploaded ones included. */
    id?: string;
    /** The deprecated alias of `id`, accepted for one version (047 R10). */
    palette?: PaletteId;
    /** `auto` follows the application's appearance; `light`/`dark` fix the report's own area. */
    mode?: "auto" | "light" | "dark";
  };
}

/** Feature 030: the palette presets shipped with the product (`frontend/src/theme/palettes/`). */
export type PaletteId =
  | "impacto"
  | "clasico"
  | "elegante"
  | "monocromo"
  | "contraste"
  | "daltonico";

/** Feature 048: the BI-ready declaration of a PostgreSQL source: what it exposes, and its limits. */
export interface BiReadyDeclaration {
  enabled: boolean;
  schemas: string[];
  objects?: string[];
  timeout_s?: number;
  cache_ttl_s?: number;
  max_rows?: number;
  max_parallel?: number;
  timezone?: string;
  verified_at?: string | null;
  verified_ok?: boolean | null;
}

/** Feature 048: the last 24 hours of direct reads, as the source page shows them. */
export interface BiReadyHealth {
  runs: number;
  failures: number;
  p50_ms: number | null;
  p95_ms: number | null;
  served_from_cache: number;
  cache_share: number | null;
}

/** Feature 030: Administración → Apariencia (contracts/appearance-api.md). */
export interface AppearanceSettings {
  palette_preset: PaletteId;
  presets: PaletteId[];
  /** Feature 065: the installation's dashboard text size. */
  text_size?: TextSize;
  text_sizes?: TextSize[];
}

/** Feature 047: where a theme came from (contracts/theme-api.md). */
export type ThemeOrigin = "builtin" | "upload" | "project";

/** One row of the theme library; `tokens` is the authored file the schema validated. */
export interface ThemeRow {
  id: string;
  name: string;
  name_en: string;
  version: number;
  origin: ThemeOrigin;
  project: number | null;
  tokens: Theme;
}

export interface ThemeLibrary {
  themes: ThemeRow[];
  installation: string;
}

/** What a report page reads to paint: the theme plus the roles already derived for each mode. */
export interface ThemeRead {
  id: string;
  name: string;
  name_en: string;
  version: number;
  origin: ThemeOrigin;
  tokens: Theme;
  light: Record<string, string>;
  dark: Record<string, string>;
}

/** data-model §8: the CLI's `Issue` shape, as the engine sends it in `layout_problems`. */
export interface LayoutProblem {
  entry?: string;
  level: LayoutProblemLevel;
  code: string;
  file?: string;
  path: string;
  message: string;
  expected?: string;
  fix?: string;
}

export interface WorkspaceSpec {
  key: string;
  /** Legacy keys: integration | report; feature 020 keys: fuente | integracion | reporte | distribucion. */
  kind: string;
  project?: string | null;
  folder: string | null;
  title: string | null;
  status: string | null;
  sha256: Record<string, string> | null;
}

export type WorkspaceSpecFile = "spec.md" | "plan.md" | "tasks.md";

export interface WorkspaceSpecDocument extends WorkspaceSpec {
  documents: Record<WorkspaceSpecFile, string> | null;
}

export interface WorkspaceVersion {
  id: number;
  commit: string | null;
  checksum: string;
  applied_at: string;
  applied_by: number | null;
  workspace: string | null;
  integrations: string[];
  reports: string[];
  specs?: WorkspaceSpec[];
  /** Feature 020: artifacts per owning project. */
  distributions?: string[];
  projects?: Record<string, {
    project_id: number | null; name: string; origin: string;
    integrations: string[]; reports: string[]; distributions: string[];
  }>;
}

export interface WorkspaceReportDetail {
  id: string;
  mode: "dataset" | "direct";
  source: string | null;
  tables: string[];
  status: "ok" | "broken" | "failing" | null;
  last_read_at: string | null;
}

export interface WorkspaceState {
  mounted: { path: string; commit: string | null; checksum: string | null; read_at: string } | null;
  active: WorkspaceVersion | null;
  previous: WorkspaceVersion | null;
  report_details?: WorkspaceReportDetail[];
}

export interface WorkspaceIssue {
  entry: string;
  code: string;
  message: string;
}

export interface WorkspaceValidation {
  ok: boolean;
  errors: WorkspaceIssue[];
  warnings: WorkspaceIssue[];
  changes: {
    added?: string[];
    changed?: string[];
    removed?: string[];
    dataset_changes?: { integration: string; dataset: string; changed: string[]; removed: string[]; key_changed: boolean }[];
  };
}

export type RunPath = "copy" | "rows" | "copy+polars" | "rows+polars" | "bulk";

export interface IntegrationRunDataset {
  extracted: number;
  written: number;
  full: boolean;
  path?: RunPath;
  fallback?: string;
  transform_mode?: "rows" | "whole";
  rows_in?: number;
  transform_ms?: number;
}

export interface RollupOutcome {
  ok: boolean;
  mode?: "full" | "window";
  days?: number;
  rows?: number | null;
  ms?: number;
  error?: string;
}

/** Feature 060: what a full origin did to a run (`{}` when it never saw one). */
export interface RunBusy {
  sqlstate?: string | null;
  attempts?: number;
  waited_s?: number;
  detail?: string | null;
}

export interface IntegrationRun {
  id: number;
  kind: "incremental" | "full" | "manual_incremental" | "manual_full";
  status: "running" | "succeeded" | "failed" | "skipped" | "stopped" | "skipped_busy";
  started_at: string;
  finished_at: string | null;
  rows: Record<string, IntegrationRunDataset>;
  checks: { dataset: string; type: string; ok: boolean; detail: string }[];
  message: string | null;
  stop_requested_at?: string | null;
  rollups?: Record<string, RollupOutcome>;
  busy?: RunBusy;
}

export interface IntegrationControl {
  paused: boolean;
  schedule: string;
  schedule_source: "spec" | "override";
  schedule_words: string | null;
  spec_schedule: string;
  full_rebuild_cron: string | null;
  full_rebuild_crons: string[];
  full_rebuild_source: "spec" | "override";
  spec_full_rebuild_crons: string[];
  window: { start: string; end: string } | null;
  next_run: string | null;
  updated_at: string | null;
}

// A type alias (not an interface) so it is assignable to the API client's JSON body type.
export type IntegrationControlUpdate = {
  paused?: boolean;
  schedule?: string | null;
  full_rebuild_cron?: string | null;
  window_start?: string | null;
  window_end?: string | null;
};

export interface Integration {
  id: string;
  source: string;
  /** Feature 060: how often the origin was full for this integration, and when it is quiet. */
  busy?: { busy_today: number; quiet_hour: number | null; ceiling: number };
  schedule: string;
  datasets: string[];
  spec: string | null;
  paused: boolean;
  last_run: IntegrationRun | null;
  last_success_at: string | null;
  next_run: string | null;
  control: IntegrationControl;
  running_run_id: number | null;
}

export interface AccessToken {
  id: number;
  name: string;
  scopes: string[];
  created_at: string;
  expires_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
  active: boolean;
}

// --- feature 007: sign in with Telegram ------------------------------------------------------
export interface TelegramStart {
  match_code: number;
  deep_link: string;
  qr_svg: string;
  expires_at: string;
}

export type TelegramStatus =
  | { status: "pending" }
  | { status: "signed_in"; user: User }
  | { status: "mfa_required"; enrollment_required?: boolean }
  | { status: "refused"; reason: string; message: string }
  | { status: "expired" };

export interface TelegramLinkStart {
  deep_link: string;
  qr_svg: string;
  expires_at: string;
}

export interface MeTelegram {
  available: boolean;
  linked: boolean;
  username: string | null;
  display_name: string | null;
  linked_at: string | null;
  pending: boolean;
}

export interface TelegramAdminState {
  enabled: boolean;
  bot_username: string | null;
  token_configured: boolean;
  token_changed_at: string | null;
  last_check_at: string | null;
  last_check_ok: boolean | null;
  last_check: { reason?: string; bot_name?: string } | null;
}

export interface TelegramCheck {
  ok: boolean;
  reason?: string;
  bot_name?: string;
}

// Feature 021: Spec Kit commands in the chat.
/** Feature 039: the run report card the last message of a pipeline carries. */
// Feature 017 (agentic chat)
export interface ProjectReadiness {
  ready: boolean;
  pending: { code: string; file: string | null; message: string }[];
}

export interface ShareLinksState {
  items: ShareLink[];
  sharing_enabled: boolean;
  max_active: number;
  active_count: number;
  days: { min: number; max: number; default: number };
}

export interface CreatedShareLink extends ShareLink {
  token: string;
  url: string;
}

export interface ShareLink {
  id: number;
  note: string | null;
  created_by: { id: number; name: string | null };
  created_at: string;
  expires_at: string;
  revoked_at: string | null;
  visits: number;
  last_visit_at: string | null;
  active: boolean;
  origin: ShareLinkOrigin;
  counted: boolean;
  /** Feature 030: the first-load theme chosen when the link was created. */
  theme?: ShareTheme | null;
}
export interface ShareLinksState {
  items: ShareLink[];
  sharing_enabled: boolean;
  max_active: number;
  active_count: number;
  days: { min: number; max: number; default: number };
}
export interface CreatedShareLink extends ShareLink {
  token: string;
  url: string;
}
export type ShareLinkOrigin = "manual" | "email" | "subscription";

/* ---------------------------------------------------------------------------------------------
 * Feature 065: a dashboard embedded in another site (a widget).
 * -------------------------------------------------------------------------------------------*/

export type WidgetTheme = "light" | "dark";
export type WidgetLanguage = "es" | "en";
export type WidgetState = "active" | "revoked" | "expired";

/** One site a widget may be shown in; `development` marks a local address (FR-020). */
export interface WidgetSite {
  origin: string;
  development: boolean;
}

export interface DashboardWidget {
  id: number;
  name: string;
  sites: WidgetSite[];
  created_by: { id: number; name: string | null };
  created_at: string;
  expires_at: string | null;
  revoked_at: string | null;
  state: WidgetState;
  active: boolean;
  theme: WidgetTheme | null;
  language: WidgetLanguage | null;
  show_title: boolean;
  show_filters: boolean;
  pdf: boolean;
  visits: number;
  last_visit_at: string | null;
}

/** What creation and replacement answer once: the key and its snippet are shown only then. */
export interface CreatedWidget extends DashboardWidget {
  key: string;
  url: string;
  snippet: string;
}

export interface WidgetsState {
  items: DashboardWidget[];
  /** Widgets may be created here: the installation switch AND share links are on. */
  enabled: boolean;
  embed_enabled: boolean;
  share_links_enabled: boolean;
  /** This dashboard may be embedded at all (its project allows sharing). */
  shareable: boolean;
  max_active: number;
  active_count: number;
  max_sites: number;
  name_max: number;
}

/** The admin test page's short-lived door (FR-018): a ticket, never the widget's key. */
export interface WidgetPreview {
  url: string;
  expires_at: string;
}

/** The public definition of a widget: what `/api/widgets/<token>` answers. */
export interface WidgetDefinition {
  widget: {
    id: number;
    theme: WidgetTheme | null;
    language: WidgetLanguage | null;
    show_title: boolean;
    show_filters: boolean;
    pdf: boolean;
    preview: boolean;
    expires_at: string | null;
    /**
     * Feature 065 (FR-017): the one origin the backend confirmed for the page that framed this
     * document, or null. The site list itself is never published; without a confirmed origin the
     * page posts no sizing message at all.
     */
    parent_origin: string | null;
  };
  dashboard: { code: string; name: string; name_en?: string };
  report: ReportDefinition;
}

export type EmailDeliveryStatus = "queued" | "sent" | "failed" | "skipped";
export type EmailSendStatus = "queued" | "sending" | "sent" | "partial" | "failed";

export interface EmailDelivery {
  id: number;
  recipient: string;
  user_id: number | null;
  status: EmailDeliveryStatus;
  attempts: number;
  error: string | null;
  sent_at: string | null;
}

/** Feature 058: what the recipients of a send were — counts and list **names**, never addresses. */
export interface EmailSendKinds {
  users?: number;
  lists?: string[];
  emails?: number;
  total?: number;
}

export interface EmailSend {
  id: number;
  subject: string;
  status: EmailSendStatus;
  created_at: string;
  finished_at: string | null;
  attach_pdf: boolean;
  link_days: number | null;
  subscription_id: number | null;
  requested_by: { id: number; name: string | null } | null;
  /** Feature 058: present on the history and on every write answer. */
  kinds?: EmailSendKinds;
  count?: number;
  deliveries: EmailDelivery[];
}

/** Feature 058: one list a sender may put in the recipient box. */
export interface MailListOption {
  id: number;
  name: string;
  count: number;
  visibility: MailListVisibility;
  kind: MailListKind;
  role: string | null;
}

export interface EmailOptions {
  available: boolean;
  can_link: boolean;
  allowed_domains: string[];
  /** Feature 058: `null` is the contract for "no ceiling"; the dialog renders no limit. */
  max_recipients: number | null;
  free_addresses_role?: "admin" | "user";
  sending_paused?: boolean;
  batch_size?: number;
  send_rate?: number;
  individual_messages?: boolean;
  from_mode?: string;
  lists?: MailListOption[];
  link_days: { min: number; max: number; default: number };
  links_active?: number; // administrators only
  links_max?: number; // administrators only
  items: EmailSend[];
}

// Feature 058: reusable lists of addresses (`/api/mail/lists`).
export type MailListVisibility = "personal" | "compartida";
export type MailListKind = "members" | "role";

export interface MailListMember {
  id: number;
  address: string;
  name: string | null;
  paused: boolean;
}

export interface MailList {
  id: number;
  name: string;
  description: string | null;
  visibility: MailListVisibility;
  kind: MailListKind;
  role: string | null;
  owner: { id: number; name: string };
  mine: boolean;
  editable: boolean;
  count: number;
  paused: number;
  /** Only on `GET /{id}` and on the write answers. */
  members?: MailListMember[];
  created_at: string | null;
  updated_at: string | null;
}

export interface MailListsPage {
  items: MailList[];
  can_share: boolean;
  max_members: number;
}

export interface MailListInput {
  name: string;
  description?: string | null;
  visibility?: MailListVisibility;
  kind?: MailListKind;
  role?: "user" | "admin" | null;
}

export interface MailListPatch {
  name?: string;
  description?: string | null;
  visibility?: MailListVisibility;
}

export interface MailMemberInput {
  address: string;
  name?: string | null;
  paused?: boolean;
}

export interface MailImportError {
  line: number;
  value: string;
  code: string;
}

export interface MailImportResult {
  added: number;
  updated: number;
  skipped: number;
  errors: MailImportError[];
  list?: MailList;
}

export interface RecipientOption {
  id: number;
  name: string;
  email?: string;
}

export type SubscriptionFrequency = "daily" | "weekly" | "monthly";

export type SubscriptionRecipient =
  | { user_id: number; name: string | null }
  | { email: string }
  | { role: string }
  /** Feature 058: a list by id; `name` and `count` come from the answer. */
  | { kind: "list"; id: number; name?: string | null; count?: number | null };

export interface Subscription {
  id: number;
  frequency: SubscriptionFrequency;
  hour: number;
  weekday: number | null;
  monthday: number | null;
  period: PeriodPreset;
  period_label: string;
  attach_pdf: boolean;
  link_days: number | null;
  paused: boolean;
  /** Feature 058: `list_deleted` when the list it used was deleted. */
  paused_reason?: string | null;
  last_due_at: string | null;
  next_due_at: string;
  created_at: string;
  updated_at: string;
  created_by: { id: number; name: string | null };
  recipients: SubscriptionRecipient[];
  /** Feature 020: owned by a project distribution (only pause/resume here). */
  managed_by?: { project: string | null; slug: string | null; distribution: string } | null;
}

export interface SubscriptionsState {
  items: Subscription[];
  available: boolean;
  can_link: boolean;
  timezone: string;
}

export interface SharedDashboard {
  dashboard: { code: string; name: string; name_en?: string };
  expires_at: string;
  report: ReportDefinition;
  /** Feature 030: the theme the sharer chose for the first load; `null` follows the viewer. */
  theme?: ShareTheme | null;
}

export type ShareTheme = "light" | "dark";

// Feature 020: BI projects (one folder per project, cloud editor, history).
export type ProjectStatus = "borrador" | "aplicado" | "cambios" | "retirado";
export type ProjectOrigin = "app" | "git" | "import";
export type SpecKind = "fuente" | "integracion" | "reporte" | "distribucion";
export type SpecStage =
  | "especificada" | "aclarada" | "planificada" | "tareas" | "implementada" | "aplicada";

export interface ProjectRef { id: number; slug: string; name: string }

/** Feature 020 plan §4: integration, report and distribution ids of a project. */
export interface ProjectArtifacts {
  integrations: string[];
  reports: string[];
  distributions: string[];
}

export interface ProjectSummary {
  id: number;
  slug: string;
  name: string;
  description: string;
  origin: ProjectOrigin;
  spec_seq: number;
  status: ProjectStatus;
  spec_count: number;
  created_at: string | null;
  updated_at: string | null;
  last_activity_at: string | null;
  first_applied_at: string | null;
  withdrawn_at: string | null;
  /** In the folder and in the active version (list only). */
  artifacts: ProjectArtifacts;
  applied: ProjectArtifacts;
  /** Errors of the last validation; null before the first one. */
  problems: number | null;
}

export interface ProjectLastApplied { version: number; at: string; by: string | null }

export interface SpecInfo {
  folder: string;
  number: number;
  kind: SpecKind | null;
  stage: SpecStage | null;
  title?: string | null;
  status?: string | null;
  linked?: Partial<Record<SpecKind, string[]>>;
  source_missing?: { source: string | null; link: string };
}

export interface ChangedFiles { added: string[]; changed: string[]; removed: string[] }

export interface ProjectDetail
  extends Omit<ProjectSummary, "spec_count" | "artifacts" | "applied" | "problems"> {
  changed_files: ChangedFiles;
  last_applied: ProjectLastApplied | null;
  specs: SpecInfo[];
  /** Feature 055: `rev 3 · aplicada` / `rev 4 · borrador`; null before the first revision. */
  revision?: ProjectRevisionChip | null;
}

/** Feature 055: a project's own revision — a snapshot of its folder, not a workspace version. */
export type ProjectRevisionStatus = "draft" | "applied" | "previous" | "replaced";
export type ProjectRevisionSource = "import" | "editor";

export interface ProjectRevisionChip {
  number: number;
  status: ProjectRevisionStatus;
  source: ProjectRevisionSource;
  /** The revision the active version was composed from. */
  applied: number | null;
  /** What "Volver a la revisión anterior" restores. */
  previous: number | null;
  keep: number;
}

/** The diff of a re-import: what it adds, changes and removes, and what it does to specs and ids. */
export interface ProjectDiff {
  added: string[];
  changed: string[];
  removed: string[];
  specs: { added: string[]; removed: string[] };
  ids: { added: string[]; removed: string[] };
  counts: {
    added: number; changed: number; removed: number;
    specs_added: number; specs_removed: number; ids_added: number; ids_removed: number;
  };
  truncated: boolean;
  /** The revision the diff was computed against; null for a project that did not exist. */
  base_revision?: number | null;
  created?: boolean;
}

export interface ProjectRevision {
  number: number;
  status: ProjectRevisionStatus;
  source: ProjectRevisionSource;
  files: number;
  diff: ProjectDiff;
  created_at: string | null;
  applied_at: string | null;
  by: string | null;
}

export interface ProjectRevisionList {
  items: ProjectRevision[];
  keep: number;
  applied: number | null;
  previous: number | null;
}

export interface TreeEntry { path: string; size: number; sha256: string }

export interface ProjectTree {
  files: TreeEntry[];
  folders: string[];
  ignored: string[];
  specs: Record<string, { kind: SpecKind | null; stage: SpecStage | null }>;
  status: ProjectStatus;
}

export interface ProjectFile { path: string; content: string; sha256: string; revision_id: number | null }

export interface ProjectIssue {
  code: string;
  message: string;
  file: string | null;
  path?: string | null;
  line: number | null;
  project?: string | null;
  entry?: string;
  fix?: string | null;
  expected?: unknown;
  /** Feature 035: the machine-applicable half of the correction, when the validator knows it. */
  fix_data?: ProjectFix | null;
  problem_id?: string | null;
}

/** Feature 035: a JSON Pointer operation the product applies without an AI. */
export interface ProjectFix {
  file: string;
  json_path: string;
  op: "set" | "append" | "insert" | "remove";
  value?: unknown;
}

export interface FixResult {
  results: { file: string; revision_id: number | null; diff: string; problems: string[] }[];
  validation: ProjectValidation;
  readiness: ProjectCheck["readiness"];
}

export interface ProjectValidation {
  valid: boolean;
  errors: ProjectIssue[];
  warnings: ProjectIssue[];
  base_version?: number | null;
  fingerprint?: string;
  project_ok?: boolean;
  /** Feature 037: issues found in *other* projects of the composition, as counts (never fixable). */
  other_projects?: Record<string, { errors: number; warnings: number }>;
  workspace_errors?: number;
  workspace_warnings?: number;
  composed_valid?: boolean;
}

export interface ProjectCheck { validation: ProjectValidation; readiness: ProjectReadiness }

export interface SaveResult extends ProjectCheck {
  file: { path: string; sha256: string; revision_id: number | null };
}

export interface FileChangedCurrent {
  revision_id: number | null;
  sha256: string | null;
  author: string | null;
  time: string | null;
}

export interface ProjectChange {
  id: number;
  path: string;
  op: string;
  actor: string;
  actor_id: number | null;
  command: string;
  session_id: number | null;
  time: string;
}

export interface ProjectChanges { items: ProjectChange[]; latest: number; busy: boolean }

export interface Revision {
  id: number;
  path: string;
  op: string;
  actor: string;
  actor_name: string | null;
  command: string;
  session_id: number | null;
  restored_from: number | null;
  renamed_from: string | null;
  size: number;
  sha256: string | null;
  time: string;
}

export interface RevisionGroup {
  group_id: string;
  actor: string;
  actor_name: string | null;
  command: string;
  session_id: number | null;
  time: string;
  files: Revision[];
}

export interface HistoryEvent { event: string; time: string; actor_name: string | null; version: number | null }

export type HistoryItem = RevisionGroup | HistoryEvent;

export interface ProjectHistory { items: HistoryItem[]; next_before: number | null }

export interface DiffLine { t: " " | "+" | "-"; text: string }
export interface DiffHunk { a_start: number; b_start: number; lines: DiffLine[] }
export interface ProjectDiff { path: string; hunks: DiffHunk[]; truncated: boolean }

export interface SpecTimeline {
  folder: string;
  stages: { stage: SpecStage; time: string; version?: number }[];
}

export interface ProjectImportResult {
  /** Null on a dry run of a project that does not exist yet: nothing was created. */
  project: ProjectSummary | null;
  ignored: string[];
  validation: ProjectValidation;
  /** Feature 049: what the import actually cost, per allowance. */
  budgets?: ImportTally;
  /** Feature 055: did the archive create a project or become a revision of one? */
  mode: "created" | "reimported";
  /** The new revision; null on a dry run and when the answer is a question. */
  revision: ProjectRevision | null;
  diff: ProjectDiff;
  /** The draft holds editor changes: send the import again with `replaceDraft`. */
  needs_confirmation?: boolean;
  themes?: { file: string; outcome: string; id?: string; reason?: string }[];
}

/** Feature 049: one import allowance — how many files, how big each, how big in total. */
export interface ImportBudget {
  name: "artifacts" | "assets";
  max_files: number;
  max_kb: number;
  max_mb: number;
  label: string;
}

export interface ImportTally {
  artifacts: ImportBudget & { files: number; bytes: number; over: string[] };
  assets: ImportBudget & { files: number; bytes: number; over: string[] };
}

export interface ImportLimits {
  artifacts: ImportBudget;
  assets: ImportBudget;
  zip_max_mb: number;
  /** The raw overrides: `null` where this installation inherits the deployment default. */
  stored: Record<string, number | null>;
}

// Feature 023: the app guide (Ayuda).
export interface GuideTopicSummary {
  id: string;
  section: string;
  title: string;
  summary: string;
  roles: string[];
  related: string[];
}
export interface GuideIndex {
  version: number;
  sections: { id: string; title: string }[];
  topics: GuideTopicSummary[];
}
export interface GuideTopic {
  id: string;
  title: string;
  body: string;
  roles: string[];
  routes: string[];
  related: { id: string; title: string }[];
}

// Feature 052: the structure of a source, its sample requests and the generated pack.
export interface StructureColumn {
  name: string;
  type: string;
  nullable: boolean;
  personal?: boolean;
  range?: { min: string | null; max: string | null };
  /** Feature 071: a structure hint such as `parece_monto`; never a cell value. */
  hint?: string;
}
export interface StructureTable {
  schema?: string;
  name: string;
  kind?: string;
  estimated_rows?: number;
  primary_key?: string[];
  foreign_keys?: { column: string; references: string }[];
  columns: StructureColumn[];
  /** Feature 071: notes the scan found for this tab (header problems, empty, unreadable). */
  notes?: string[];
  empty?: boolean;
  error?: string | null;
}
export interface StructureSamplePayload {
  name: string;
  method: string;
  path: string;
  params: Record<string, string>;
  notes?: string;
  shape?: unknown;
  records?: string | null;
  fields?: Record<string, string>;
  types?: Record<string, string>;
  timestamp_units?: string | null;
  pagination?: string | null;
  error?: string | null;
}
export interface StructureSoapOperation {
  name: string;
  input: string | null;
  output: string | null;
}
export interface StructureSoapPort {
  name: string;
  operations: StructureSoapOperation[];
}
export interface StructureSoapService {
  name: string;
  ports: StructureSoapPort[];
}
/** The plain scan: what the describe answers, without any AI pass. */
export interface StructurePack {
  pack: {
    version: number;
    source: string;
    kind: SourceKind;
    generated_at: string;
    timezone: string;
    bi_ready: boolean;
    bi_ready_scopes: string[];
    notes: string;
    truncated: boolean;
  };
  structure: {
    kind: SourceKind;
    truncated?: boolean;
    path?: string;
    shape?: unknown;
    tables?: StructureTable[];
    samples?: StructureSamplePayload[];
    services?: StructureSoapService[];
  };
}
/** One field of a generated table (`structure.schema.json`). */
export interface StructureField {
  name: string;
  path?: string;
  type: string;
  semantic?: string;
  /** Feature 071: `parece_monto` and similar structural hints; never a value. */
  hint?: string;
  unit?: string | null;
  units?: "iso8601" | "epoch_s" | "epoch_ms" | null;
  nullable?: boolean | null;
  personal?: boolean;
  note?: string;
}
/** One table or endpoint of the generated pack. */
export interface GeneratedTable {
  id: string;
  schema?: string;
  path?: string;
  params?: Record<string, string>;
  records?: string | null;
  pagination?: { type: string; param?: string | null };
  row_is?: string;
  key?: string[];
  date_field?: string | null;
  row_count?: number | null;
  fields: StructureField[];
  personal?: string[];
  notes?: string[];
}
export interface GeneratedRelation {
  from: string;
  to: string;
  kind: string;
  confidence?: string;
  note?: string;
}
export interface SuggestedMetric {
  id: string;
  from: string;
  formula_words: string;
  note?: string;
}
/** The generated structure pack: what the external AI reads. */
export interface GeneratedPack {
  source: string;
  kind: SourceKind;
  generated_at: string;
  generator: {
    mode: "scan" | "ai";
    model?: string | null;
    version: number;
    tokens?: number;
    incomplete?: string[];
  };
  notes?: string;
  bi_ready?: boolean;
  tables: GeneratedTable[];
  relations?: GeneratedRelation[];
  suggested_metrics?: SuggestedMetric[];
  dropped?: string[];
}
export interface StructureState {
  generated: GeneratedPack | null;
  previous: GeneratedPack | null;
  scan: StructurePack | null;
  scan_error: string | null;
  ai: { enabled: boolean; model: string | null; ceiling: number };
}
export interface GenerateResult {
  pack: GeneratedPack;
  usage: { tokens: number; chunks: number; incomplete: string[] };
  markdown: string;
  previous: GeneratedPack | null;
}

/** Feature 071: the durable generation job the tab polls. */
export type GenerationStatus = "queued" | "running" | "done" | "failed";

export interface GenerationJob {
  job: number;
  status: GenerationStatus;
}

export interface GenerationError {
  code: string;
  message: string;
  key?: string;
  params?: Record<string, unknown>;
  fields?: Record<string, string>;
  ai?: {
    code?: string;
    action?: "admin_ai" | "retry" | null;
    dropped?: string[];
    problems?: string[];
    empty?: boolean;
    invalid?: boolean;
    cap?: number;
    detail?: string;
    table?: string;
  };
}

export interface GenerationState {
  id: number;
  status: GenerationStatus;
  created_at?: string | null;
  started_at?: string | null;
  finished_at?: string | null;
  cancel_requested?: boolean;
  result?: GenerateResult;
  error?: GenerationError;
}
export interface SampleRequest {
  id: number;
  name: string;
  method: string;
  path: string;
  params: Record<string, string>;
  notes: string;
  last_shape: unknown;
  last_suggestions: Record<string, unknown> | null;
  last_status: number | null;
  last_error: string | null;
  last_run_at: string | null;
}
export interface SampleRun {
  status: number;
  shape: unknown;
  duration_ms: number;
  records: string | null;
  fields: Record<string, string>;
  types: Record<string, string>;
  timestamp_units: string | null;
  pagination: string | null;
}

// Feature 054: the installation's Google sign-in policy (Administración → Seguridad).
export type GoogleCondition = "domain" | "email" | "group";
export type GoogleAccessMode = "none" | "all_public" | "list";

export interface GoogleAccess {
  mode: GoogleAccessMode;
  codes?: string[];
}

export interface GoogleSettings {
  /** The domains the callback accepts; the deployment's `GOOGLE_ALLOWED_DOMAINS` until saved. */
  allowed_domains: string[];
  /** True while the list is still the env value and the first save turns it into data. */
  domains_from_env: boolean;
  /** Entries of `GOOGLE_ALLOWED_DOMAINS` that are not domains: shown, never silently obeyed. */
  domains_rejected?: string[];
  auto_provision: boolean;
  default_role: Role;
  default_access: GoogleAccess;
  apply_rules_to_existing: boolean;
  updated_at: string | null;
}

export interface GoogleRule {
  id: number;
  position: number;
  condition: GoogleCondition;
  /** One domain for `domain`, the addresses for `email`. */
  value: string[];
  role: Role;
  access: GoogleAccess;
  enabled: boolean;
}

export interface GoogleAdminState {
  settings: GoogleSettings;
  /** The access picker's catalogue: the same dashboards the administration list shows. */
  dashboards: { code: string; name: string; status: string }[];
}
