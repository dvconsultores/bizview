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
    // Evidence renders label and value as separate cells: the label is bound to its figure without
    // the two running together into one unreadable line.
    const evidenceCells = Array.from(container.querySelectorAll("[data-testid=analysis-finding] dd"))
      .map((cell) => cell.textContent ?? "");
    expect(evidenceCells.join(" | ")).toContain("165 502,98 USD");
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

  it("says the assistant only answers dashboard questions when the request is off topic", async () => {
    mocks.analyzeResultJson.mockRejectedValue(
      new ApiError(422, "off_topic", "Solo puedo responder sobre este tablero."));
    await open();
    await type("Dame una receta para hacer un pastel");
    await act(async () => { submitButton().click(); await flush(); });
    expect(container.textContent).toContain("Solo puedo responder preguntas sobre este tablero");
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

// --- Feature 079: the analysis reads as an executive dashboard, not a wall of text -----------------

const kpiReport = {
  selection: {
    period: "ytd", current: { from: "2026-01-01", to: "2026-12-11" },
    compare: "previous_period", previous: { from: "2025-01-01", to: "2025-12-12" },
    partial: true, grain: "month",
  },
  filters: {},
  freshness: { data_version: "v1-r1" },
  views: [{
    type: "kpis",
    items: [
      { metric: "ingresos", label: "Ingresos", format: "currency", better: "higher",
        value: 26986.68, previous: 7588.11, change: { pct: 255.64, new: false } },
      { metric: "egresos", label: "Egresos", format: "currency", better: "lower",
        value: 25209.96, previous: 4104.61, change: { pct: 514.19, new: false } },
      { metric: "resultado", label: "Resultado", format: "currency", better: "higher",
        value: 1776.72, previous: 3483.5, change: { pct: -49, new: false } },
      { metric: "margen", label: "Margen", format: "percent", better: "higher",
        value: 6.58, previous: 45.9, change: { pct: -85.66, new: false } },
    ],
  }],
} as unknown as ReportData;

const longAnalysis: ResultAnalysis = {
  ...analysis,
  observations: Array.from({ length: 6 }, (_, index) => ({
    text: `Observación número ${index + 1}.`,
    evidence: [`Evidencia ${index + 1}`],
  })),
  risks: [{ text: "El producto P1 concentra la venta.", evidence: ["Producto: P1 — 60 %"] }],
};

function tablist(): HTMLElement | null {
  return container.querySelector("[data-testid=analysis-section-tabs]");
}

function tabs(): HTMLButtonElement[] {
  return Array.from(tablist()?.querySelectorAll("[role=tab]") ?? []) as HTMLButtonElement[];
}

function panel(): HTMLElement | null {
  return container.querySelector("[data-testid=analysis-section-panel]");
}

describe("result analysis presentation (feature 079)", () => {
  it("opens with an executive summary, its period metadata and partial-period state", async () => {
    await act(async () => root?.render(
      <ResultAnalysisView analysis={analysis} result={kpiReport} />,
    ));
    const summary = container.querySelector("[data-testid=analysis-summary]");
    expect(summary?.textContent).toContain("Resumen ejecutivo");
    expect(summary?.textContent).toContain("Ventas netas de 165 502,98 USD");
    // The period the analysis was bound to, and what it was compared with.
    expect(summary?.textContent).toContain("2026-09-27 - 2026-09-28");
    expect(summary?.textContent).toContain("Producto: P1");
    expect(summary?.textContent).toContain("v1-r1");
    expect(summary?.textContent).toContain("Período parcial");
  });

  it("shows the result's own key figures with the direction their metric considers good", async () => {
    await act(async () => root?.render(
      <ResultAnalysisView analysis={analysis} result={kpiReport} />,
    ));
    const strip = container.querySelector("[data-testid=analysis-kpis]");
    expect(strip?.textContent).toContain("Cifras clave");
    expect(strip?.textContent).toContain("Ingresos");
    expect(strip?.textContent).toContain("Margen");
    const tiles = Array.from(strip?.querySelectorAll("li") ?? []);
    expect(tiles.length).toBe(4);
    // Rising revenue is good news; rising expenses are not: same +sign, opposite tone.
    const delta = (label: string) =>
      Array.from(tiles).find((tile) => tile.textContent?.startsWith(label))
        ?.querySelectorAll("p")[2]?.className ?? "";
    expect(delta("Ingresos")).toContain("text-success");
    expect(delta("Egresos")).toContain("text-danger");
  });

  it("omits the key figures instead of inventing them when the result has no KPI view", async () => {
    await act(async () => root?.render(<ResultAnalysisView analysis={analysis} />));
    expect(container.querySelector("[data-testid=analysis-kpis]")).toBeNull();
    expect(container.textContent).not.toContain("Cifras clave");
  });

  it("picks the key figures by metric id, not by the order the view happens to carry", async () => {
    const [ingresos, egresos, resultado, margen] =
      (kpiReport.views[0] as { items: unknown[] }).items;
    // Reversed, and a metric that is not a primary one in front of them all.
    const shuffled = {
      ...kpiReport,
      views: [{
        type: "kpis",
        items: [{ metric: "sin_tasa", label: "Movimientos en Bs sin tasa", format: "integer",
          better: "lower", value: 0, previous: 0, change: { pct: null, new: false } },
        margen, resultado, egresos, ingresos],
      }],
    } as unknown as ReportData;
    await act(async () => root?.render(
      <ResultAnalysisView analysis={analysis} result={shuffled} />,
    ));
    const labels = Array.from(
      container.querySelector("[data-testid=analysis-kpis]")?.querySelectorAll("li p:first-child") ?? [],
    ).map((node) => node.textContent);
    expect(labels).toEqual(["Ingresos", "Egresos", "Resultado", "Margen"]);
  });

  it("omits a primary key figure the payload does not carry", async () => {
    const withoutMargin = {
      ...kpiReport,
      views: [{
        type: "kpis",
        items: (kpiReport.views[0] as { items: { metric: string }[] }).items
          .filter((item) => item.metric !== "margen"),
      }],
    } as unknown as ReportData;
    await act(async () => root?.render(
      <ResultAnalysisView analysis={analysis} result={withoutMargin} />,
    ));
    const labels = Array.from(
      container.querySelector("[data-testid=analysis-kpis]")?.querySelectorAll("li p:first-child") ?? [],
    ).map((node) => node.textContent);
    expect(labels).toEqual(["Ingresos", "Egresos", "Resultado"]);
    expect(labels).not.toContain("Margen");
  });

  it("gives one tab per non-empty section, with its count", async () => {
    await act(async () => root?.render(<ResultAnalysisView analysis={longAnalysis} />));
    expect(tablist()?.getAttribute("aria-label")).toBe("Secciones del análisis");
    expect(tabs().map((tab) => tab.textContent)).toEqual([
      "Observaciones6", "Cambios1", "Riesgos1",
    ]);
    expect(tabs()[0].getAttribute("aria-selected")).toBe("true");
    expect(tabs()[1].getAttribute("tabindex")).toBe("-1");
  });

  it("moves between sections with the arrow keys and keeps one tab in the tab order", async () => {
    await act(async () => root?.render(<ResultAnalysisView analysis={longAnalysis} />));
    const first = tabs()[0];
    await act(async () => {
      first.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    });
    expect(tabs()[1].getAttribute("aria-selected")).toBe("true");
    expect(tabs()[1].getAttribute("tabindex")).toBe("0");
    expect(panel()?.getAttribute("data-section")).toBe("changes");
    expect(panel()?.getAttribute("aria-labelledby")).toBe(tabs()[1].id);
  });

  it("shows the first four findings and reveals the rest on demand", async () => {
    await act(async () => root?.render(<ResultAnalysisView analysis={longAnalysis} />));
    const findings = () => container.querySelectorAll("[data-testid=analysis-finding]");
    expect(findings().length).toBe(4);
    const more = Array.from(container.querySelectorAll("button"))
      .find((button) => button.textContent?.includes("Mostrar 2 más"));
    expect(more?.getAttribute("aria-expanded")).toBe("false");
    await act(async () => more?.click());
    expect(findings().length).toBe(6);
    expect(container.textContent).toContain("Mostrar menos");
  });

  it("gives a two-sentence finding a title line and keeps its whole text", async () => {
    const twoSentences = {
      ...analysis,
      observations: [{
        text: "Los Ingresos crecieron 255,64 %. La Nómina explica el 60,83 % de los Egresos.",
        evidence: ["Ingresos: +255,64 %"],
      }],
    };
    await act(async () => root?.render(<ResultAnalysisView analysis={twoSentences} />));
    const paragraphs = Array.from(
      container.querySelector("[data-testid=analysis-finding]")?.querySelectorAll("p") ?? []);
    expect(paragraphs[0].className).toContain("font-semibold");
    expect(paragraphs[0].className).toContain("text-base");
    expect(paragraphs[1].className).toContain("text-base");
    expect(paragraphs[0].textContent).toBe("Los Ingresos crecieron 255,64 %.");
    expect(paragraphs[1].textContent).toContain("La Nómina explica el 60,83 % de los Egresos.");
  });

  it("folds a long evidence list behind its own summary", async () => {
    const many = {
      ...analysis,
      observations: [{
        text: "Cinco cifras respaldan este hallazgo.",
        evidence: ["uno", "dos", "tres", "cuatro", "cinco"],
      }],
    };
    await act(async () => root?.render(<ResultAnalysisView analysis={many} />));
    const evidence = container.querySelector("[data-testid=analysis-evidence]");
    expect(evidence).toBeTruthy();
    expect(evidence?.hasAttribute("open")).toBe(false);
    expect(evidence?.textContent).toContain("Evidencia (5)");
    expect(evidence?.textContent).toContain("cinco");
  });

  it("keeps limitations collapsed below the findings and the follow-up questions visible", async () => {
    await act(async () => root?.render(<ResultAnalysisView analysis={analysis} />));
    const limitations = container.querySelector("[data-testid=analysis-limitations]");
    expect(limitations?.tagName).toBe("DETAILS");
    expect(limitations?.hasAttribute("open")).toBe(false);
    expect(limitations?.textContent).toContain("Sin comparación de año anterior.");
    const followUp = container.querySelector("[data-testid=analysis-follow-up]");
    expect(followUp?.textContent).toContain("Preguntas de seguimiento");
    expect(followUp?.textContent).toContain("¿Qué producto creció más?");
  });

  it("numbers recommendations and keeps each evidence with its own finding", async () => {
    const withRecommendations = {
      ...analysis,
      recommendations: [
        { text: "Revisar la nómina.", evidence: ["Nómina: 15 334,70 USD"] },
        { text: "Revisar el alquiler.", evidence: ["Alquiler: 3 545,10 USD"] },
      ],
    };
    await act(async () => root?.render(
      <ResultAnalysisView analysis={withRecommendations} />,
    ));
    const recommendationTab = tabs().find((tab) => tab.textContent?.startsWith("Recomendaciones"));
    await act(async () => recommendationTab?.click());
    const findings = Array.from(container.querySelectorAll("[data-testid=analysis-finding]"));
    expect(findings[0].textContent).toContain("1");
    expect(findings[0].textContent).toContain("Revisar la nómina.");
    const cells = Array.from(findings[0].querySelectorAll("dt"))
      .map((cell) => cell.textContent ?? "");
    expect(cells).toContain("Nómina:");
    expect(findings[0].querySelector("dd")?.textContent).toBe("15 334,70 USD");
    expect(findings[1].textContent).toContain("2");
  });

  it("stacks on phones and only splits the findings from the md breakpoint", async () => {
    await act(async () => root?.render(
      <ResultAnalysisView analysis={longAnalysis} result={kpiReport} />,
    ));
    expect(tablist()?.className).toContain("overflow-x-auto");
    expect(panel()?.querySelector("ul")?.className).toContain("grid-cols-1");
    expect(panel()?.querySelector("ul")?.className).toContain("md:grid-cols-2");
    const strip = container.querySelector("[data-testid=analysis-kpis] ul");
    expect(strip?.className).toContain("grid-cols-1");
    expect(strip?.className).toContain("lg:grid-cols-4");
  });

  it("sets the reading text a step larger and keeps the secondary blocks compact", async () => {
    await act(async () => root?.render(
      <ResultAnalysisView analysis={longAnalysis} result={kpiReport} />,
    ));
    const summaryText = container.querySelector("[data-testid=analysis-summary] > p");
    expect(summaryText?.className).toContain("text-base");
    expect(summaryText?.className).toContain("sm:text-lg");

    const finding = container.querySelector("[data-testid=analysis-finding]");
    const body = finding?.querySelector("p");
    expect(body?.className).toContain("text-base");
    expect(body?.className).toContain("leading-relaxed");

    // Evidence stays one step under the claim it supports.
    const evidence = finding?.querySelector("ul");
    expect(evidence?.className).toContain("text-sm");
    expect(evidence?.className).not.toContain("text-xs");

    const heading = panel()?.querySelector("h3");
    expect(heading?.className).toContain("text-base");

    // Limitations and follow-up questions are the long tail: smaller than the findings.
    expect(container.querySelector("[data-testid=analysis-limitations] ul")?.className)
      .toContain("text-sm");
    expect(container.querySelector("[data-testid=analysis-follow-up] li")?.className)
      .toContain("text-sm");
  });

  it("renders every evidence fact as its own labelled row", async () => {
    const messy = {
      ...analysis,
      observations: [{
        text: "Las ventas netas caen -6.05524689286487 % y el ticket sube.",
        evidence: [
          "Ventas netas: 1313337.85 USD",
          "Marca: *BIOLOGICOS FORTE — Ventas netas: 207210.72 — Unidades: 1046",
        ],
      }],
    };
    await act(async () => root?.render(<ResultAnalysisView analysis={messy} />));

    const rows = Array.from(container.querySelectorAll("[data-testid=analysis-finding] ul > li"));
    expect(rows.length).toBe(2);
    for (const row of rows) expect(row.querySelector("dl")).not.toBeNull();

    // The chained entry became three rows, each label bound to its figure.
    const labels = Array.from(rows[1].querySelectorAll("dt")).map((node) => node.textContent);
    expect(labels).toEqual(["Marca:", "Ventas netas:", "Unidades:"]);
    const values = Array.from(rows[1].querySelectorAll("dd")).map((node) => node.textContent);
    expect(values).toEqual(["*BIOLOGICOS FORTE", "207.210,72", "1.046"]);

    // Spanish separators everywhere, in the claim as well as the evidence.
    expect(container.textContent).toContain("1.313.337,85 USD");
    expect(container.textContent).toContain("-6,06 %");
    expect(container.textContent).not.toContain("1313337.85");
    expect(container.textContent).not.toContain("-6.05524689286487");
  });

  it("wraps long catalogue names instead of truncating them", async () => {
    const long = {
      ...analysis,
      observations: [{
        text: "Un producto concentra el valor.",
        evidence: ["Producto: PROVIDEAN CLOSTRIDIAL 10P 120 ML X 60 DOSIS — Ventas netas: 31697.71"],
      }],
    };
    await act(async () => root?.render(<ResultAnalysisView analysis={long} />));
    const cells = Array.from(container.querySelectorAll("[data-testid=analysis-finding] dd"));
    expect(cells[0].className).toContain("break-words");
    expect(cells[0].textContent).toBe("PROVIDEAN CLOSTRIDIAL 10P 120 ML X 60 DOSIS");
    expect(cells[1].textContent).toBe("31.697,71");
  });

  it("shows a readable label instead of the provider's internal key", async () => {
    const leaked = {
      ...analysis,
      observations: [{
        text: "El valor visible no coincide con el texto del KPI.",
        evidence: ["Ventas netas — value_text: 1.3 USD", "period_label: este mes"],
      }],
    };
    await act(async () => root?.render(<ResultAnalysisView analysis={leaked} />));
    const labels = Array.from(container.querySelectorAll("[data-testid=analysis-finding] dt"))
      .map((node) => node.textContent);
    expect(labels).toContain("Texto del valor:");
    expect(labels).toContain("Período:");
    expect(container.textContent).not.toContain("value_text");
    expect(container.textContent).not.toContain("period_label");
  });

  it("copies the analysis with the same Spanish figures a person reads", async () => {
    const messy = {
      ...analysis,
      observations: [{
        text: "Las ventas netas caen -6.05524689286487 %.",
        evidence: ["Ventas netas: 1313337.85 USD"],
      }],
    };
    await act(async () => root?.render(<ResultAnalysisView analysis={messy} />));
    const copy = container.querySelector("[data-testid=result-analysis] button:not([role=tab])");
    const write = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(window, "isSecureContext", { value: true, configurable: true });
    Object.assign(navigator, { clipboard: { writeText: write } });
    await act(async () => copy?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    const copied = write.mock.calls.at(-1)?.[0] ?? "";
    expect(copied).toContain("1.313.337,85 USD");
    expect(copied).toContain("-6,06 %");
  });

  it("paints with theme tokens only, so both themes stay readable", async () => {
    await act(async () => root?.render(
      <ResultAnalysisView analysis={longAnalysis} result={kpiReport} />,
    ));
    const raw = /(?<![\w-])(?:[a-z-]+:)*(?:bg|text|border|ring|divide|fill|stroke)-(?:white|black|slate|gray|zinc|neutral|stone|rose|red|emerald|green|amber|yellow|orange|blue|sky|indigo|violet|purple|pink|teal|cyan|lime)(?:-\d{2,3})?(?:\/\d+)?(?![\w-])/;
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_ELEMENT);
    const offenders: string[] = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const classes = (node as Element).getAttribute("class") ?? "";
      if (raw.test(classes)) offenders.push(classes);
    }
    expect(offenders).toEqual([]);
  });
});
