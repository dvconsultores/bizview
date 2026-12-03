import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { KpiItem } from "../../src/api/types";
import { KpiCard } from "../../src/components/report/KpiCard";
import { GaugeTile } from "../../src/components/report/tiles/GaugeTile";
import { IndexTile } from "../../src/components/report/tiles/IndexTile";
import { ShareTile } from "../../src/components/report/tiles/ShareTile";
import { FitNumeral } from "../../src/lib/useFitText";
import { KPI_FIT_FLOOR, fitPlan } from "../../src/lib/fitText";
import { compactPrecisionSteps } from "../../src/lib/numbers";

// Feature 067: the KPI numeral keeps one size rule in every text-size step, never wraps, shrinks to
// fit and only under the 22 px floor drops one precision step before it is cut short.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Intl joins the number and the currency code with a no-break space. */
const plain = (text: string | null | undefined): string => (text ?? "").replace(/\u00a0/g, " ");

const css = readFileSync(resolve(process.cwd(), "src/index.css"), "utf8");

function tokenBlock(step: string): string {
  const start = css.indexOf(`[data-text-size="${step}"] {`);
  return start < 0 ? "" : css.slice(start, css.indexOf("}", start));
}

describe("fitPlan", () => {
  const base = 24;

  it("keeps the base size when the value fits", () => {
    expect(fitPlan({ texts: ["242,75 mil USD"], widths: [120], available: 200, base }))
      .toEqual({ index: 0, size: 24, truncated: false });
  });

  it("shrinks until it fits and stops at the floor", () => {
    const shrunk = fitPlan({ texts: ["242,75 mil USD"], widths: [200], available: 180, base });
    expect(shrunk.size).toBe(21.6);
    expect(shrunk.truncated).toBe(false);
    // A single candidate that would need less than the floor is cut short there instead.
    expect(fitPlan({ texts: ["242,75 mil USD"], widths: [400], available: 200, base }))
      .toEqual({ index: 0, size: KPI_FIT_FLOOR, truncated: true });
  });

  it("drops one precision step before truncating", () => {
    const plan = fitPlan({
      texts: ["242,75 mil USD", "242,8 mil USD"],
      widths: [280, 250],
      available: 220,
      base,
    });
    expect(plan.index).toBe(1);
    expect(plan.truncated).toBe(false);
    expect(plan.size).toBe(21.1);
  });

  it("truncates at the floor when no candidate fits", () => {
    const plan = fitPlan({
      texts: ["1.234.567,89 USD", "1,2 M USD"],
      widths: [400, 300],
      available: 100,
      base,
    });
    expect(plan).toEqual({ index: 1, size: KPI_FIT_FLOOR, truncated: true });
  });

  it("treats an unmeasured or hidden box as fitting", () => {
    expect(fitPlan({ texts: ["1.234.567,89 USD"], widths: [0], available: 200, base }))
      .toEqual({ index: 0, size: 24, truncated: false });
    expect(fitPlan({ texts: ["1.234.567,89 USD"], widths: [400], available: 0, base }))
      .toEqual({ index: 0, size: 24, truncated: false });
  });
});

describe("compactPrecisionSteps", () => {
  it("offers a one-decimal compact form for a large amount", () => {
    const steps = compactPrecisionSteps(242_750, "currency", "USD");
    expect(steps).toHaveLength(2);
    expect(steps[1]).toMatch(/242,8/);
  });

  it("keeps one candidate below the compact threshold", () => {
    expect(compactPrecisionSteps(1200, "currency", "USD").map(plain)).toEqual(["1.200,00 USD"]);
  });
});

describe("the tokens say one numeral rule in every step", () => {
  it("declares the value clamp in root and in each step", () => {
    const root = css.slice(css.indexOf(":root {"), css.indexOf("}[data-text-size", css.indexOf(":root {")));
    expect(root).toContain("--text-kpi-value: clamp(24px, 2vw, 36px)");
    for (const step of ["normal", "grande", "muy_grande"]) {
      expect(tokenBlock(step)).toContain("--text-kpi-value: clamp(24px, 2vw, 36px)");
    }
  });

  it("keeps the comparison row at 16 px at grande and one step above", () => {
    expect(tokenBlock("grande")).toContain("--text-kpi-compare: 16px");
    expect(tokenBlock("muy_grande")).toContain("--text-kpi-compare: 22px");
  });
});

// Widths are stubbed: jsdom does not lay text out. `AVAILABLE` is the content box the component
// measures against; nine pixels per character is enough to make the plan deterministic.
let AVAILABLE = 320;

beforeEach(() => {
  AVAILABLE = 320;
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get(this: HTMLElement) {
      return this.hasAttribute("data-fit-box") ? AVAILABLE : 0;
    },
  });
  Object.defineProperty(HTMLElement.prototype, "scrollWidth", {
    configurable: true,
    get(this: HTMLElement) {
      return this.closest("[data-fit-measure]") ? (this.textContent ?? "").length * 9 : 0;
    },
  });
  vi.spyOn(window, "getComputedStyle").mockImplementation(((element: Element) => {
    const inToken = element.closest(".text-kpi-value");
    return { fontSize: inToken ? "24px" : "16px" } as CSSStyleDeclaration;
  }) as typeof window.getComputedStyle);
});

afterEach(() => {
  vi.restoreAllMocks();
});

const mounted: { root: Root; node: HTMLDivElement }[] = [];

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
  return host;
}

const big: KpiItem = {
  metric: "net_sales",
  label: "Ventas netas",
  format: "currency",
  better: "higher",
  value: 242_750,
  previous: 200_000,
  change: { pct: 21.4, new: false },
};

function numeral(host: HTMLElement): HTMLElement {
  return host.querySelector("[data-kpi-value] span") as HTMLElement;
}

describe("KpiCard numeral fit (feature 067)", () => {
  it("draws 242,75 mil USD on one line inside the card when it fits", () => {
    const host = mount(<KpiCard item={big} currency="USD" compared />);
    const text = numeral(host);
    expect(text.className).toContain("whitespace-nowrap");
    expect(plain(text.textContent)).toContain("242,75 mil");
    expect(plain(host.querySelector("[data-kpi-value]")?.getAttribute("title"))).toContain("242.750,00 USD");
  });

  it("shrinks instead of wrapping in a narrow span: 3 card", () => {
    AVAILABLE = 120;
    const host = mount(<KpiCard item={big} currency="USD" compared />);
    expect(numeral(host).style.fontSize).toBe("22.8px");
    expect(plain(numeral(host).textContent)).toContain("242,75 mil");
  });

  it("drops one precision step under the floor before cutting the text short", () => {
    AVAILABLE = 100;
    const host = mount(<KpiCard item={big} currency="USD" compared />);
    // 100 px box, 24 px base: the wide candidate needs 18,1 px (under the 20 px floor); the
    // one-decimal one fits at 20,5 px.
    expect(numeral(host).style.fontSize).toBe("20.5px");
    expect(plain(numeral(host).textContent)).toContain("242,8 mil");
    expect(numeral(host).style.textOverflow).toBe("");
  });

  it("cuts the text short at the floor and keeps the full value in the tooltip", () => {
    AVAILABLE = 90;
    const host = mount(<KpiCard item={big} currency="USD" compared />);
    expect(numeral(host).style.fontSize).toBe(`${KPI_FIT_FLOOR}px`);
    expect(numeral(host).style.textOverflow).toBe("ellipsis");
  });

  it("keeps one line at 1280, 1440 and 1920 px in the three text sizes", () => {
    // 1280 / 1440 / 1920 px with a `span: 3` card: the content box grows with the viewport.
    for (const [width, available] of [[1280, 95], [1440, 120], [1920, 180]] as const) {
      for (const step of ["normal", "grande", "muy_grande"] as const) {
        AVAILABLE = available;
        const host = mount(
          <div data-text-size={step}>
            <KpiCard item={big} currency="USD" compared />
          </div>,
        );
        const text = numeral(host);
        expect(text.className, `${width} ${step}`).toContain("whitespace-nowrap");
        const size = Number.parseFloat(text.style.fontSize || "24");
        expect(size, `${width} ${step}`).toBeLessThanOrEqual(24);
        expect(size, `${width} ${step}`).toBeGreaterThanOrEqual(KPI_FIT_FLOOR);
      }
    }
  });

  it("keeps the base size equal in the three text sizes", () => {
    const sizes = ["normal", "grande", "muy_grande"].map((step) => {
      const host = mount(
        <div data-text-size={step}>
          <KpiCard item={big} currency="USD" compared />
        </div>,
      );
      return numeral(host).style.fontSize;
    });
    expect(sizes).toEqual(["24px", "24px", "24px"]);
  });

  it("keeps the comparison row on the token and lets it wrap under the badge", () => {
    const host = mount(<KpiCard item={big} currency="USD" compared />);
    const row = host.querySelector(".kpi-compare") as HTMLElement;
    expect(row.className).toContain("flex-wrap");
    expect(row.textContent).toContain("antes");
    // The badge never shrinks and never overlaps the second line.
    const badge = row.querySelector("span");
    expect(badge?.className).toContain("shrink-0");
  });

  it("keeps the maximized numeral on its own larger size", () => {
    const host = mount(<KpiCard item={big} currency="USD" compared maximized />);
    const box = host.querySelector("[data-kpi-value]") as HTMLElement;
    expect(box.style.fontSize).toBe("clamp(44px, 6vw, 96px)");
  });
});

describe("FitNumeral in the tiles (feature 067)", () => {
  it("truncates at the floor and keeps the full value in the tooltip", () => {
    AVAILABLE = 60;
    const host = mount(<FitNumeral texts={["1.234.567,89 USD"]} className="text-3xl" title="1.234.567,89 USD" />);
    const text = host.querySelector("[data-fit-box] span") as HTMLElement;
    expect(text.style.fontSize).toBe(`${KPI_FIT_FLOOR}px`);
    expect(text.style.textOverflow).toBe("ellipsis");
    expect(host.querySelector("[data-fit-box]")?.getAttribute("title")).toBe("1.234.567,89 USD");
  });

  it("fits the index and share headlines", () => {
    const items: KpiItem[] = [{
      metric: "net_sales", label: "Ventas netas", format: "currency", better: "higher",
      value: 242_750, previous: null, change: null,
    }];
    const index = mount(<IndexTile component={{ id: "i", type: "index", metric: "net_sales" }} items={items} />);
    expect(index.querySelector("[data-fit-box]")).not.toBeNull();
    const share = mount(<ShareTile component={{ id: "s", type: "share", items: ["net_sales"] }} items={items} />);
    expect(share.querySelector("[data-fit-box]")).not.toBeNull();
  });

  it("fits the gauge numeral and keeps the full value in its title", () => {
    const items: KpiItem[] = [{
      metric: "net_sales", label: "Ventas netas", format: "currency", better: "higher",
      value: 242_750, previous: null, change: null,
    }];
    const host = mount(<GaugeTile component={{ id: "g", type: "gauge", metric: "net_sales", min: 0, max: 1_000_000 }} items={items} />);
    const svgTitle = host.querySelector("svg title");
    expect(plain(svgTitle?.textContent)).toContain("242.750,00 USD");
    const text = host.querySelector("svg text");
    // The gauge numeral shrinks from its 28-unit base towards the 16-unit floor.
    expect(text?.getAttribute("style")).toContain("font-size: 20.7px");
  });
});
