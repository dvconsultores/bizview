import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { KpiItem, WebComponent } from "../../src/api/types";
import { ShareTile } from "../../src/components/report/tiles/ShareTile";

// Feature 073: the share tile keeps its DOM node on a refresh, shows its title, scales above 100 %
// and never loses a tiny segment.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as { ResizeObserver?: unknown }).ResizeObserver = ResizeObserverStub;

let container: HTMLDivElement;
let root: Root | null = null;

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
});

afterEach(() => {
  if (root) {
    act(() => root!.unmount());
    root = null;
  }
  container.remove();
});

function mount(element: JSX.Element) {
  root = createRoot(container);
  act(() => root!.render(element));
}

function rerender(element: JSX.Element) {
  act(() => root!.render(element));
}

function item(metric: string, label: string, value: number): KpiItem {
  return {
    metric,
    label,
    format: "percent",
    better: "higher",
    value,
    previous: null,
    change: null,
  };
}

const component: WebComponent = {
  id: "dominancia",
  type: "share",
  view: "indicadores",
  items: ["btc_dominance", "eth_dominance"],
  remainder_label: "Otros",
  title: "Dominancia",
};

const items = [
  item("btc_dominance", "Dominancia BTC", 55.3),
  item("eth_dominance", "Dominancia ETH", 10.6),
];

describe("073 share tile", () => {
  it("renders the title with the card-title token", () => {
    mount(<ShareTile component={component} items={items} />);
    const title = container.querySelector("h2");
    expect(title?.textContent).toBe("Dominancia");
    expect(title?.className).toContain("text-card-title");
  });

  it("keeps the same bar node when a refresh delivers new item objects", () => {
    mount(<ShareTile component={component} items={items} />);
    const bar = container.querySelector("[data-share-bar]");
    expect(bar).not.toBeNull();

    rerender(<ShareTile component={component} items={items.map((entry) => ({ ...entry }))} />);
    expect(container.querySelector("[data-share-bar]")).toBe(bar);
  });

  it("starts at the 12 px bar floor on a short card", () => {
    mount(<ShareTile component={component} items={items} />);
    const bar = container.querySelector("[data-share-bar]") as HTMLElement | null;
    expect(bar?.style.height).toBe("12px");
  });

  it("grows the bar to 20 px on a tall card", () => {
    const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientHeight");
    Object.defineProperty(HTMLElement.prototype, "clientHeight", {
      configurable: true,
      get: () => 200,
    });
    try {
      mount(<ShareTile component={component} items={items} />);
      const bar = container.querySelector("[data-share-bar]") as HTMLElement | null;
      expect(bar?.style.height).toBe("20px");
    } finally {
      if (original) Object.defineProperty(HTMLElement.prototype, "clientHeight", original);
      else delete (HTMLElement.prototype as { clientHeight?: number }).clientHeight;
    }
  });

  it("above 100 % scales the bar to the sum and hides the remainder", () => {
    mount(
      <ShareTile
        component={component}
        items={[
          item("btc_dominance", "Dominancia BTC", 70),
          item("eth_dominance", "Dominancia ETH", 50),
        ]}
      />,
    );
    expect(container.textContent).not.toContain("Otros");
    const segments = Array.from(
      container.querySelectorAll<HTMLElement>("[data-share-segment]"),
    );
    expect(segments).toHaveLength(2);
    expect(Number.parseFloat(segments[0].style.width)).toBeCloseTo(58.33, 1);
    expect(Number.parseFloat(segments[1].style.width)).toBeCloseTo(41.67, 1);
  });

  it("wraps a five-segment legend and keeps every one-line value", () => {
    const many = [
      item("btc_dominance", "Dominancia BTC", 30),
      item("eth_dominance", "Dominancia ETH", 20),
      item("sol_dominance", "Dominancia SOL", 15),
      item("bnb_dominance", "Dominancia BNB", 10),
      item("xrp_dominance", "Dominancia XRP", 5),
    ];
    mount(
      <ShareTile
        component={{
          ...component,
          remainder_label: undefined,
          items: many.map((entry) => entry.metric),
        }}
        items={many}
      />,
    );
    const legend = container.querySelector('[data-part="legend"]') as HTMLElement | null;
    expect(legend?.className).toContain("flex-wrap");
    expect(container.querySelectorAll("[data-fit-box]")).toHaveLength(5);
    for (const value of container.querySelectorAll("[data-fit-box] .tabular-nums")) {
      expect(value.className).toContain("whitespace-nowrap");
    }
  });

  it("gives a segment under 2 % a 2 px sliver", () => {
    mount(
      <ShareTile
        component={{ ...component, remainder_label: undefined }}
        items={[
          item("btc_dominance", "Dominancia BTC", 99.5),
          item("eth_dominance", "Dominancia ETH", 0.5),
        ]}
      />,
    );
    const tiny = container.querySelector<HTMLElement>(
      '[data-share-segment="eth_dominance"]',
    );
    expect(tiny?.style.minWidth).toBe("2px");
  });

  it("labels the bar with every segment and its percentage", () => {
    mount(<ShareTile component={component} items={items} />);
    const bar = container.querySelector("[data-share-bar]");
    expect(bar?.getAttribute("role")).toBe("img");
    const label = bar?.getAttribute("aria-label") ?? "";
    expect(label).toContain("Dominancia BTC 55,3 %");
    expect(label).toContain("Dominancia ETH 10,6 %");
    expect(label).toContain("Otros 34,1 %");
  });
});
