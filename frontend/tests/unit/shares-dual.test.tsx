import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ColorRole, ReportView } from "../../src/api/types";
import { topSlices, PieChart } from "../../src/components/report/charts/PieChart";
import { DataTable } from "../../src/components/report/DataTable";
import type { ChartFrame } from "../../src/components/report/charts/series";

// Feature 065 — US1 and US2: shares over the grand total, exact «Otros», dual metrics and shares.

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
  container = host;
  return host;
}

const roles: ColorRole[] = ["series1", "series2", "series3", "series4", "series5"];
const frame: ChartFrame = {
  title: "Marcas",
  summary: "",
  showSummary: false,
  currency: "USD",
  total: 200,
};

function categories(count: number) {
  return Array.from({ length: count }, (_, i) => ({ key: `c${i}`, label: `Categoría ${i}` }));
}

describe("topSlices", () => {
  it("groups the exact remainder of 250 categories, not the rows limit left", () => {
    const values = Array.from({ length: 250 }, (_, i) => i + 1);
    const total = values.reduce((sum, value) => sum + value, 0);
    const { slices } = topSlices(categories(250), values, 10, "Otros", roles, { total });
    expect(slices).toHaveLength(11);
    const kept = values.slice(0, 10).reduce((sum, value) => sum + value, 0);
    expect(slices[slices.length - 1]).toMatchObject({ key: "__other__", value: total - kept });
    const shares = slices.reduce((sum, slice) => sum + (slice.value / total) * 100, 0);
    expect(shares).toBeCloseTo(100, 6);
  });

  it("draws no «Otros» when the top N are the whole selection", () => {
    const values = [40, 30, 20, 10];
    const { slices } = topSlices(categories(4), values, 10, "Otros", roles, { total: 100 });
    expect(slices.some((slice) => slice.key === "__other__")).toBe(false);
  });

  it("keeps negative categories out of the ring and returns them for the legend", () => {
    const { slices, negatives } = topSlices(
      categories(3), [40, -15, 25], 6, "Otros", roles, { total: 50 });
    expect(slices.map((slice) => slice.value)).toEqual([40, 25]);
    expect(negatives).toEqual([{ key: "c1", label: "Categoría 1", value: -15 }]);
  });
});

describe("PieChart", () => {
  it("prints percentages against the grand total and the exact «Otros»", () => {
    const host = mount(
      <PieChart
        frame={{ ...frame, total: 200 }}
        categories={categories(3)}
        values={[60, 40, 25]}
        roles={roles}
        topN={2}
        otherLabel="Otros"
        donut
        format="currency"
        emptyText="Sin datos"
      />,
    );
    const text = host.textContent ?? "";
    // 60/200 = 30 %; 40/200 = 20 %; «Otros» = 200 − 100 = 100 → 50 %.
    expect(text).toContain("30");
    expect(text).toContain("20");
    expect(text).toContain("Otros");
    expect(text).toContain("100,00");
  });

  it("still lists negative categories when the ring has nothing to draw", () => {
    const host = mount(
      <PieChart
        frame={{ ...frame, total: -30 }}
        categories={categories(2)}
        values={[-10, -20]}
        roles={roles}
        topN={6}
        otherLabel="Otros"
        donut={false}
        format="currency"
        emptyText="Sin datos"
      />,
    );
    const text = host.textContent ?? "";
    expect(text).toContain("Sin datos");
    expect(text).toContain("Categoría 0");
    expect(text).toContain("Categoría 1");
  });

  it("shows both metrics and both shares in the legend when a secondary exists", () => {
    const host = mount(
      <PieChart
        frame={{
          ...frame,
          total: 100,
          secondary: {
            id: "units", label: "Unidades", format: "integer",
            values: [30, 70], total: 100,
          },
        }}
        categories={categories(2)}
        values={[80, 20]}
        roles={roles}
        topN={6}
        otherLabel="Otros"
        donut={false}
        format="currency"
        emptyText="Sin datos"
      />,
    );
    const text = host.textContent ?? "";
    // The legend row shows `<primary> (<share>) · <secondary> (<share>)`.
    expect(text).toContain("30 (30 %)");
    expect(text).toContain("70 (70 %)");
  });
});

const table: Extract<ReportView, { type: "table" }> = {
  type: "table",
  title: "Detalle",
  summary: "",
  columns: [
    { id: "product", label: "Producto", kind: "dimension" },
    { id: "net_sales", label: "Ventas netas", kind: "metric", format: "currency", additive: true },
    { id: "ticket", label: "Ticket", kind: "metric", format: "currency", additive: false },
  ],
  rows: [
    { product: "B", net_sales: 30, ticket: 3 },
    { product: "A", net_sales: 70, ticket: 7 },
  ],
  total: { net_sales: 100, ticket: null },
  totals: { net_sales: 100 },
};

describe("DataTable shares", () => {
  it("adds a share column after each additive metric and totals 100 %", () => {
    const host = mount(
      <DataTable view={table} currency="USD" shares totals sort={{ by: "product", dir: "asc" }} />,
    );
    const headers = [...host.querySelectorAll("thead th")].map((th) => th.textContent ?? "");
    expect(headers.some((header) => header.includes("% de Ventas netas"))).toBe(true);
    expect(headers.some((header) => header.includes("% de Ticket"))).toBe(false);
    const rows = [...host.querySelectorAll("tbody tr")];
    expect(rows[0].textContent).toContain("A");
    expect(rows[0].textContent).toMatch(/70/);
    expect(host.querySelector("tfoot")?.textContent).toContain("100");
  });

  it("sorts by clicking a header, ascending then descending", () => {
    const host = mount(<DataTable view={table} currency="USD" shares />);
    const metric = [...host.querySelectorAll("thead th")]
      .find((th) => (th.textContent ?? "").includes("Ventas netas") && !(th.textContent ?? "").includes("%"));
    const button = metric?.querySelector("button");
    expect(button).toBeTruthy();
    act(() => {
      button?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(host.querySelector("tbody tr")?.textContent).toContain("30");
    act(() => {
      button?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(host.querySelector("tbody tr")?.textContent).toContain("70");
    expect(container).toBeDefined();
  });
});
