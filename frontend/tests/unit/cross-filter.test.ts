import { describe, expect, it } from "vitest";
import {
  cardCrossFilter,
  prunedSources,
  toggledCrossFilter,
  type CrossFilterState,
} from "../../src/components/report/crossFilter";

// Feature 063b — a plain click accumulates; `replace` restores the 063 single-selection gesture.
describe("cross-filter toggle (add, the default)", () => {
  it("adds another value of the same dimension", () => {
    expect(toggledCrossFilter({ product: ["P"] }, "product", "Q", false)).toEqual({
      product: ["P", "Q"],
    });
  });

  it("opens a second dimension and keeps the first", () => {
    expect(toggledCrossFilter({ brand: ["A"] }, "product", "P", false)).toEqual({
      brand: ["A"],
      product: ["P"],
    });
  });

  it("removes only the clicked value, keeping the dimension", () => {
    expect(toggledCrossFilter({ product: ["P", "Q"] }, "product", "P", false)).toEqual({
      product: ["Q"],
    });
  });

  it("clears the dimension when its last value is clicked again", () => {
    expect(toggledCrossFilter({ product: ["P"] }, "product", "P", false)).toEqual({});
  });

  it("treats Ctrl/Cmd-click and a long press exactly as a plain click", () => {
    for (const additive of [false, true]) {
      expect(toggledCrossFilter({ product: ["P"] }, "product", "Q", additive)).toEqual({
        product: ["P", "Q"],
      });
      expect(toggledCrossFilter({ product: ["P", "Q"] }, "product", "P", additive)).toEqual({
        product: ["Q"],
      });
    }
  });
});

describe("cross-filter toggle (replace)", () => {
  it("replaces the whole selection with one cross-filter", () => {
    expect(toggledCrossFilter({ product: ["P"] }, "brand", "A", false, "replace")).toEqual({
      brand: ["A"],
    });
    expect(toggledCrossFilter({ product: ["P", "Q"] }, "product", "P", false, "replace")).toEqual({
      product: ["P"],
    });
  });

  it("removes the only selected value when it is clicked again", () => {
    expect(toggledCrossFilter({ product: ["P"] }, "product", "P", false, "replace")).toEqual({});
  });

  it("keeps Ctrl/Cmd as the additive gesture", () => {
    expect(toggledCrossFilter({ product: ["P"] }, "brand", "A", true, "replace")).toEqual({
      product: ["P"],
      brand: ["A"],
    });
    expect(toggledCrossFilter({ product: ["P", "Q"] }, "product", "P", true, "replace")).toEqual({
      product: ["Q"],
    });
  });
});

describe("source cards", () => {
  const cross = (toggle: CrossFilterState["toggle"]): CrossFilterState => ({
    enabled: true,
    mode: "add",
    filters: {},
    toggle,
  });

  it("credits the card a mark belongs to", () => {
    const calls: unknown[][] = [];
    const bound = cardCrossFilter(cross((...args) => calls.push(args)), "marcas_unidades");
    bound?.toggle("brand", "REVEEX", false);
    expect(calls).toEqual([["brand", "REVEEX", false, "marcas_unidades"]]);
  });

  it("keeps a source only while its dimension filters", () => {
    expect(prunedSources({ brand: "a", product: "b" }, { brand: ["A"] })).toEqual({ brand: "a" });
    expect(prunedSources({ brand: "a" }, {})).toEqual({});
  });
});
