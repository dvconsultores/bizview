import { useLayoutEffect, useState, type RefObject } from "react";
import { cssColorHex, cssTripletHex, ON_DARK, ON_LIGHT } from "../theme/derive";

/** The resolved fill of each marked element plus the surface and the two label inks.
 *
 * Feature 068b: a slice label must contrast with the colour the browser actually paints, not with
 * the role's name: the palette is data (047), the report can scope its own variables, and the
 * cross-filter dims the fill to 70 %. Reading the computed values after layout is the only source
 * that stays true for all three. */
export interface ResolvedColors {
  fills: Record<string, string>;
  surface: string;
  onDark: string;
  onLight: string;
}

function same(previous: ResolvedColors | null, next: ResolvedColors): boolean {
  if (!previous) return false;
  if (previous.surface !== next.surface || previous.onDark !== next.onDark
      || previous.onLight !== next.onLight) return false;
  const before = Object.keys(previous.fills);
  const after = Object.keys(next.fills);
  return before.length === after.length && after.every((key) => previous.fills[key] === next.fills[key]);
}

export function useResolvedColors(ref: RefObject<SVGElement | null>): ResolvedColors | null {
  const [colors, setColors] = useState<ResolvedColors | null>(null);

  useLayoutEffect(() => {
    const svg = ref.current;
    if (!svg || typeof getComputedStyle !== "function") return;
    const root = getComputedStyle(svg);
    const fills: Record<string, string> = {};
    svg.querySelectorAll<SVGElement>("[data-fill-key]").forEach((element) => {
      const key = element.getAttribute("data-fill-key");
      if (!key) return;
      const fill = cssColorHex(getComputedStyle(element).fill);
      if (fill) fills[key] = fill;
    });
    const next: ResolvedColors = {
      fills,
      surface: cssTripletHex(root.getPropertyValue("--c-surface"), ON_DARK),
      onDark: cssTripletHex(root.getPropertyValue("--c-on-dark"), ON_DARK),
      onLight: cssTripletHex(root.getPropertyValue("--c-on-light"), ON_LIGHT),
    };
    setColors((previous) => (same(previous, next) ? previous : next));
  });

  return colors;
}
