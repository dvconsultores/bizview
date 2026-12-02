import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { KpiItem, ReportDefinition, TextSize } from "../../src/api/types";
import { KpiCard } from "../../src/components/report/KpiCard";
import { ReportArea } from "../../src/components/report/ReportArea";
import { ReportParamsPanel } from "../../src/components/report/ReportParamsPanel";
import { defaultSelection } from "../../src/lib/reportQuery";
import { resolveTextSize, DEFAULT_TEXT_SIZE } from "../../src/lib/textSize";
import { BUILTIN_THEMES } from "../../src/theme/themes";

// Feature 065: the dashboard text size is three steps applied by `data-text-size`, resolved
// installation → report → viewer, and chosen per viewer in Parámetros.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const mounted: { root: Root; node: HTMLDivElement }[] = [];

beforeEach(() => {
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = ResizeObserverStub;
});

afterEach(async () => {
  for (const entry of mounted.splice(0)) {
    await act(async () => {
      entry.root.unmount();
    });
    entry.node.remove();
  }
});

function mount(node: ReactNode): HTMLDivElement {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  mounted.push({ root, node: host });
  act(() => {
    root.render(node);
  });
  return host;
}

describe("resolveTextSize", () => {
  it("resolves installation → report → viewer, with grande as the product default", () => {
    expect(resolveTextSize(null, undefined, undefined)).toBe(DEFAULT_TEXT_SIZE);
    expect(resolveTextSize(undefined, "normal", "muy_grande")).toBe("normal");
    expect(resolveTextSize(null, "normal", "muy_grande")).toBe("normal");
    expect(resolveTextSize(null, undefined, "normal")).toBe("normal");
    expect(resolveTextSize("muy_grande", "normal", "normal")).toBe("muy_grande");
  });
});

describe("ReportArea", () => {
  it("carries the resolved step as one attribute for every card inside", () => {
    const host = mount(
      <ReportArea theme={BUILTIN_THEMES.impacto} mode="light" textSize="muy_grande">
        <p>contenido</p>
      </ReportArea>,
    );
    expect(host.querySelector("[data-text-size]")?.getAttribute("data-text-size"))
      .toBe("muy_grande");
  });
});

const kpi: KpiItem = {
  metric: "net_sales",
  label: "Ventas netas",
  format: "currency",
  better: "higher",
  value: 1200,
  previous: 900,
  change: { pct: 33.3, new: false },
};

describe("KpiCard typography", () => {
  it("reads the label and the comparison row from the step tokens", () => {
    const host = mount(
      <KpiCard item={kpi} currency="USD" compared />,
    );
    const label = host.querySelector(".kpi-label");
    expect(label).not.toBeNull();
    expect(label?.textContent).toContain("Ventas netas");
    const row = host.querySelector(".kpi-compare");
    expect(row).not.toBeNull();
    expect(row?.textContent).toContain("antes");
    const previous = [...(row?.querySelectorAll("span") ?? [])]
      .find((node) => (node.textContent ?? "").includes("antes"));
    expect(previous?.className).toContain("text-ink");
    expect(previous?.className).toContain("tabular-nums");
  });
});

const def: ReportDefinition = {
  id: "ventas",
  title: "Ventas",
  description: "Resumen",
  icon: null,
  currency: "USD",
  metrics: {
    net_sales: { label: "Ventas netas", format: "currency", better: "higher" },
  },
  dimensions: {},
  periods: { default: "mtd", allowed: ["mtd"] },
  compare: { default: "none", allowed: ["none"] },
  filters: [],
  pdf: false,
};

describe("Parámetros text size", () => {
  it("offers Predeterminado and the three steps, and reports the choice", () => {
    const onChange = vi.fn();
    const host = mount(
      <ReportParamsPanel
        def={def}
        applied={defaultSelection(def)}
        onApply={() => undefined}
        loadOptions={async () => ({ items: [], truncated: false })}
        textSize={{ value: null, resolved: "grande", onChange }}
      />,
    );
    const buttons = [...host.querySelectorAll("[data-testid=text-size-chips] button")]
      .map((button) => button.textContent?.trim());
    expect(buttons).toEqual(["Predeterminado", "Normal", "Grande", "Muy grande"]);
    const large = [...host.querySelectorAll("[data-testid=text-size-chips] button")]
      .find((button) => button.textContent?.trim() === "Muy grande");
    act(() => {
      large?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(onChange).toHaveBeenCalledWith("muy_grande" as TextSize);
  });

  it("marks the viewer's own step as pressed", () => {
    const host = mount(
      <ReportParamsPanel
        def={def}
        applied={defaultSelection(def)}
        onApply={() => undefined}
        loadOptions={async () => ({ items: [], truncated: false })}
        textSize={{ value: "normal", resolved: "normal", onChange: () => undefined }}
      />,
    );
    const normal = [...host.querySelectorAll("[data-testid=text-size-chips] button")]
      .find((button) => button.textContent?.trim() === "Normal");
    expect(normal?.getAttribute("aria-pressed")).toBe("true");
  });
});
