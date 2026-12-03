import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ReportView } from "../../src/api/types";
import { PieChart } from "../../src/components/report/charts/PieChart";
import { KpiCard } from "../../src/components/report/KpiCard";
import { DataTable } from "../../src/components/report/DataTable";
import { RankingTable } from "../../src/components/report/RankingTable";

/**
 * Feature 068 — the DOM contract the no-overlap helper relies on: a `[data-card]` wrapper and
 * `header|figure|legend|caption` parts. The real geometry is measured by the Playwright suite;
 * jsdom only proves the marks are there and are not nested inside each other.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

let container: HTMLDivElement;
const mounted: { root: Root; node: HTMLDivElement }[] = [];

beforeEach(() => {
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = ResizeObserverStub;
});

afterEach(async () => {
  for (const entry of mounted.splice(0)) {
    await act(async () => entry.root.unmount());
    entry.node.remove();
  }
});

function mount(node: ReactNode): HTMLDivElement {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  mounted.push({ root, node: host });
  act(() => root.render(node));
  container = host;
  return host;
}

function part(name: string): HTMLElement {
  return container.querySelector<HTMLElement>(`[data-part="${name}"]`)!;
}

const donut: ReportView = {
  type: "donut",
  id: "por_marca",
  title: "Marcas por monto",
  metric: "monto",
  category: "marca",
  format: "currency",
  summary: "Marcas por monto: máximo BIOLOGICOS FORTE.",
  total: { monto: 100 },
  categories: [],
  values: [],
  items: [],
};

const ranking: ReportView = {
  type: "ranking",
  id: "marca_monto",
  metric: "monto",
  dimension: "marca",
  title: "Marcas por monto",
  label: "Monto",
  dimension_label: "Marca",
  format: "currency",
  summary: "Marcas por monto.",
  total: { monto: 100 },
  items: [
    { key: "BIOLOGICOS FORTE", filter: "BIOLOGICOS FORTE", value: 60, share: 60, previous: 50, change: null },
    { key: "BIOX Y ADAMS", filter: "BIOX Y ADAMS", value: 40, share: 40, previous: 30, change: null },
  ],
};

const table: ReportView = {
  type: "table",
  id: "detalle",
  title: "Detalle",
  summary: "Detalle de ventas.",
  columns: [
    { id: "producto", label: "Producto", kind: "dimension" },
    { id: "monto", label: "Monto", kind: "metric", format: "currency" },
  ],
  rows: [{ producto: "BIOLOGICOS FORTE", monto: 1370.52 }],
  total: { monto: 1370.52 },
};

function frame(title: string) {
  return { title, summary: `${title}.`, showSummary: true, currency: "USD", total: 100 };
}

describe("card part contract (feature 068)", () => {
  it("marks a donut as header + figure + legend, with the legend outside the ring", () => {
    mount(
      <PieChart frame={frame("Marcas por monto")}
        categories={[
          { key: "a", label: "BIOLOGICOS FORTE", value: "BIOLOGICOS FORTE" },
          { key: "b", label: "BIOX Y ADAMS", value: "BIOX Y ADAMS" },
        ]}
        values={[60, 40]} roles={["primary", "series1"]} topN={6} otherLabel="Otras" donut
        format="currency" emptyText="Sin datos" />,
    );
    expect(container.querySelector("[data-card]")).not.toBeNull();
    expect(part("header")).not.toBeNull();
    expect(part("figure").tagName.toLowerCase()).toBe("svg");
    expect(part("legend").tagName.toLowerCase()).toBe("ul");
    expect(part("caption").tagName.toLowerCase()).toBe("figcaption");
    // The four parts are sibling regions, never nested one inside another.
    expect(part("figure").contains(part("legend"))).toBe(false);
    expect(part("header").contains(part("figure"))).toBe(false);
    // A card (not the dialog) is in flow below 640 px and only flexes/caps from 640 px up.
    const measured = part("figure").closest("div.flex-none") as HTMLElement;
    expect(measured).not.toBeNull();
    expect(measured.className).toContain("sm:max-h-[min(70vh,640px)]");
    expect(measured.style.maxHeight).toBe("");
  });

  it("marks a KPI as header + figure + caption", () => {
    mount(
      <KpiCard
        item={{ metric: "monto", label: "Monto", format: "currency", better: "higher",
                value: 1370.52, previous: 1200, change: { pct: 14.2, new: false } }}
        currency="USD" compared />,
    );
    expect(container.querySelector("[data-card]")).not.toBeNull();
    expect(part("header").textContent).toContain("Monto");
    expect(part("figure").getAttribute("data-kpi-value")).not.toBeNull();
    expect(part("figure").textContent).toContain("1.370,52");
    expect(part("caption").textContent).toContain("antes");
  });

  it("marks a ranking table as header + figure", () => {
    mount(<RankingTable view={ranking as never} currency="USD" compared better="higher" />);
    expect(container.querySelector("[data-card]")).not.toBeNull();
    expect(part("header")).not.toBeNull();
    expect(part("figure").tagName.toLowerCase()).toBe("ol");
  });

  it("marks a table card as header + figure", () => {
    mount(<DataTable view={table as never} currency="USD" />);
    expect(container.querySelector("[data-card]")).not.toBeNull();
    expect(part("header")).not.toBeNull();
    expect(part("figure").getAttribute("role")).toBe("region");
  });

  it("formats four-digit values inside the card", () => {
    mount(<RankingTable view={ranking as never} currency="USD" compared better="higher" />);
    expect(container.textContent!.replace(/\u00a0/g, " ")).toContain("60,00 USD");
  });
});
