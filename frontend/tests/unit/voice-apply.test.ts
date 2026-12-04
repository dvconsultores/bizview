import { describe, expect, it } from "vitest";
import type { ReportDefinition } from "../../src/api/types";
import { applyVoiceIntent } from "../../src/voice/applyIntent";
import { summarizeIntent } from "../../src/voice/summary";
import { voiceVisible } from "../../src/voice/useVoice";
import type { ResolvedIntent, VoiceStatus } from "../../src/voice/types";
import type { ReportSelection } from "../../src/lib/reportQuery";

const def: ReportDefinition = {
  id: "ventas-marca",
  title: "Ventas por marca",
  description: "",
  icon: null,
  currency: "USD",
  metrics: {},
  dimensions: {
    marca: { label: "Marca" },
    vendedor: { label: "Vendedor" },
    cliente: { label: "Cliente" },
  },
  periods: { default: "mtd", allowed: ["today", "mtd", "last_month", "ytd", "custom"] },
  compare: { default: "previous_period", allowed: ["none", "previous_period", "previous_year", "custom"] },
  filters: ["marca"],
  pdf: true,
};

const current: ReportSelection = {
  period: "mtd",
  from: "",
  to: "",
  compare: "previous_period",
  filters: { marca: ["CALBOS"], cliente: ["ACME"] },
};

function resolved(overrides: Partial<ResolvedIntent>): ResolvedIntent {
  return {
    action: "set",
    dashboard: null,
    period: null,
    compare: null,
    filters: [],
    unfilter: [],
    clear: false,
    component: null,
    noop: false,
    reason: null,
    ...overrides,
  };
}

describe("voice intent → report URL state", () => {
  it("applies a custom period and a comparison atomically", () => {
    const result = applyVoiceIntent(
      resolved({
        action: "set",
        period: { preset: "custom", from: "2026-12-01", to: "2026-12-31" },
        compare: { mode: "previous_period", from: null, to: null },
      }),
      def,
      current,
      { maximized: null, table: null },
    );
    expect(result.selection.period).toBe("custom");
    expect(result.selection.from).toBe("2026-12-01");
    expect(result.selection.to).toBe("2026-12-31");
    expect(result.selection.compare).toBe("previous_period");
    expect(result.selection.filters).toEqual(current.filters);
  });

  it("sets a filter without touching the other dimensions", () => {
    const result = applyVoiceIntent(
      resolved({
        action: "filter",
        filters: [{ dimension: "marca", label: "Marca", values: ["REVEEX", "CALBOS"] }],
      }),
      def,
      current,
      { maximized: null, table: null },
    );
    expect(result.selection.filters.marca).toEqual(["REVEEX", "CALBOS"]);
    expect(result.selection.filters.cliente).toEqual(["ACME"]);
  });

  it("removes one dimension's filter and leaves the rest", () => {
    const result = applyVoiceIntent(
      resolved({ action: "unfilter", unfilter: [{ dimension: "marca", label: "Marca", values: [] }] }),
      def,
      current,
      { maximized: null, table: null },
    );
    expect(result.selection.filters.marca).toBeUndefined();
    expect(result.selection.filters.cliente).toEqual(["ACME"]);
  });

  it("removes only the spoken values from a multi-value filter", () => {
    const result = applyVoiceIntent(
      resolved({
        action: "unfilter",
        unfilter: [{ dimension: "marca", label: "Marca", values: ["CALBOS"] }],
      }),
      def,
      { ...current, filters: { marca: ["CALBOS", "REVEEX"] } },
      { maximized: null, table: null },
    );
    expect(result.selection.filters.marca).toEqual(["REVEEX"]);
  });

  it("clears every filter and keeps period and comparison", () => {
    const result = applyVoiceIntent(
      resolved({ action: "clear", clear: true }),
      def,
      current,
      { maximized: null, table: null },
    );
    expect(result.selection.filters).toEqual({});
    expect(result.selection.period).toBe("mtd");
    expect(result.selection.compare).toBe("previous_period");
  });

  it("maximizes, opens the table, moves and closes through the existing keys", () => {
    const maximize = applyVoiceIntent(
      resolved({ action: "maximize", component: { id: "c1", title: "Clientes por monto" } }),
      def, current, { maximized: null, table: null },
    );
    expect(maximize.maximized).toBe("c1");
    expect(maximize.table).toBeUndefined();

    const table = applyVoiceIntent(
      resolved({ action: "table", component: { id: "c2", title: "Productos" } }),
      def, current, { maximized: null, table: null },
    );
    expect(table.table).toBe("c2");

    const next = applyVoiceIntent(
      resolved({ action: "next", component: { id: "c2", title: "Productos" } }),
      def, current, { maximized: "c1", table: "c1" },
    );
    expect(next.maximized).toBe("c2");
    expect(next.table).toBe("c2");

    const close = applyVoiceIntent(resolved({ action: "close" }), def, current,
                                   { maximized: "c1", table: "c1" });
    expect(close.maximized).toBeNull();
    expect(close.table).toBeNull();
  });

  it("opens a dashboard with the selection it carries", () => {
    const result = applyVoiceIntent(
      resolved({
        action: "open",
        dashboard: { code: "margen", report_id: "margen", path: "/r/margen", title: "Margen" },
        period: { preset: "ytd", from: "2026-01-01", to: "2026-12-03" },
      }),
      def,
      current,
      { maximized: null, table: null },
    );
    expect(result.navigate).toContain("/r/margen?");
    expect(result.navigate).toContain("period=ytd");
  });

  it("summarises what changed for the toast", () => {
    const summary = summarizeIntent(resolved({
      period: { preset: "custom", from: "2026-12-01", to: "2026-12-31" },
      compare: { mode: "previous_period", from: null, to: null },
      filters: [{ dimension: "marca", label: "Marca", values: ["REVEEX"] }],
    }));
    expect(summary).toContain("Marca: REVEEX");
    expect(summary).toContain("vs");
  });
});

const baseStatus: VoiceStatus = {
  installed: true,
  key_configured: true,
  granted: true,
  self_disabled: false,
  enabled: true,
  desktop_visible: false,
  language: "auto",
  spoken_replies: false,
  store_transcripts: true,
  minutes: { used: 0, limit: 30, left: 30 },
  commands: { used: 0, limit: 300, left: 300 },
  installation: { minutes_used: 0, minutes_limit: 300 },
  reason: null,
  retry_after_seconds: null,
  limits: { max_seconds: 20, max_bytes: 1048576, per_window: 10, window_seconds: 300, cooldown_seconds: 120 },
};

describe("who sees the mic", () => {
  it("shows on a phone for a granted user", () => {
    expect(voiceVisible(baseStatus, true)).toBe(true);
  });
  it("hides on desktop unless the super user enabled it", () => {
    expect(voiceVisible(baseStatus, false)).toBe(false);
    expect(voiceVisible({ ...baseStatus, desktop_visible: true }, false)).toBe(true);
  });
  it("hides when the installation, the key or the grant is missing", () => {
    expect(voiceVisible({ ...baseStatus, enabled: false, reason: "disabled" }, true)).toBe(false);
    expect(voiceVisible({ ...baseStatus, installed: false, key_configured: false }, true)).toBe(false);
    expect(voiceVisible({ ...baseStatus, granted: false, enabled: false }, true)).toBe(false);
  });
  it("keeps the mic visible but disabled when a cap or a cool-down blocks it", () => {
    expect(voiceVisible({ ...baseStatus, enabled: false, reason: "user_cap" }, true)).toBe(true);
    expect(voiceVisible({ ...baseStatus, enabled: false, reason: "installation_cap" }, true)).toBe(true);
    expect(voiceVisible({ ...baseStatus, enabled: false, reason: "rate_limited" }, true)).toBe(true);
  });
});
