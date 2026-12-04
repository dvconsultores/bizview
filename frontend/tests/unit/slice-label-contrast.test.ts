import { describe, expect, it } from "vitest";
import {
  composite, contrast, cssColorHex, cssTripletHex, labelInk, ON_DARK, ON_LIGHT,
} from "../../src/theme/derive";
import { PALETTES, PRESET_IDS } from "../../src/theme/palette";

const MODES = ["light", "dark"] as const;
const SERIES = ["series1", "series2", "series3", "series4", "series5", "series6", "series7", "series8"] as const;

describe("slice label contrast (feature 068b)", () => {
  for (const preset of PRESET_IDS) {
    for (const mode of MODES) {
      it(`${preset} ${mode}: every series gets 4.5:1 or a pill`, () => {
        const tokens = PALETTES[preset][mode];
        for (const role of SERIES) {
          const fill = tokens[role];
          const ink = labelInk(fill);
          if (ink.pill) {
            expect(ink.color, `${preset} ${mode} ${role}: pill text is white`).toBe(ON_DARK);
          } else {
            expect(contrast(fill, ink.color), `${preset} ${mode} ${role} (${fill})`).toBeGreaterThanOrEqual(4.5);
            expect([ON_DARK, ON_LIGHT]).toContain(ink.color);
          }
        }
      });

      it(`${preset} ${mode}: the dimmed fill is tested, not the token`, () => {
        const tokens = PALETTES[preset][mode];
        for (const role of SERIES) {
          const dimmed = composite(tokens[role], tokens.surface, 0.7);
          const ink = labelInk(dimmed);
          if (!ink.pill) expect(contrast(dimmed, ink.color)).toBeGreaterThanOrEqual(4.5);
        }
      });
    }
  }

  it("picks the higher of white and near-black, and asks for a pill only when neither passes", () => {
    expect(labelInk("#0B1220").color).toBe(ON_DARK);
    expect(labelInk("#F8FAFC").color).toBe(ON_LIGHT);
    expect(labelInk("#777777").pill).toBe(true);
    expect(labelInk("#777777").color).toBe(ON_DARK);
  });

  it("composites a 0.7 fill over the surface", () => {
    expect(composite("#000000", "#FFFFFF", 0.7)).toBe("#4D4D4D");
  });

  it("reads the colours the browser and the tokens use", () => {
    expect(cssColorHex("rgb(23, 105, 194)")).toBe("#1769C2");
    expect(cssColorHex("rgb(23 105 194)")).toBe("#1769C2");
    expect(cssColorHex("not-a-colour")).toBeNull();
    expect(cssTripletHex("23 105 194", "#000000")).toBe("#1769C2");
    expect(cssTripletHex("", "#FFFFFF")).toBe("#FFFFFF");
  });
});
