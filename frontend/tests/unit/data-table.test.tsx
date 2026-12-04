import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReportDefinition, ReportView } from "../../src/api/types";
import { CardDataTable } from "../../src/components/report/CardDataTable";
import { csvColumn, csvRow, searchSubtotal, viewDataTable } from "../../src/lib/dataTable";
import { t } from "../../src/i18n/es";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const def: ReportDefinition = {
  id: "ventas", title: "Ventas", description: "", icon: null, currency: "USD",
  metrics: {
    net_sales: { label: "Ventas netas", format: "currency", better: "higher", additive: true },
    units: { label: "Unidades", format: "integer", better: "higher", additive: true },
    ticket: { label: "Ticket promedio", format: "currency", better: "higher", additive: false },
  },
  dimensions: { product: { label: "Producto" } },
  periods: { default: "mtd", allowed: ["mtd"] },
  compare: { default: "previous_period", allowed: ["none", "previous_period"] },
  filters: [], pdf: true,
};

const ranking: ReportView = {
  type: "ranking", id: "productos", metric: "net_sales", dimension: "product",
  title: "Ventas por producto", label: "Ventas netas", dimension_label: "Producto",
  format: "currency", summary: "",
  total: { net_sales: 100 },
  previous_total: { net_sales: 60 },
  items: [
    { key: "Alimento", value: 40, share: 40, previous: 20, change: { pct: 100, new: false } },
    { key: "Vacuna", value: 25, share: 25, previous: null, change: null },
  ],
};

/** Feature 067: a ranking with a second metric — the donut of the production report binds to it. */
const twoMetrics: ReportView = {
  type: "ranking", id: "marcas", metric: "units", dimension: "product",
  title: "Marcas por unidades", label: "Unidades", dimension_label: "Marca",
  format: "integer", summary: "",
  secondary: "net_sales", secondary_label: "Ventas netas", secondary_format: "currency",
  total: { units: 1000, net_sales: 4000 },
  items: [
    { key: "Marca A", value: 300, share: 30, secondary_value: 1200, secondary_share: 30, previous: null, change: null },
    { key: "Marca B", value: 700, share: 70, secondary_value: 2800, secondary_share: 70, previous: null, change: null },
  ],
};

const table: ReportView = {
  type: "table", id: "detalle", title: "Detalle", summary: "",
  total: { net_sales: 10, orders: 2 },
  columns: [
    { id: "product", label: "Producto", kind: "dimension" },
    { id: "net_sales", label: "Ventas netas", kind: "metric", format: "currency", additive: true },
    { id: "orders", label: "Pedidos", kind: "metric", format: "integer", additive: true },
  ],
  rows: [{ product: "Alimento", net_sales: 10, orders: 2 }],
};

/** Feature 067: a formula metric has no share column; its own total is recomputed by the engine. */
const withFormula: ReportView = {
  type: "table", id: "detalle", title: "Detalle", summary: "",
  total: { net_sales: 10, ticket: 5 },
  columns: [
    { id: "product", label: "Producto", kind: "dimension" },
    { id: "net_sales", label: "Ventas netas", kind: "metric", format: "currency", additive: true },
    { id: "ticket", label: "Ticket promedio", kind: "metric", format: "currency", additive: false },
  ],
  rows: [{ product: "Alimento", net_sales: 10, ticket: 5 }],
};

const trend: ReportView = {
  type: "trend", id: "tendencia", metric: "net_sales", label: "Ventas netas",
  format: "currency", grain: "month", summary: "",
  total: { net_sales: 10 },
  points: [{ bucket: "2026-09-01", value: 10, previous: 8 }],
};

describe("viewDataTable (feature 064)", () => {
  it("puts each share right after its metric, then the comparison columns (067)", () => {
    const model = viewDataTable(ranking, { def })!;
    expect(model.title).toBe("Ventas por producto");
    expect(model.columns.map((column) => column.label)).toEqual([
      "Producto", "Ventas netas", "% Ventas netas",
      t.reportParams.display.previousPeriodColumn, t.reportParams.display.changeColumn,
    ]);
    expect(model.rows.map((row) => row.values[0])).toEqual(["Alimento", "Vacuna"]);
    expect(model.rows[0].value).toBe("Alimento");
  });

  it("honours the component's column order and titles a table", () => {
    const model = viewDataTable(table, { def, component: { id: "t", type: "table", view: "detalle", columns: ["orders", "product"], title: "Detalle de pedidos" } })!;
    expect(model.title).toBe("Detalle de pedidos");
    // Feature 067: a table's dialog carries shares by default, right after each additive metric.
    expect(model.columns.map((column) => column.id)).toEqual(["orders", "__share_orders", "product"]);
    expect(model.rows[0].values).toEqual([2, 100, "Alimento"]);
  });

  it("writes one row per trend bucket and keeps the previous series", () => {
    const model = viewDataTable(trend, { def })!;
    expect(model.columns.map((column) => column.id)).toEqual(["bucket", "net_sales", "previous"]);
    expect(model.rows[0].values).toEqual(["2026-09-01", 10, 8]);
  });

  it("never uses a component id as the title", () => {
    const model = viewDataTable({ ...ranking, title: undefined, label: "Ventas netas" }, {
      def, component: { id: "productos", type: "bar", view: "productos" },
    })!;
    expect(model.title).not.toBe("productos");
  });
});

describe("shares and totals in the table dialog (feature 067)", () => {
  it("shows one value and one share per additive metric, in the view's order", () => {
    const model = viewDataTable(twoMetrics, { def })!;
    expect(model.columns.map((column) => column.label)).toEqual([
      "Marca", "Unidades", "% Unidades", "Ventas netas", "% Ventas netas",
    ]);
    expect(model.rows[0].values).toEqual(["Marca A", 300, 30, 1200, 30]);
  });

  it("computes a share against the payload's grand total, never against the listed rows", () => {
    const model = viewDataTable({
      ...twoMetrics,
      // A share the payload did not compute: the row still divides by `total`, not by 1000/2.
      items: [
        { ...twoMetrics.items[0], share: null, secondary_share: null },
        twoMetrics.items[1],
      ],
    }, { def })!;
    expect(model.rows[0].values[2]).toBe(30);
    expect(model.rows[0].values[4]).toBe(30);
  });

  it("pins a totals row with the grand totals and 100 % in every share column", () => {
    const model = viewDataTable(twoMetrics, { def })!;
    expect(model.totals?.values).toEqual([t.reportParams.dataTable.total, 1000, 100, 4000, 100]);
    // The totals row is not part of the sortable rows.
    expect(model.rows.some((row) => row.id === "totals")).toBe(false);
  });

  it("follows the cross-filtered payload (shares and totals come from it)", () => {
    const filtered = viewDataTable({
      ...twoMetrics,
      total: { units: 500, net_sales: 2000 },
      items: [{ ...twoMetrics.items[0], share: 60, secondary_share: 60 }, twoMetrics.items[1]],
    }, { def })!;
    // The engine recomputes the share against the filtered total; the dialog prints what it sent.
    expect(filtered.rows[0].values[2]).toBe(60);
    expect(filtered.totals?.values).toEqual([t.reportParams.dataTable.total, 500, 100, 2000, 100]);
  });

  it("carries the selection's row count for the truncation caption", () => {
    const model = viewDataTable({ ...ranking, truncated: true, row_count: 143 }, { def })!;
    expect(model.truncated).toBe(true);
    expect(model.selectionRows).toBe(143);
  });

  it("gives a formula metric no share column and its recomputed total", () => {
    const model = viewDataTable(withFormula, { def })!;
    expect(model.columns.map((column) => column.label)).toEqual([
      "Producto", "Ventas netas", "% Ventas netas", "Ticket promedio",
    ]);
    expect(model.totals?.values).toEqual([t.reportParams.dataTable.total, 10, 100, 5]);
  });

  it("can be turned off by the report switch and keeps the totals row", () => {
    const model = viewDataTable(twoMetrics, {
      def: { ...def, interactions: { data_table_shares: false } },
    })!;
    expect(model.columns.map((column) => column.label)).toEqual([
      "Marca", "Unidades", "Ventas netas",
    ]);
    expect(model.totals?.values).toEqual([t.reportParams.dataTable.total, 1000, 4000]);
  });

  it("turns the dialog's shares off when the table component declares shares: false", () => {
    const model = viewDataTable(table, {
      def, component: { id: "t", type: "table", view: "detalle", shares: false },
    })!;
    expect(model.columns.map((column) => column.id)).toEqual(["product", "net_sales", "orders"]);
  });

  it("adds the trend's totals row only for an additive metric", () => {
    const additive = viewDataTable(trend, { def })!;
    expect(additive.totals?.values).toEqual([t.reportParams.dataTable.total, 10, null]);
    const formula: ReportView = { ...trend, metric: "ticket", total: undefined };
    expect(viewDataTable(formula, { def })!.totals).toBeUndefined();
  });
});

describe("search subtotal and CSV contract (feature 067)", () => {
  it("sums the matched rows and divides by the grand total", () => {
    const model = viewDataTable(twoMetrics, { def })!;
    const subtotal = searchSubtotal(model, [model.rows[0]]);
    expect(subtotal?.values).toEqual([t.reportParams.dataTable.subtotalSearch, 300, 30, 1200, 30]);
  });

  it("exports shares as fractions under pct_<metric> and the totals row last", () => {
    const model = viewDataTable(twoMetrics, { def })!;
    expect(model.columns.map(csvColumn).map((column) => column.id)).toEqual([
      "key", "units", "pct_units", "net_sales", "pct_net_sales",
    ]);
    expect(csvRow(model, model.rows[0])).toEqual({
      key: "Marca A", units: 300, pct_units: 0.3, net_sales: 1200, pct_net_sales: 0.3,
    });
    expect(csvRow(model, model.totals!)).toMatchObject({ pct_units: 1, pct_net_sales: 1 });
  });
});

let container: HTMLDivElement;
const mounted: { root: Root; node: HTMLDivElement }[] = [];

beforeEach(() => {
  navigator.clipboard = { writeText: vi.fn().mockResolvedValue(undefined) } as unknown as Clipboard;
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

describe("CardDataTable", () => {
  it("searches accent-insensitively and copies the filtered TSV", async () => {
    mount(<CardDataTable view={ranking} options={{ def }} currency="USD" />);
    const search = container.querySelector("input[type=search]") as HTMLInputElement;
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      setter.call(search, "vacuna");
      search.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(container.textContent).toContain(t.reportParams.dataTable.rows(1));
    const copy = Array.from(container.querySelectorAll("button"))
      .find((button) => button.textContent?.includes(t.reportParams.dataTable.copy))!;
    await act(async () => copy.click());
    const [text] = (navigator.clipboard.writeText as unknown as { mock: { calls: string[][] } }).mock.calls[0];
    expect(text.replace(/\u00a0/g, " ")).toBe(
      "Producto\tVentas netas\t% Ventas netas\tPeríodo anterior\tVariación (%)\n"
        + "Vacuna\t25,00 USD\t25 %\t—\t—\n"
        + "Total\t100,00 USD\t100 %\t—\t—",
    );
  });

  it("puts the search on its own row and the count + export actions on a 3-column row", () => {
    // Convergence of 064 (owner, 2026-12-04): on a phone the field shared one row with the count
    // and two icons — four squeezed columns. One column for the search, three for the rest.
    mount(<CardDataTable view={ranking} options={{ def }} currency="USD" />);
    const toolbar = container.querySelector("[data-table-toolbar]");
    expect(toolbar).not.toBeNull();
    // Phone: a 3-column grid; from 640 px: one flex row again.
    const tokens = new Set(toolbar!.className.split(/\s+/));
    expect(tokens.has("grid-cols-3")).toBe(true);
    expect(tokens.has("sm:flex")).toBe(true);
    expect(tokens.has("sm:flex-nowrap")).toBe(true);
    // No unscoped flex row survives: that would put the four controls back on one line.
    expect(tokens.has("flex")).toBe(false);
    expect(tokens.has("flex-nowrap")).toBe(false);
    // The field takes the whole first row.
    const field = toolbar!.querySelector('input[type="search"]')!.parentElement!;
    expect(field.className).toContain("col-span-3");
    // The second row has exactly three cells: count, copy, download.
    expect(toolbar!.querySelector("[data-card-data-count]")?.textContent).toBe(
      t.reportParams.dataTable.rows(2));
    const actions = [...toolbar!.querySelectorAll("button")];
    expect(actions).toHaveLength(2);
    // Three cells share that second row: count, copy, download. The copy announcement is sr-only,
    // so it is out of the grid flow and does not become a fourth column.
    const status = toolbar!.querySelector('[role="status"]') as HTMLElement;
    expect(status.className).toContain("sr-only");
    for (const action of actions) expect(action.getAttribute("aria-label")).toBeTruthy();
  });

  it("keeps the totals row on screen and adds a subtotal for a search", () => {
    mount(<CardDataTable view={twoMetrics} options={{ def }} currency="USD" />);
    const totals = container.querySelector("[data-card-data-totals]");
    expect(totals).not.toBeNull();
    expect(container.querySelector("[data-card-data-subtotal]")).toBeNull();
    const search = container.querySelector("input[type=search]") as HTMLInputElement;
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      setter.call(search, "marca a");
      search.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const subtotal = container.querySelector("[data-card-data-subtotal]");
    expect(subtotal?.textContent).toContain(t.reportParams.dataTable.subtotalSearch);
    expect(subtotal?.textContent).toContain("30 %");
    expect(container.querySelector("[data-card-data-totals]")).not.toBeNull();
  });

  it("sorts by a share column without moving the totals row", () => {
    mount(<CardDataTable view={twoMetrics} options={{ def }} currency="USD" />);
    const header = Array.from(container.querySelectorAll("th button"))
      .find((button) => button.textContent?.includes("% Unidades"))!;
    act(() => header.click());
    const firstRow = container.querySelector("tbody tr");
    expect(firstRow?.textContent).toContain("Marca A");
    act(() => header.click());
    expect(container.querySelector("tbody tr")?.textContent).toContain("Marca B");
    expect(container.querySelector("[data-card-data-totals]")?.textContent).toContain("1.000");
  });

  it("hides copy and CSV without losing the totals row", () => {
    mount(<CardDataTable view={ranking} options={{ def }} currency="USD" hideExport />);
    const labels = Array.from(container.querySelectorAll("button")).map((button) => button.textContent ?? "");
    expect(labels.some((text) => text.includes(t.reportParams.dataTable.copy))).toBe(false);
    expect(labels.some((text) => text.includes(t.reportParams.downloadCsv))).toBe(false);
    expect(container.querySelector("[data-card-data-totals]")).not.toBeNull();
  });
});
