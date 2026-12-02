import { describe, expect, it } from "vitest";
import type { ReportDefinition } from "../../src/api/types";
import {
  defaultSelection,
  parseSelection,
  sameSelection,
  serializeSelection,
  validateSelection,
} from "../../src/lib/reportQuery";
import { comparisonLabel } from "../../src/lib/comparison";

// Feature 065 — US4: the custom comparison range round-trips in the URL and the previous-year
// wording is explicit for a quarter or a month.

const def: ReportDefinition = {
  id: "ventas",
  title: "Ventas",
  description: "",
  icon: null,
  currency: "USD",
  metrics: {},
  dimensions: {},
  periods: { default: "mtd", allowed: ["mtd", "custom"] },
  compare: {
    default: "none",
    allowed: ["none", "previous_period", "previous_year", "same_period_previous_year", "custom"],
  },
  filters: [],
  pdf: false,
};

describe("custom comparison", () => {
  it("round-trips compare_from and compare_to", () => {
    const params = new URLSearchParams(
      "period=custom&from=2026-09-01&to=2026-09-30&compare=custom" +
      "&compare_from=2025-09-01&compare_to=2025-09-30");
    const selection = parseSelection(params, def);
    expect(selection.compare).toBe("custom");
    expect(selection.compareFrom).toBe("2025-09-01");
    expect(selection.compareTo).toBe("2025-09-30");
    const roundTrip = parseSelection(
      new URLSearchParams(serializeSelection(selection, def).toString()), def);
    expect(roundTrip).toEqual(selection);
    expect(validateSelection(selection)).toEqual({});
  });

  it("ignores the dates when the comparison is not custom", () => {
    const params = new URLSearchParams(
      "period=mtd&compare=previous_year&compare_from=2025-09-01&compare_to=2025-09-30");
    const selection = parseSelection(params, def);
    expect(selection.compareFrom).toBeUndefined();
    expect(selection.compareTo).toBeUndefined();
    expect(serializeSelection(selection, def).toString()).toBe("period=mtd&compare=previous_year");
  });

  it("requires both dates and a bounded, ordered range", () => {
    const missing = { ...defaultSelection(def), compare: "custom" as const };
    expect(validateSelection(missing).compareFrom).toBeTruthy();
    expect(validateSelection(missing).compareTo).toBeTruthy();

    const reversed = { ...missing, compareFrom: "2026-09-30", compareTo: "2026-09-01" };
    expect(validateSelection(reversed).compareTo).toBeTruthy();

    const tooLong = { ...missing, compareFrom: "2020-01-01", compareTo: "2026-01-01" };
    expect(validateSelection(tooLong).compareTo).toBeTruthy();
  });

  it("counts a changed comparison range as a pending change", () => {
    const applied = { ...defaultSelection(def), compare: "custom" as const,
      compareFrom: "2025-09-01", compareTo: "2025-09-30" };
    const draft = { ...applied, compareTo: "2025-10-31" };
    expect(sameSelection(applied, draft)).toBe(false);
  });
});

describe("comparisonLabel", () => {
  const labels = {
    none: "Sin comparación",
    previous_period: "Período anterior",
    previous_year: "Año anterior",
    custom: "Rango personalizado",
    same_period_previous_year: "Mismo período del año anterior",
  };
  const same = {
    quarter: "Mismo trimestre del año anterior",
    month: "Mismo mes del año anterior",
  };

  it("names the quarter or the month for the previous year", () => {
    expect(comparisonLabel(labels, "previous_year", "qtd", same)).toBe(same.quarter);
    expect(comparisonLabel(labels, "previous_year", "mtd", same)).toBe(same.month);
    expect(comparisonLabel(labels, "previous_year", "last_month", same)).toBe(same.month);
    expect(comparisonLabel(labels, "previous_year", "ytd", same)).toBe("Año anterior");
  });

  it("keeps the explicit alias explicit", () => {
    expect(comparisonLabel(labels, "same_period_previous_year", "qtd", same)).toBe(same.quarter);
    expect(comparisonLabel(labels, "same_period_previous_year", "ytd", same))
      .toBe("Mismo período del año anterior");
    expect(comparisonLabel(labels, "custom", "qtd", same)).toBe("Rango personalizado");
  });
});
