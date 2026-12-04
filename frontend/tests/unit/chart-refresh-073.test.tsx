import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ChartCard } from "../../src/components/report/charts/ChartCard";
import { EntryAnimationContext, useEntryAnimation } from "../../src/components/report/entryAnimation";

// Feature 073: a background refresh must update a chart in place; only a reader action may remount
// the drawing and replay `chart-data-in`.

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

function chart(entryKey: number, values: number[]) {
  return (
    <EntryAnimationContext.Provider value={entryKey}>
      <ChartCard title="Ventas netas">
        {() => <div data-chart-body>{values.join(",")}</div>}
      </ChartCard>
    </EntryAnimationContext.Provider>
  );
}

function mount(element: JSX.Element) {
  root = createRoot(container);
  act(() => root!.render(element));
}

describe("073 chart refresh", () => {
  it("keeps the drawing node when a background payload changes", () => {
    mount(chart(0, [10, 20]));
    const body = container.querySelector("[data-chart-body]");
    expect(body).not.toBeNull();

    act(() => root!.render(chart(0, [11, 21])));
    expect(container.querySelector("[data-chart-body]")).toBe(body);
    expect(container.querySelector(".chart-data-in")).toBeNull();
  });

  it("replays the fade once when the reader changes the selection", () => {
    mount(chart(0, [10, 20]));
    const body = container.querySelector("[data-chart-body]");

    act(() => root!.render(chart(1, [10, 20])));
    expect(container.querySelector("[data-chart-body]")).not.toBe(body);
    expect(container.querySelector(".chart-data-in")).not.toBeNull();
  });
});

describe("073 entry key", () => {
  it("only rises when the selection string changes", () => {
    const Probe = ({ query }: { query: string | null }) => {
      const key = useEntryAnimation(query);
      return <span data-entry-key>{key}</span>;
    };
    mount(<Probe query="period=mtd" />);
    expect(container.querySelector("[data-entry-key]")?.textContent).toBe("0");

    act(() => root!.render(<Probe query="period=mtd" />));
    expect(container.querySelector("[data-entry-key]")?.textContent).toBe("0");

    act(() => root!.render(<Probe query="period=ytd" />));
    expect(container.querySelector("[data-entry-key]")?.textContent).toBe("1");

    act(() => root!.render(<Probe query="period=ytd" />));
    expect(container.querySelector("[data-entry-key]")?.textContent).toBe("1");
  });
});
