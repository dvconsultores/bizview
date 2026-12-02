/** Steel-teal design system (feature 010, Customer A look). Brand colours are CSS variables
 * (src/index.css) so a deployment could change the primary colour without rebuilding the
 * component code. */
const brand = (n) => `rgb(var(--brand-${n}) / <alpha-value>)`;

/** Semantic colour tokens (feature 006, specs/006-dark-mode/contracts/theme-tokens.md): each is a
 * CSS variable with a light and a dark value in src/index.css, so one class serves both themes. */
const TOKENS = [
  "canvas", "surface", "subtle", "surface-2", "fill", "line-soft", "line", "line-strong",
  "ink", "ink-2", "ink-3", "ink-muted", "ink-soft", "ink-faint",
  "accent-bright", "accent", "accent-strong", "accent-deep", "accent-soft", "accent-soft-2",
  "accent-line", "accent-line-strong", "primary", "primary-hover", "primary-active", "focus",
  "danger-bright", "danger", "danger-strong", "danger-deep", "danger-soft", "danger-line",
  "danger-border", "danger-focus", "danger-solid", "danger-solid-hover", "danger-solid-active",
  "success-bright", "success", "success-strong", "success-deep", "success-soft", "success-line",
  "warning", "warning-strong", "warning-deep", "warning-soft", "warning-line",
  "backdrop", "toast", "chart-1", "chart-2", "chart-grid", "chart-axis", "chart-label",
  // Feature 030: the palette preset's semantic roles and KPI surfaces.
  "chart-positive", "chart-negative", "chart-neutral", "kpi-text", "kpi-surface", "kpi-neutral",
  "kpi-delta-bg-positive", "kpi-delta-bg-negative",
  "field", "field-focus", "line-accent", "on-primary",
  // Feature 051: the band the header and the sidebar wear, and the ink on it.
  "chrome", "on-chrome",
];
const token = (name) => `rgb(var(--c-${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: Object.fromEntries(
          [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950].map((n) => [n, brand(n)]),
        ),
        ...Object.fromEntries(TOKENS.map((name) => [name, token(name)])),
      },
      fontFamily: {
        sans: [
          "Plus Jakarta Sans", "system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica Neue", "Arial",
          "Noto Sans", "sans-serif",
        ],
        mono: [
          "ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "monospace",
        ],
      },
      borderRadius: {
        xl: "0.875rem",
        "2xl": "1rem",
        // Feature 051: the radii a theme chooses.
        card: "var(--radius-card)",
        btn: "var(--radius-button)",
        field: "var(--radius-field)",
        nav: "var(--radius-nav)",
      },
      boxShadow: {
        card: "var(--shadow-card)",
        raised: "var(--shadow-raised)",
      },
      // Feature 065: the report type scale is a design-system token, not a per-component size.
      fontSize: {
        "card-title": ["var(--text-card-title)", { lineHeight: "1.35" }],
        "kpi-value": ["var(--text-kpi-value)", { lineHeight: "1.05" }],
        "kpi-label": ["var(--text-kpi-label)", { lineHeight: "1.45" }],
        "delta": ["var(--text-delta)", { lineHeight: "1.2" }],
      },
      // Feature 065: a value chip is above every card and its dialog, below nothing but a toast.
      zIndex: { overlay: "var(--z-overlay)" },
      minHeight: { tap: "44px" },
      minWidth: { tap: "44px" },
    },
  },
  plugins: [],
};
