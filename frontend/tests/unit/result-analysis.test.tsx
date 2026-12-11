import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  fetchAnalyticsStatus: vi.fn(),
  analyzeResultJson: vi.fn(),
}));

vi.mock("../../src/api/analytics", () => ({
  fetchAnalyticsStatus: mocks.fetchAnalyticsStatus,
  analyzeResultJson: mocks.analyzeResultJson,
  askAnalyticsJson: vi.fn(),
  setMyAnalytics: vi.fn(),
  grantAnalytics: vi.fn(),
}));

import type { ReportData } from "../../src/api/types";
import type { AnalyticsSelection, ResultAnalysis } from "../../src/analytics/types";
import {
  ResultAnalysisPanel,
  ResultAnalysisView,
} from "../../src/components/analytics/ResultAnalysisPanel";

const analysis: ResultAnalysis = {
  status: "answered",
  engine: "model",
  scope: {
    report: { id: "ventas", title: "Ventas", currency: "USD" },
    selection: {
      period: "custom", period_label: "2026-09-27 - 2026-09-28",
      current: { from: "2026-09-27", to: "2026-09-28" },
      compare: "previous_period", previous: { from: "2026-09-25", to: "2026-09-26" },
    },
    filters: [{ dimension: "product", label: "Producto", values: ["P1"] }],
  },
  summary: "Ventas netas de 165 502,98 USD en el período.",
  observations: [{ text: "Las ventas netas fueron 165 502,98 USD.",
    evidence: ["Ventas netas: 165 502,98 USD"] }],
  changes: [{ text: "Las ventas subieron frente al período anterior.",
    evidence: ["Ventas netas: 165 502,98 USD"] }],
  risks: [{ text: "El producto P1 concentra la venta.", evidence: ["Producto: P1 — 60 %"] }],
  opportunities: [], recommendations: [],
  limitations: ["Sin comparación de año anterior."],
  follow_up_questions: ["¿Qué producto creció más?"],
  result_version: "v1-r1",
  duration_ms: 12,
  remaining: { questions: 99, month: "2026-12-01" },
};

const selection: AnalyticsSelection = {
  period: "custom", from: "2026-09-27", to: "2026-09-28",
  compare: "previous_period", filters: {},
};

const reportData = {
  freshness: { data_version: "v1-r1" },
  views: [],
} as unknown as ReportData;

let container: HTMLDivElement;
let root: Root | null = null;
beforeEach(() => {
  vi.clearAllMocks();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(async () => {
  if (root) await act(async () => root.unmount());
  root = null;
  container.remove();
});

async function flush() {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
}

describe("result analysis view", () => {
  it("renders summary, sections, evidence, limitations and follow-up, and is copyable", async () => {
    await act(async () => root?.render(<ResultAnalysisView analysis={analysis} />));
    expect(container.textContent).toContain("Ventas netas de 165 502,98 USD");
    expect(container.textContent).toContain("Observaciones");
    expect(container.textContent).toContain("Ventas netas: 165 502,98 USD");
    expect(container.textContent).toContain("Riesgos");
    expect(container.textContent).toContain("Limitaciones");
    expect(container.textContent).toContain("Preguntas de seguimiento");
    expect(container.textContent).toContain("¿Qué producto creció más?");
    expect(container.querySelector("[data-testid=result-analysis]")?.getAttribute("aria-live"))
      .toBe("polite");
    expect(container.textContent).toContain("Copiar");
  });

  it("omits empty sections", async () => {
    const empty = { ...analysis, opportunities: [], recommendations: [], changes: [] };
    await act(async () => root?.render(<ResultAnalysisView analysis={empty} />));
    expect(container.textContent).not.toContain("Oportunidades");
    expect(container.textContent).not.toContain("Recomendaciones");
  });
});

describe("result analysis panel", () => {
  it("analyzes on demand and renders the answer", async () => {
    mocks.fetchAnalyticsStatus.mockResolvedValue({
      enabled: true, installed: true, granted: true, self_disabled: false, reason: null,
      questions: { used: 0, limit: 10, left: 10 },
      limits: { max_seconds: 30, max_bytes: 1000, max_ranking: 10 },
    });
    mocks.analyzeResultJson.mockResolvedValue(analysis);

    await act(async () => root?.render(
      <ResultAnalysisPanel reportId="ventas" selection={selection}
        resultVersion="v1-r1" result={reportData} />,
    ));
    await flush();

    const button = Array.from(container.querySelectorAll("button"))
      .find((node) => node.textContent?.includes("Analizar"));
    expect(button).toBeTruthy();
    await act(async () => { button?.click(); await flush(); });

    expect(mocks.analyzeResultJson).toHaveBeenCalledWith(
      "ventas", selection, "v1-r1", reportData);
    expect(container.textContent).toContain("Ventas netas de 165 502,98 USD");
  });

  it("shows an error and a retry action on failure", async () => {
    mocks.fetchAnalyticsStatus.mockResolvedValue({
      enabled: true, installed: true, granted: true, self_disabled: false, reason: null,
      questions: { used: 0, limit: 10, left: 10 },
      limits: { max_seconds: 30, max_bytes: 1000, max_ranking: 10 },
    });
    mocks.analyzeResultJson.mockRejectedValue(new Error("falló"));

    await act(async () => root?.render(
      <ResultAnalysisPanel reportId="ventas" selection={selection}
        resultVersion="v1-r1" result={reportData} />,
    ));
    await flush();

    const analyze = Array.from(container.querySelectorAll("button"))
      .find((node) => node.textContent?.includes("Analizar"));
    await act(async () => { analyze?.click(); await flush(); });

    expect(container.textContent).toContain("falló");
    expect(container.textContent).toContain("Otra pregunta");
  });

  it("shows the loading state while the analysis is in flight", async () => {
    mocks.fetchAnalyticsStatus.mockResolvedValue({
      enabled: true, installed: true, granted: true, self_disabled: false, reason: null,
      questions: { used: 0, limit: 10, left: 10 },
      limits: { max_seconds: 30, max_bytes: 1000, max_ranking: 10 },
    });
    mocks.analyzeResultJson.mockReturnValue(new Promise(() => undefined));

    await act(async () => root?.render(
      <ResultAnalysisPanel reportId="ventas" selection={selection}
        resultVersion="v1-r1" result={reportData} />,
    ));
    await flush();
    const analyze = Array.from(container.querySelectorAll("button"))
      .find((node) => node.textContent?.includes("Analizar"));
    await act(async () => { analyze?.click(); await flush(); });

    expect(container.querySelector("[role=status]")?.textContent)
      .toContain("Analizando el resultado");
  });

  it("shows the stale-result message without widening the scope", async () => {
    mocks.fetchAnalyticsStatus.mockResolvedValue({
      enabled: true, installed: true, granted: true, self_disabled: false, reason: null,
      questions: { used: 0, limit: 10, left: 10 },
      limits: { max_seconds: 30, max_bytes: 1000, max_ranking: 10 },
    });
    mocks.analyzeResultJson.mockRejectedValue(
      new Error("El resultado del panel cambió. Recarga el panel e inténtalo de nuevo."));

    await act(async () => root?.render(
      <ResultAnalysisPanel reportId="ventas" selection={selection}
        resultVersion="v1-r1" result={reportData} />,
    ));
    await flush();
    const analyze = Array.from(container.querySelectorAll("button"))
      .find((node) => node.textContent?.includes("Analizar"));
    await act(async () => { analyze?.click(); await flush(); });

    expect(container.textContent).toContain("cambió");
    expect(container.textContent).toContain("Otra pregunta");
  });

  it("does not refetch the dashboard or change the URL when analyzing", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const before = window.location.href;
    mocks.fetchAnalyticsStatus.mockResolvedValue({
      enabled: true, installed: true, granted: true, self_disabled: false, reason: null,
      questions: { used: 0, limit: 10, left: 10 },
      limits: { max_seconds: 30, max_bytes: 1000, max_ranking: 10 },
    });
    mocks.analyzeResultJson.mockResolvedValue(analysis);

    await act(async () => root?.render(
      <ResultAnalysisPanel reportId="ventas" selection={selection}
        resultVersion="v1-r1" result={reportData} />,
    ));
    await flush();
    const analyze = Array.from(container.querySelectorAll("button"))
      .find((node) => node.textContent?.includes("Analizar"));
    await act(async () => { analyze?.click(); await flush(); });

    expect(fetchSpy.mock.calls.every(([url]) => !String(url).includes("/api/reports/"))).toBe(true);
    expect(window.location.href).toBe(before);
    fetchSpy.mockRestore();
  });

  it("submits a follow-up question bound to the same result", async () => {
    mocks.fetchAnalyticsStatus.mockResolvedValue({
      enabled: true, installed: true, granted: true, self_disabled: false, reason: null,
      questions: { used: 0, limit: 10, left: 10 },
      limits: { max_seconds: 30, max_bytes: 1000, max_ranking: 10 },
    });
    mocks.analyzeResultJson.mockResolvedValue(analysis);

    await act(async () => root?.render(
      <ResultAnalysisPanel reportId="ventas" selection={selection}
        resultVersion="v1-r1" result={reportData} />,
    ));
    await flush();

    const analyze = Array.from(container.querySelectorAll("button"))
      .find((node) => node.textContent?.includes("Analizar"));
    await act(async () => { analyze?.click(); await flush(); });

    const input = container.querySelector("input");
    expect(input).toBeTruthy();
    const valueSetter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      valueSetter.call(input, "¿Qué producto creció más?");
      input?.dispatchEvent(new Event("input", { bubbles: true }));
      await flush();
    });
    const send = Array.from(container.querySelectorAll("button"))
      .find((node) => node.textContent?.includes("Enviar"));
    expect(send).toBeTruthy();
    await act(async () => { send?.click(); await flush(); });

    expect(mocks.analyzeResultJson).toHaveBeenLastCalledWith(
      "ventas", selection, "v1-r1", reportData, "¿Qué producto creció más?", analysis);
  });
});
