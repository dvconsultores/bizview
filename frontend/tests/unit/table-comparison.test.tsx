import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ReportDefinition, ReportTablePayload, ReportView,
} from "../../src/api/types";
import { api } from "../../src/api/client";
import { RemoteDataTable } from "../../src/components/report/RemoteDataTable";
import { CardDataTable } from "../../src/components/report/CardDataTable";
import { DataTable } from "../../src/components/report/DataTable";
import { csvColumn, csvRow, viewDataTable } from "../../src/lib/dataTable";
import { comparisonRangeLabel } from "../../src/lib/comparison";
import { readTableCompare, writeTableCompare } from "../../src/lib/tableCompare";
import { viewCsvTable } from "../../src/lib/csv";
import { t } from "../../src/i18n/es";

// Feature 072: the comparison period inside tables — union rows, four columns per metric,
// variation colours/«Nuevo», totals from each period and the phone layout.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const def: ReportDefinition = {
  id: "ventas", title: "Ventas", description: "", icon: null, currency: "USD",
  metrics: {
    units: { label: "Unidades", format: "integer", better: "higher", additive: true },
    amount: { label: "Monto", format: "currency", better: "higher", additive: true },
    ticket: { label: "Ticket", format: "currency", better: "higher", additive: false },
  },
  dimensions: { product: { label: "Producto" } },
  periods: { default: "custom", allowed: ["custom"] },
  compare: { default: "previous_period", allowed: ["none", "previous_period"] },
  filters: [], pdf: true,
};

const comparison = {
  mode: "previous_period" as const,
  previous: { from: "2026-10-01", to: "2026-10-31" },
};

const table: ReportView = {
  type: "table", id: "detalle", title: "Detalle", summary: "",
  comparison,
  comparison_available: comparison,
  total: { units: 30, amount: 300, ticket: 10 },
  previous_total: { units: 20, amount: 100, ticket: 5 },
  columns: [
    { id: "product", label: "Producto", kind: "dimension" },
    { id: "units", label: "Unidades", kind: "metric", format: "integer", additive: true },
    { id: "amount", label: "Monto", kind: "metric", format: "currency", additive: true },
    { id: "ticket", label: "Ticket", kind: "metric", format: "currency", additive: false },
  ],
  rows: [
    { product: "Alimento", units: 30, amount: 300, ticket: 10,
      __previous_units: 20, __previous_amount: 100, __previous_ticket: 5 },
    { product: "Vacuna", units: 0, amount: 0, ticket: 0,
      __previous_units: 5, __previous_amount: 25, __previous_ticket: 5 },
    { product: "Nuevo", units: 4, amount: 40, ticket: 10,
      __previous_units: 0, __previous_amount: 0, __previous_ticket: 0 },
  ],
};

describe("comparison labels", () => {
  it("uses the whole month when the comparison is one", () => {
    expect(comparisonRangeLabel(comparison.previous).toLowerCase()).toBe("oct 2026");
  });

  it("prints the days when the range is not a whole month", () => {
    const label = comparisonRangeLabel({ from: "2026-09-27", to: "2026-09-28" });
    expect(label).toContain("27");
    expect(label).toContain("28");
  });
});

describe("the switch is remembered per user and per report (feature 072)", () => {
  it("is on by default and keeps each reader's choice", () => {
    localStorage.clear();
    expect(readTableCompare(1, "ventas")).toBe(true);
    writeTableCompare(1, "ventas", false);
    expect(readTableCompare(1, "ventas")).toBe(false);
    expect(readTableCompare(1, "otro")).toBe(true);
    expect(readTableCompare(2, "ventas")).toBe(true);
  });
});

describe("the comparison table model (feature 072)", () => {
  it("puts previous, difference and variation after each metric, before its share", () => {
    const model = viewDataTable(table, { def })!;
    expect(model.columns.map((column) => column.label)).toEqual([
      "Producto",
      "Unidades", "Unidades (oct 2026)", "Δ", "Δ %", "% Unidades",
      "Monto", "Monto (oct 2026)", "Δ", "Δ %", "% Monto",
      "Ticket", "Ticket (oct 2026)", "Δ", "Δ %",
    ]);
    expect(model.metrics?.map((entry) => entry.id)).toEqual(["units", "amount", "ticket"]);
  });

  it("reads the synthetic payload keys and marks «Nuevo» from the change", () => {
    const model = viewDataTable(table, { def })!;
    const nuevo = model.rows.find((row) => row.values[0] === "Nuevo")!;
    expect(nuevo.values.slice(1, 5)).toEqual([4, 0, 4, null]);
    expect(nuevo.changes?.units).toEqual({ pct: null, new: true });
    const gone = model.rows.find((row) => row.values[0] === "Vacuna")!;
    expect(gone.values.slice(1, 5)).toEqual([0, 5, -5, -100]);
    expect(gone.changes?.units.new).toBe(false);
  });

  it("computes the totals' variation from the totals, never from the rows", () => {
    const model = viewDataTable(table, { def })!;
    const values = model.totals!.values;
    // Unidades: 30 current, 20 previous, Δ 10, Δ % 50, share 100.
    expect(values.slice(1, 6)).toEqual([30, 20, 10, 50, 100]);
    expect(model.totalsChanges?.units).toEqual({ pct: 50, new: false });
  });

  it("exports the comparison columns with the period in the header", () => {
    const model = viewDataTable(table, { def })!;
    expect(model.columns.map(csvColumn).map((column) => column.id)).toContain(
      "__previous_units");
    expect(csvRow(model, model.rows[0])).toMatchObject({
      units: 30, __previous_units: 20, __difference_units: 10, __variation_units: 50,
    });
    const exported = viewCsvTable(table)!;
    expect(exported.columns.map((column) => column.label)).toContain(
      t.reportParams.dataTable.previousMetric("Unidades", "oct 2026"));
  });
});

describe("the ranking dialog's comparison payload", () => {
  const ranking: ReportView = {
    type: "ranking", id: "productos", metric: "units", dimension: "product",
    title: "Productos", label: "Unidades", dimension_label: "Producto",
    format: "integer", summary: "",
    comparison,
    comparison_available: comparison,
    total: { units: 30, amount: 300 },
    previous_total: { units: 20, amount: 100 },
    secondary: "amount", secondary_label: "Monto", secondary_format: "currency",
    items: [
      { key: "P1", value: 30, share: 100, secondary_value: 300, secondary_share: 100,
        previous: 20, change: { pct: 50, new: false },
        previous_by_metric: { units: 20, amount: 100 } },
      { key: "P3", value: 0, share: 0, secondary_value: 0, secondary_share: 0,
        previous: 5, change: { pct: -100, new: false },
        previous_by_metric: { units: 5, amount: 25 } },
    ],
  };

  it("shows both metrics with their previous, difference and variation", () => {
    const model = viewDataTable(ranking, { def })!;
    expect(model.columns.map((column) => column.id)).toEqual([
      "key",
      "units", "__previous_units", "__difference_units", "__variation_units", "__share_units",
      "amount", "__previous_amount", "__difference_amount", "__variation_amount",
      "__share_amount",
    ]);
    const gone = model.rows[1];
    expect(gone.values).toEqual(["P3", 0, 5, -5, -100, 0, 0, 25, -25, -100, 0]);
    expect(model.totals?.changes?.units).toEqual({ pct: 50, new: false });
  });
});

// --- RemoteDataTable on a phone ---------------------------------------------------------------

function fakePayload(compare: boolean): ReportTablePayload {
  return {
    table: {
      type: "ranking", id: "productos", metric: "units", dimension: "product",
      title: "Productos", label: "Unidades", dimension_label: "Producto", format: "integer",
      secondary: "amount", secondary_label: "Monto", secondary_format: "currency",
      comparison: compare ? comparison : undefined,
      comparison_available: comparison,
      rows: [
        { key: "P1", value: 30, share: 100, secondary_value: 300, secondary_share: 100,
          previous: 20, change: { pct: 50, new: false },
          previous_by_metric: { units: 20, amount: 100 } },
        { key: "P3", value: 0, share: 0, secondary_value: 0, secondary_share: 0,
          previous: 5, change: { pct: -100, new: false },
          previous_by_metric: { units: 5, amount: 25 } },
      ] as unknown as ReportTablePayload["table"]["rows"],
      total: { units: 30, amount: 300 },
      previous_total: { units: 20, amount: 100 },
      row_count: 2, page: 1, size: 50, sort: "units", dir: "desc", q: "",
    },
  };
}

let container: HTMLDivElement;
const mounted: { root: Root; node: HTMLDivElement }[] = [];

beforeEach(() => {
  (window as unknown as { matchMedia: (q: string) => MediaQueryList }).matchMedia = ((query: string) => ({
    matches: query.includes("max-width: 639px"),
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as unknown as (q: string) => MediaQueryList;
  vi.spyOn(api, "get").mockImplementation(async (url: string) => {
    const compare = !url.includes("table_compare=0");
    return fakePayload(compare) as never;
  });
  navigator.clipboard = { writeText: vi.fn().mockResolvedValue(undefined) } as unknown as Clipboard;
});

afterEach(async () => {
  vi.restoreAllMocks();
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

async function settle(ms = 5) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}

const remote = {
  base: "/api/reports/ventas/data",
  query: "?period=custom&from=2026-11-01&to=2026-11-30&compare=previous_period",
  view: "productos",
  owner: "productos",
};

describe("RemoteDataTable on a 360 px screen (feature 072)", () => {
  it("shows the switch, one metric at a time and the sticky dimension", async () => {
    mount(
      <RemoteDataTable remote={remote} options={{ def }} currency="USD"
                       onTableCompareChange={() => undefined} />,
    );
    await settle();
    expect(container.querySelector("[data-table-compare-switch]")).not.toBeNull();
    expect(container.querySelector("[data-table-compare-metrics]")).not.toBeNull();
    const headers = [...container.querySelectorAll("thead th")].map((th) => th.textContent);
    // Dimension, current, previous and Δ %; Δ and the shares wait behind the row tap.
    expect(headers).toHaveLength(4);
    expect(headers[0]).toContain("Producto");
    expect(headers[1]).toContain("Unidades");
    expect(headers[2]).toContain("oct 2026");
    expect(headers[3]).toContain("Δ %");
    const first = container.querySelector("tbody tr")!;
    expect(first.querySelector("td")?.className).toContain("sticky");
  });

  it("opens the difference and the shares with a row tap", async () => {
    mount(
      <RemoteDataTable remote={remote} options={{ def }} currency="USD"
                       onTableCompareChange={() => undefined} />,
    );
    await settle();
    expect(container.querySelector("[data-table-compare-expanded]")).toBeNull();
    const row = container.querySelector("tbody tr")!;
    act(() => row.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    const expanded = container.querySelector("[data-table-compare-expanded]");
    expect(expanded).not.toBeNull();
    expect(expanded?.textContent).toContain("Δ:");
    expect(expanded?.textContent).toContain("% Unidades");
    expect(expanded?.textContent).toContain("100 %");
  });

  it("asks the engine to skip the comparison when the reader turns it off", async () => {
    const onChange = vi.fn();
    mount(
      <RemoteDataTable remote={remote} options={{ def }} currency="USD"
                       tableCompare={false} onTableCompareChange={onChange} />,
    );
    await settle();
    expect(api.get).toHaveBeenCalledWith(expect.stringContaining("table_compare=0"));
    // The switch is still visible while it is off, or it could never be turned back on.
    expect(container.querySelector("[data-table-compare-switch]")).not.toBeNull();
    const toggle = container.querySelector('[role="switch"]') as HTMLButtonElement;
    act(() => toggle.click());
    expect(onChange).toHaveBeenCalledWith(true);
  });
});

describe("the table component on a comparison (feature 072)", () => {
  it("draws the four columns per metric, the totals and the switch", () => {
    mount(
      <DataTable view={{
        ...(table as Extract<ReportView, { type: "table" }>),
        totals: table.total as Record<string, number>,
      }} currency="USD" totals shares onTableCompareChange={() => undefined} />,
    );
    const headers = [...container.querySelectorAll("thead th")].map((th) => th.textContent);
    expect(headers).toContain("Unidades (oct 2026)");
    expect(headers).toContain("Δ %");
    expect(container.querySelector("[data-table-compare-switch]")).not.toBeNull();
    expect(container.querySelector("tfoot")?.textContent).toContain("Total");
    // The totals variation is computed from the totals (50 %), not from the rows.
    const totals = container.querySelector("tfoot")?.textContent ?? "";
    expect(totals).toContain("50 %");
    expect(container.querySelector(".text-chart-positive")).not.toBeNull();
  });
});

describe("CardDataTable on a comparison (feature 072)", () => {
  it("draws the variation with an arrow and a semantic colour, and «Nuevo»", () => {
    mount(
      <CardDataTable view={table} options={{ def }} currency="USD"
                     comparison={comparison} />,
    );
    const text = container.textContent ?? "";
    expect(text).toContain("Nuevo");
    expect(text).toContain("-100 %");
    expect(container.querySelector(".text-chart-positive")).not.toBeNull();
    expect(container.querySelector(".text-chart-negative")).not.toBeNull();
  });

  it("keeps the totals visible and the switch in the header", () => {
    const onChange = vi.fn();
    mount(
      <CardDataTable view={table} options={{ def }} currency="USD"
                     comparison={comparison} onTableCompareChange={onChange} />,
    );
    expect(container.querySelector("[data-card-data-totals]")).not.toBeNull();
    expect(container.querySelector("[data-table-compare-switch]")).not.toBeNull();
  });
});
