import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReportData, ReportDefinition, ReportView, WebComponent } from "../../src/api/types";
import { LayoutRenderer } from "../../src/components/report/LayoutRenderer";
import { CARD_ACTION_CLASS } from "../../src/components/report/cardActionClass";
import { COMPACT_CARD_WIDTH } from "../../src/components/report/CardActions";

/** Convergence of 056/064 — the compact action toolbar every card header shares.
 *
 * The owner's production evidence (2026-12-04, `/r/ventas-marca`, desktop) was geometric: three
 * actions ~50 px apart across the top-right corner, crowding the title on KPI cards. jsdom has no
 * layout engine, so what is proved here is the structure the geometry derives from: one toolbar per
 * card, in the card's own header, 28 px buttons, 2 px gap, 16 px icons, a 44 px touch extension, and
 * the collapse to `⋯` under 260 px. The pixel outcomes are measured in `tests/e2e/card-actions.spec.ts`.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** A controllable ResizeObserver: `setWidth()` fires the callback the toolbar listens to. */
const observers: { callback: ResizeObserverCallback; targets: Element[] }[] = [];
function fireWidth(width: number) {
  for (const observer of observers) {
    const entries = observer.targets.map((target) => ({
      target,
      contentRect: { width, height: 0 } as DOMRectReadOnly,
    })) as ResizeObserverEntry[];
    observer.callback(entries, {} as ResizeObserver);
  }
}
class ResizeObserverStub {
  private entry: { callback: ResizeObserverCallback; targets: Element[] };
  constructor(callback: ResizeObserverCallback) {
    this.entry = { callback, targets: [] };
    observers.push(this.entry);
  }
  observe(target: Element) { this.entry.targets.push(target); }
  unobserve() {}
  disconnect() {}
}

let container: HTMLDivElement;
const mounted: { root: Root; node: HTMLDivElement }[] = [];

beforeEach(() => {
  observers.length = 0;
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = ResizeObserverStub;
});

afterEach(async () => {
  for (const entry of mounted.splice(0)) {
    await act(async () => { entry.root.unmount(); });
    entry.node.remove();
  }
});

function mount(node: ReactNode): HTMLDivElement {
  const node_ = document.createElement("div");
  document.body.appendChild(node_);
  const root = createRoot(node_);
  mounted.push({ root, node: node_ });
  act(() => { root.render(node); });
  container = node_;
  return node_;
}

const def: ReportDefinition = {
  id: "ventas",
  title: "Ventas",
  description: "Resumen",
  icon: null,
  currency: "USD",
  metrics: { net_sales: { label: "Ventas netas", format: "currency", better: "higher" } },
  dimensions: { product: { label: "Producto" } },
  periods: { default: "mtd", allowed: ["mtd"] },
  compare: { default: "previous_period", allowed: ["none", "previous_period"] },
  filters: ["product"],
  pdf: true,
  ai_narrative: false,
};

const kpis: ReportView = {
  type: "kpis",
  id: "resumen",
  items: [
    { metric: "net_sales", label: "Ticket promedio", format: "currency", better: "higher",
      value: 149250.44, previous: 36800, change: { pct: 302.8, new: false } },
  ],
};

const productos: ReportView = {
  type: "ranking",
  id: "productos",
  metric: "net_sales",
  dimension: "product",
  title: "Ventas por producto",
  label: "Ventas netas",
  dimension_label: "Producto",
  format: "currency",
  summary: "",
  items: [
    { key: "Alimento premium", value: 40, share: 40, previous: null, change: null },
    { key: "Vacuna triple", value: 25, share: 25, previous: null, change: null },
  ],
};

const products: ReportView = {
  type: "table",
  id: "marcas",
  title: "Marcas",
  summary: "Ventas por marca.",
  columns: [
    { id: "product", label: "Producto", kind: "dimension" },
    { id: "net_sales", label: "Ventas netas", kind: "metric", format: "currency" },
  ],
  rows: [{ product: "BIOLOGICOS PROVIACOL FORTE", net_sales: 50 }],
};

const data: ReportData = {
  selection: {
    period: "mtd",
    current: { from: "2026-09-01", to: "2026-09-30" },
    compare: "previous_period",
    previous: { from: "2026-08-01", to: "2026-08-31" },
    partial: false,
    grain: "day",
  },
  filters: {},
  freshness: { updated_at: null, data_version: "v1" },
  views: [kpis, products, productos],
};

function render(components: WebComponent[], extra: Record<string, unknown> = {}) {
  return mount(<LayoutRenderer layout={{ components }} data={data} def={def} {...extra} />);
}

const KPI: WebComponent = { id: "ticket", type: "kpi", view: "resumen", metric: "net_sales", span: 6 };
const TABLE: WebComponent = { id: "marcas_v", type: "table", view: "marcas", span: 6 };
const BAR: WebComponent = { id: "barras", type: "bar", view: "productos", x: "product", span: 6 };

/** The toolbar of a card, found from any of its buttons. */
function toolbarOf(selector: string): HTMLElement {
  const button = container.querySelector(selector) as HTMLElement | null;
  expect(button, `${selector} must exist`).not.toBeNull();
  const toolbar = button!.closest("[data-card-actions]") as HTMLElement | null;
  expect(toolbar, "the button must live in the card toolbar").not.toBeNull();
  return toolbar!;
}

/** The buttons of that toolbar, in DOM order. */
function actionOrder(toolbar: HTMLElement): string[] {
  return [...toolbar.querySelectorAll("button")].map((button) =>
    button.hasAttribute("data-table-action") ? "table"
      : button.hasAttribute("data-maximize") ? "maximize" : "menu");
}

describe("the compact card toolbar", () => {
  it("groups Ver como tabla, Ampliar and ⋯ in one 88 px row, menu last", () => {
    render([KPI], { onMaximize: vi.fn(), onViewAsTable: vi.fn() });
    const toolbar = toolbarOf("[data-table-action='ticket']");
    expect(actionOrder(toolbar)).toEqual(["table", "maximize", "menu"]);
    // 3 × 28 px + 2 × 2 px gap = 88 px, inside the 96 px the layout budgets.
    const buttons = [...toolbar.querySelectorAll("button")];
    expect(buttons).toHaveLength(3);
    for (const button of buttons) {
      expect(button.className, "every action is a 28 px square").toContain("h-7");
      expect(button.className).toContain("w-7");
      // 16 px glyph, not the 20 px of the old 44 px rail.
      expect(button.querySelector("svg")!.getAttribute("class")).toContain("h-4");
      expect(button.querySelector("svg")!.getAttribute("class")).toContain("w-4");
      // The touch extension: 8 px above and below the 28 px square reach the 44 px target.
      expect(button.className).toContain("after:-inset-y-2");
      expect(button.className).toContain("after:-inset-x-px");
      // No 44 px visible button is left behind.
      expect(button.className).not.toContain("h-11");
    }
    expect(toolbar.className).toContain("gap-0.5");
  });

  it("folds the two icons into ⋯ on a card narrower than 260 px", async () => {
    render([KPI], { onMaximize: vi.fn(), onViewAsTable: vi.fn() });
    const wide = toolbarOf("[data-table-action='ticket']");
    expect(actionOrder(wide)).toEqual(["table", "maximize", "menu"]);

    await act(async () => { fireWidth(COMPACT_CARD_WIDTH - 1); });
    const narrow = container.querySelector("[data-card-actions]") as HTMLElement;
    expect(narrow.hasAttribute("data-card-actions-compact")).toBe(true);
    expect(actionOrder(narrow)).toEqual(["menu"]);

    // Widening it again brings both back: the card can be resized by the layout.
    await act(async () => { fireWidth(COMPACT_CARD_WIDTH); });
    expect(actionOrder(container.querySelector("[data-card-actions]") as HTMLElement))
      .toEqual(["table", "maximize", "menu"]);
  });

  it("keeps the other two actions inside the menu as well", () => {
    const onMaximize = vi.fn();
    const onViewAsTable = vi.fn();
    render([KPI], { onMaximize, onViewAsTable });
    const menu = [...toolbarOf("[data-table-action='ticket']").querySelectorAll("button")].at(-1)!;
    act(() => { menu.click(); });
    const items = [...container.querySelectorAll("[data-card-actions] li button")];
    const labels = items.map((item) => (item.textContent ?? "").trim());
    expect(labels).toHaveLength(3);
    expect(labels[0]).toBe("Ver como tabla");
    expect(labels[1]).toMatch(/^Ampliar/);
    expect(labels[2]).toBe("Descargar CSV");
    act(() => { (items[0] as HTMLElement).click(); });
    expect(onViewAsTable).toHaveBeenCalledWith("ticket");
  });

  it("lives in the card header, never absolutely positioned over it", () => {
    render([TABLE], { onMaximize: vi.fn(), onViewAsTable: vi.fn() });
    const toolbar = toolbarOf("[data-table-action='marcas_v']");
    // The old rail was an absolutely positioned span over the card corner; the toolbar is in flow.
    expect(toolbar.closest(".absolute")).toBeNull();
    const card = toolbar.closest("[data-card]") as HTMLElement;
    expect(card).not.toBeNull();
    // The title is the header part and the toolbar is its sibling, so they cannot intersect.
    const header = card.querySelector("[data-part='header']") as HTMLElement;
    expect(header).not.toBeNull();
    expect(header.parentElement!.contains(toolbar)).toBe(true);
    expect(header.className).toContain("min-w-0");
    expect(header.className).not.toContain("pr-[96px]");
  });

  it("draws the same toolbar on a chart card", () => {
    render([BAR], { onMaximize: vi.fn(), onViewAsTable: vi.fn() });
    const toolbar = toolbarOf("[data-layout-id='barras'] [data-maximize]");
    expect(actionOrder(toolbar)).toEqual(["table", "maximize", "menu"]);
    expect(CARD_ACTION_CLASS).toContain("after:-inset-y-2");
  });

  it("drops the toolbar when the card is maximized", () => {
    render([KPI], { onMaximize: vi.fn(), onViewAsTable: vi.fn(), maximized: true });
    expect(container.querySelector("[data-card-actions]")).toBeNull();
    expect(container.querySelector("[data-maximize]")).toBeNull();
  });

  it("offers the menu alone when the card cannot be maximized or tabulated", () => {
    render([KPI], {});
    const toolbar = toolbarOf("[data-card-actions] button");
    expect(actionOrder(toolbar)).toEqual(["menu"]);
  });
});
