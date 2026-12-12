import { afterEach, describe, expect, it } from "vitest";
import {
  evidenceLabel,
  formatEvidenceText,
  humaniseLabel,
  splitEvidence,
  type EvidenceLabels,
} from "../../src/lib/evidence";
import { activate } from "../../src/i18n/live";

const labels: EvidenceLabels = {
  valueText: "Texto del valor",
  value: "Valor",
  previous: "Anterior",
  changePct: "Variación",
  periodLabel: "Período",
  metric: "Métrica",
  dimension: "Dimensión",
  truncated: "Truncado",
};

/** Intl may use a narrow no-break space before a unit; compare on ordinary spaces. */
const clean = (s: string) => s.replace(/\s/g, " ");

afterEach(() => activate("es"));

describe("evidence text formatting (Spanish)", () => {
  it("formats the dot decimals the model writes", () => {
    expect(clean(formatEvidenceText("Ventas netas: 1313337.85 USD")))
      .toBe("Ventas netas: 1.313.337,85 USD");
    expect(clean(formatEvidenceText("Marca: *BIOLOGICOS FORTE — Ventas netas: 207210.72")))
      .toContain("207.210,72");
    expect(clean(formatEvidenceText("Ticket promedio: 469.9124605042017")))
      .toBe("Ticket promedio: 469,91");
  });

  it("rounds a long raw ratio to two decimals", () => {
    expect(clean(formatEvidenceText("Ventas netas — cambio mostrado: -6.05524689286487")))
      .toBe("Ventas netas — cambio mostrado: -6,06");
    expect(clean(formatEvidenceText("cambio mostrado: 9.131448845656772")))
      .toBe("cambio mostrado: 9,13");
  });

  it("groups a bare integer only when a unit follows it", () => {
    expect(clean(formatEvidenceText("Unidades: 1046 unidades")))
      .toBe("Unidades: 1.046 unidades");
    expect(clean(formatEvidenceText("Proformas: 2561 proformas")))
      .toBe("Proformas: 2.561 proformas");
    // A model number inside a catalogue name is not a figure: leave it exactly as written.
    expect(clean(formatEvidenceText("PROVIDEAN 1500 ML X 60 DOSIS")))
      .toBe("PROVIDEAN 1500 ML X 60 DOSIS");
    expect(clean(formatEvidenceText("Producto: PROVIDEAN REPRO 12 125 ML X 25 DOSIS")))
      .toBe("Producto: PROVIDEAN REPRO 12 125 ML X 25 DOSIS");
  });

  it("never rewrites dates, versions or identifiers", () => {
    const dates = "Período actual: 2026-12-01 - 2026-12-12";
    expect(formatEvidenceText(dates)).toBe(dates);
    expect(formatEvidenceText("Versión del resultado: v12-r2627"))
      .toBe("Versión del resultado: v12-r2627");
    expect(formatEvidenceText("SKU: ABC-1046-X")).toBe("SKU: ABC-1046-X");
  });

  it("leaves figures that are already Spanish alone", () => {
    const spanish = "Ventas netas: 31.697,71 USD y 1.046 unidades";
    expect(formatEvidenceText(spanish)).toBe(spanish);
    expect(formatEvidenceText("una caída de -6,06 %")).toBe("una caída de -6,06 %");
  });
});

describe("evidence text formatting (English)", () => {
  it("uses the installation's separators", () => {
    activate("en");
    expect(formatEvidenceText("Net sales: 1313337.85 USD")).toBe("Net sales: 1,313,337.85 USD");
    expect(formatEvidenceText("Units: 1046 unidades")).toBe("Units: 1,046 unidades");
    expect(formatEvidenceText("change: -6.05524689286487")).toBe("change: -6.06");
  });
});

describe("evidence rows", () => {
  it("splits the facts a single entry chains together", () => {
    expect(splitEvidence("Marca: *BIOLOGICOS FORTE — Ventas netas: 207210.72 — Unidades: 9379"))
      .toEqual([
        { label: "Marca", value: "*BIOLOGICOS FORTE" },
        { label: "Ventas netas", value: "207210.72" },
        { label: "Unidades", value: "9379" },
      ]);
  });

  it("keeps a plain sentence as one unlabelled row", () => {
    expect(splitEvidence("No se registran movimientos en el período."))
      .toEqual([{ label: "", value: "No se registran movimientos en el período." }]);
  });

  it("does not split a sentence on a colon buried in prose", () => {
    const sentence = "El resultado no permite identificar en qué marcas se origina esta combinación, "
      + "porque el desglose visible no lo muestra: solo hay totales.";
    expect(splitEvidence(sentence)).toEqual([{ label: "", value: sentence }]);
  });
});

describe("evidence labels", () => {
  it("names the internal keys the provider sometimes leaks", () => {
    expect(evidenceLabel("value_text", labels)).toBe("Texto del valor");
    expect(evidenceLabel("period_label", labels)).toBe("Período");
    expect(evidenceLabel("change_pct", labels)).toBe("Variación");
    expect(evidenceLabel("previous", labels)).toBe("Anterior");
  });

  it("humanises a key it does not know instead of printing the raw name", () => {
    expect(humaniseLabel("total_ventas_netas")).toBe("Total ventas netas");
    expect(humaniseLabel("kpi_id")).toBe("KPI ID");
    expect(evidenceLabel("total_ventas", labels)).toBe("Total ventas");
  });

  it("leaves the model's own words alone", () => {
    expect(evidenceLabel("Ventas netas", labels)).toBe("Ventas netas");
    expect(evidenceLabel("Marca", labels)).toBe("Marca");
  });
});
