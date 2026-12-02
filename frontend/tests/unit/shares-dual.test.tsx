import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ColorRole, ReportView } from "../../src/api/types";
import { topSlices, PieChart } from "../../src/components/report/charts/PieChart";
import { DataTable } from "../../src/components/report/DataTable";
import type { ChartFrame } from "../../src/components/report/charts/series";
import { t } from "../../src/i18n/es";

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

  it("hides the negative categories from the legend and names them in the caption", () => {
    const onViewNegatives = vi.fn();
    const host = mount(
      <PieChart
        frame={{ ...frame, total: 100 }}
        categories={categories(3)}
        values={[60, 30, -10]}
        roles={roles}
        topN={6}
        otherLabel="Otros"
        donut
        format="currency"
        emptyText="Sin datos"
        onViewNegatives={onViewNegatives}
      />,
    );
    const text = host.textContent ?? "";
    // Feature 067: negative/zero categories are neither drawn nor listed; the legend is the
    // slices plus «Otros» and nothing else.
    expect(text).not.toContain("Categoría 2");
    const caption = host.querySelector("[data-negative-caption]") as HTMLButtonElement;
    expect(caption).not.toBeNull();
    expect(caption.textContent).toContain("Incluye devoluciones netas por");
    expect(caption.textContent).toContain("10,00");
    expect(caption.textContent).toContain("ver la tabla");
    act(() => caption.click());
    expect(onViewNegatives).toHaveBeenCalledTimes(1);
  });

  it("draws no negative rows when the ring has nothing to draw", () => {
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
    expect(text).not.toContain("Categoría 0");
    expect(text).not.toContain("Categoría 1");
    // The one line that names the net figure lives in the caption, not the legend.
    expect(host.textContent).toContain("Incluye devoluciones netas por");
  });

  it("lists at most five negatives plus «y N más» with negatives: list", () => {
    const values = [60, 30, ...[-1, -2, -3, -4, -5, -6, -7]];
    const total = values.reduce((sum, value) => sum + value, 0);
    const host = mount(
      <PieChart
        frame={{ ...frame, total }}
        categories={categories(values.length)}
        values={values}
        roles={roles}
        topN={6}
        otherLabel="Otros"
        donut
        format="currency"
        emptyText="Sin datos"
        negatives="list"
      />,
    );
    const listed = Array.from(host.querySelectorAll("ul li")).filter(
      (item) => (item.textContent ?? "").includes("Categoría"));
    expect(listed.length).toBe(2 + 5);         // two positive slices and five negatives
    expect(host.textContent).toContain(t.layout.moreCategories(2));
    expect(host.querySelector("[data-negative-caption]")).toBeNull();
  });

  it("keeps the legend at top_n + 1 lines for a 300-row view with 40 negatives", () => {
    const positives = Array.from({ length: 260 }, (_, index) => 260 - index);
    const negatives = Array.from({ length: 40 }, (_, index) => -(index + 1));
    const values = [...positives, ...negatives];
    const total = values.reduce((sum, value) => sum + value, 0);
    const host = mount(
      <PieChart
        frame={{ ...frame, total }}
        categories={categories(300)}
        values={values}
        roles={roles}
        topN={10}
        otherLabel="Otros"
        donut
        format="currency"
        emptyText="Sin datos"
      />,
    );
    // Ten slices and «Otros»: no negative category, no extra line.
    expect(host.querySelectorAll("ul li").length).toBe(11);
    expect(host.textContent).not.toContain("Categoría 260");
    expect(host.textContent).toContain("Incluye devoluciones netas por");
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
