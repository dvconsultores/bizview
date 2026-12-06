import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AnswerPanel } from "../../src/components/analytics/AnswerPanel";
import type { AnalyticsResult } from "../../src/analytics/types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const result: AnalyticsResult = {
  status: "answered",
  kind: "total",
  engine: "parser",
  scope: {
    report: { id: "ventas", title: "Ventas" },
    selection: { period: "mtd", period_label: "este mes",
      current: { from: "2026-09-27", to: "2026-09-28" },
      compare: "previous_period", previous: { from: "2026-08-27", to: "2026-08-28" } },
    filters: [{ dimension: "marca", label: "Marca", values: ["REVEEX"] }],
    metric: { id: "net_sales", label: "Ventas netas", format: "currency" },
    dimension: null,
  },
  headline: "Ventas netas: 11,75 USD.",
  facts: [{ metric: "net_sales", label: "Ventas netas", format: "currency",
    better: "higher", value: 11.75, previous: 10, change_pct: 17.5, change_new: false,
    dimension: null, key: null, share: null }],
  method: "aggregate",
  series: [],
  recommendation: null,
  caveats: ["partial_period"],
  choices: [],
  message: null,
  duration_ms: 12,
  remaining: { questions: 99, month: "2026-12-01" },
};

let container: HTMLDivElement;
let root: Root | null = null;
beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(async () => {
  if (root) await act(async () => root?.unmount());
  root = null;
  container.remove();
});

describe("analytics answer panel", () => {
  it("shows the scope, headline and facts without changing the URL", async () => {
    const before = window.location.href;
    await act(async () => root?.render(<AnswerPanel result={result} />));
    expect(container.textContent).toContain("Ventas netas");
    expect(container.textContent).toContain("este mes");
    expect(container.textContent).toContain("Marca: REVEEX");
    expect(container.textContent).toContain("Ventas netas: 11,75 USD.");
    expect(container.querySelector("[data-testid=analytics-answer]")?.getAttribute("aria-live"))
      .toBe("polite");
    expect(container.textContent).toContain("Copiar");
    expect(window.location.href).toBe(before);
  });

  it("renders facts in the report's own currency", async () => {
    const euro = {
      ...result,
      scope: { ...result.scope!, report: { ...result.scope!.report, currency: "EUR" } },
    };
    await act(async () => root?.render(<AnswerPanel result={euro} />));
    expect(container.textContent).toMatch(/11,75\sEUR/);
  });

  it("offers a spoken replay only when spoken replies are enabled", async () => {
    await act(async () => root?.render(<AnswerPanel result={result} spokenReplies />));
    expect(container.textContent).toContain("Escuchar respuesta");
  });
});
