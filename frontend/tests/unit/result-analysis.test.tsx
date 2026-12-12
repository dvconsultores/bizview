import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  fetchAnalyticsStatus: vi.fn(),
  analyzeResultJson: vi.fn(),
  fetchRecentQuestions: vi.fn(),
  saveAnalyticsQuestion: vi.fn(),
}));

vi.mock("../../src/api/analytics", () => ({
  fetchAnalyticsStatus: mocks.fetchAnalyticsStatus,
  analyzeResultJson: mocks.analyzeResultJson,
  fetchRecentQuestions: mocks.fetchRecentQuestions,
  saveAnalyticsQuestion: mocks.saveAnalyticsQuestion,
  askAnalyticsJson: vi.fn(),
  setMyAnalytics: vi.fn(),
  grantAnalytics: vi.fn(),
}));

import { ApiError } from "../../src/api/client";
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
  saved: false,
  store_questions: true,
};

const selection: AnalyticsSelection = {
  period: "custom", from: "2026-09-27", to: "2026-09-28",
  compare: "previous_period", filters: {},
};

const reportData = {
  freshness: { data_version: "v1-r1" },
  views: [],
} as unknown as ReportData;

const status = {
  installed: true, granted: true, self_disabled: false, enabled: false, reason: null,
  store_questions: true,
  analysis: { available: true, reason: null, opp_configured: true, ai_enabled: true },
  questions: { used: 0, limit: 10, left: 10 },
  limits: { max_seconds: 30, max_bytes: 1000, max_ranking: 10 },
};

let container: HTMLDivElement;
let root: Root | null = null;
beforeEach(() => {
  vi.clearAllMocks();
  mocks.fetchAnalyticsStatus.mockResolvedValue(status);
  mocks.fetchRecentQuestions.mockResolvedValue({ store_questions: true, items: [] });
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

function textarea(): HTMLTextAreaElement {
  return container.querySelector("textarea") as HTMLTextAreaElement;
}

function submitButton(): HTMLButtonElement {
  return container.querySelector("form button[type=submit]") as HTMLButtonElement;
}

async function type(value: string) {
  await act(async () => {
    const field = textarea();
    const setter = Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype, "value")?.set;
    setter?.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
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
  async function open() {
    await act(async () => root?.render(
      <ResultAnalysisPanel reportId="ventas" selection={selection}
        resultVersion="v1-r1" result={reportData} />,
    ));
    await flush();
  }

  it("shows the question form when the report context and AI configuration are valid", async () => {
    await open();
    expect(container.textContent).toContain("Haz una pregunta sobre este resultado.");
    expect(textarea().placeholder).toContain("Escribe tu pregunta aquí");
    expect(container.textContent).toContain("Preguntar");
    expect(submitButton().disabled).toBe(true);
    expect(container.textContent).not.toContain("Las preguntas analíticas no están disponibles");
  });

  it("does not need the analytics-question switch to render the form", async () => {
    mocks.fetchAnalyticsStatus.mockResolvedValue({
      ...status, enabled: false, installed: false, granted: false, reason: "disabled",
    });
    await open();
    expect(container.querySelector("textarea")).toBeTruthy();
  });

  it("submits the question bound to the fetched result and renders the answer", async () => {
    mocks.analyzeResultJson.mockResolvedValue(analysis);
    await open();
    await type("¿Cuál fue la categoría con mayores egresos?");
    expect(submitButton().disabled).toBe(false);
    await act(async () => { submitButton().click(); await flush(); });
    expect(mocks.analyzeResultJson).toHaveBeenCalledWith(
      "ventas", selection, "v1-r1", reportData,
      "¿Cuál fue la categoría con mayores egresos?", undefined);
    expect(container.textContent).toContain("Ventas netas de 165 502,98 USD");
  });

  it("shows the loading state while the answer is on its way", async () => {
    let resolve: (value: ResultAnalysis) => void = () => undefined;
    mocks.analyzeResultJson.mockReturnValue(new Promise((done) => { resolve = done; }));
    await open();
    await type("¿El margen mejoró?");
    await act(async () => { submitButton().click(); await flush(); });
    expect(container.textContent).toContain("Buscando la respuesta");
    await act(async () => { resolve(analysis); await flush(); });
    expect(container.textContent).toContain("Ventas netas de 165 502,98 USD");
  });

  it("shows a provider error with a retry action", async () => {
    mocks.analyzeResultJson.mockRejectedValue(
      new ApiError(503, "provider_error", "El proveedor de IA no pudo responder."));
    await open();
    await type("¿Y la nómina?");
    await act(async () => { submitButton().click(); await flush(); });
    expect(container.textContent).toContain("El proveedor de IA no pudo responder");
    expect(container.querySelector("[data-testid=analysis-error]")).toBeTruthy();
    expect(container.textContent).toContain("Otra pregunta");
  });

  it("shows a distinct message when OPP is unavailable", async () => {
    mocks.analyzeResultJson.mockRejectedValue(
      new ApiError(503, "opp_unavailable", "El proxy no responde."));
    await open();
    await type("¿Y la nómina?");
    await act(async () => { submitButton().click(); await flush(); });
    expect(container.textContent).toContain("El proxy interno de privacidad no responde");
  });

  it("shows a distinct message when the project mapping is invalid", async () => {
    mocks.analyzeResultJson.mockRejectedValue(
      new ApiError(422, "mapping_invalid", "La política no es válida."));
    await open();
    await type("¿Y la nómina?");
    await act(async () => { submitButton().click(); await flush(); });
    expect(container.textContent).toContain("La política de privacidad del proyecto");
  });

  it("shows a distinct message when the question leaves the report scope", async () => {
    mocks.analyzeResultJson.mockRejectedValue(
      new ApiError(422, "question_out_of_scope", "Fuera de alcance."));
    await open();
    await type("SELECT * FROM app_user");
    await act(async () => { submitButton().click(); await flush(); });
    expect(container.textContent).toContain("La pregunta pide datos que no están en este resultado");
  });

  it("shows the stale-result message", async () => {
    mocks.analyzeResultJson.mockRejectedValue(
      new ApiError(409, "stale_result", "Cambió."));
    await open();
    await type("¿El margen mejoró?");
    await act(async () => { submitButton().click(); await flush(); });
    expect(container.textContent).toContain("El resultado cambió");
  });

  it("shows access denied when the report is not readable", async () => {
    mocks.analyzeResultJson.mockRejectedValue(
      new ApiError(403, "report_unavailable", "Sin acceso."));
    await open();
    await type("¿El margen mejoró?");
    await act(async () => { submitButton().click(); await flush(); });
    expect(container.textContent).toContain("No tienes acceso a este reporte");
  });

  it("shows the limit message and disables the form when the month cap is reached", async () => {
    mocks.fetchAnalyticsStatus.mockResolvedValue({
      ...status, analysis: { ...status.analysis, available: false, reason: "user_cap" },
    });
    await open();
    expect(container.textContent).toContain("Alcanzaste el límite de preguntas");
    expect(textarea().disabled).toBe(true);
  });

  it("says the context is missing when there is no result version", async () => {
    await act(async () => root?.render(
      <ResultAnalysisPanel reportId="ventas" selection={selection}
        resultVersion={null} result={reportData} />,
    ));
    await flush();
    expect(container.textContent).toContain("El resultado del panel no está disponible");
    expect(container.querySelector("textarea")).toBeNull();
  });

  it("saves the question when the installation stores them", async () => {
    mocks.analyzeResultJson.mockResolvedValue(analysis);
    mocks.saveAnalyticsQuestion.mockResolvedValue({ saved: true, already: false });
    mocks.fetchRecentQuestions.mockResolvedValue({
      store_questions: true,
      items: [{ id: 1, question: "¿Y la nómina?", report_id: "ventas",
                occurred_at: "2026-12-11T12:00:00Z", outcome: "answered" }],
    });
    await open();
    await type("¿Y la nómina?");
    await act(async () => { submitButton().click(); await flush(); });
    const save = Array.from(container.querySelectorAll("button"))
      .find((node) => node.textContent?.includes("Guardar pregunta"));
    expect(save).toBeTruthy();
    await act(async () => { save?.click(); await flush(); });
    expect(mocks.saveAnalyticsQuestion).toHaveBeenCalledWith("ventas", "¿Y la nómina?");
    expect(container.textContent).toContain("Pregunta guardada");
    expect(container.textContent).toContain("Preguntas recientes");
    expect(container.textContent).toContain("¿Y la nómina?");
  });

  it("does not offer saving when the installation does not store questions", async () => {
    mocks.fetchAnalyticsStatus.mockResolvedValue({ ...status, store_questions: false });
    mocks.analyzeResultJson.mockResolvedValue({ ...analysis, store_questions: false });
    await open();
    await type("¿Y la nómina?");
    await act(async () => { submitButton().click(); await flush(); });
    expect(container.textContent).toContain("Esta instalación no guarda preguntas");
    expect(container.textContent).not.toContain("Guardar pregunta");
  });
});

describe("analysis translations", () => {
  it("has the question form in Spanish and English", async () => {
    const { es } = await import("../../src/i18n/es");
    const { en } = await import("../../src/i18n/en");
    expect(es.analytics.analysis.ask).toBe("Preguntar");
    expect(en.analytics.analysis.ask).toBe("Ask");
    expect(es.analytics.analysis.questionIntro).toContain("Haz una pregunta");
    expect(en.analytics.analysis.questionIntro).toContain("Ask a question");
    for (const key of ["aiDisabled", "oppUnavailable", "mapping", "context", "limit",
                        "accessDenied", "stale", "outOfScope", "provider"] as const) {
      expect(es.analytics.analysis.errors[key]).toBeTruthy();
      expect(en.analytics.analysis.errors[key]).toBeTruthy();
    }
  });
});
