import { useLayoutEffect, useRef, useState } from "react";
import type { KpiItem, WebComponent } from "../../../api/types";
import { localized } from "../../../lib/labels";
import { formatValue } from "../../../lib/numbers";
import { estimateTextWidth, fitPlan } from "../../../lib/fitText";

/** The width the numeral may use inside the 200-unit viewBox. */
const GAUGE_BOX = 180;
/** Feature 067: the gauge's numeral base (viewBox units) and its floor (≈ 20 px at the tile cap). */
const GAUGE_BASE = 28;
const GAUGE_FLOOR = 14;

const BAND_COLORS = [
  "var(--negative)",
  "var(--series-5)",
  "var(--neutral)",
  "var(--series-3)",
  "var(--positive)",
];

const CX = 100;
const CY = 100;
const R = 80;

function polar(angleDeg: number): { x: number; y: number } {
  const rad = (angleDeg * Math.PI) / 180;
  return { x: CX + R * Math.cos(rad), y: CY - R * Math.sin(rad) };
}

function arcPath(fromDeg: number, toDeg: number): string {
  const start = polar(fromDeg);
  const end = polar(toDeg);
  // semicircle radius 80, sweep clockwise (1) going from 180° to 0°.
  return `M ${start.x} ${start.y} A ${R} ${R} 0 0 1 ${end.x} ${end.y}`;
}

export function GaugeTile({ component, items }: { component: WebComponent; items: KpiItem[] }) {
  const item = component.metric ? items.find((i) => i.metric === component.metric) : undefined;
  const label = item ? localized(item, "label") : localized(component, "title");
  const raw = item?.value;
  const value = Number(raw);
  const min = component.min ?? 0;
  const max = component.max ?? 100;
  const hasValue = raw !== null && raw !== undefined && Number.isFinite(value);
  const ratio = hasValue && max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0;
  const angle = 180 - ratio * 180;
  const needle = polar(angle);
  const shown = hasValue ? formatValue(raw, item?.format ?? "number") : "—";
  // Feature 067: the gauge's headline number follows the KPI fit rule — it shrinks to the floor and
  // only then is cut short, with the full value kept in the SVG's title.
  const textRef = useRef<SVGTextElement | null>(null);
  const [size, setSize] = useState(GAUGE_BASE);
  const [cut, setCut] = useState(false);

  useLayoutEffect(() => {
    const element = textRef.current;
    const measured = element && typeof element.getComputedTextLength === "function"
      ? element.getComputedTextLength()
      : 0;
    const width = measured > 0 ? measured : estimateTextWidth(shown, GAUGE_BASE);
    const plan = fitPlan({
      texts: [shown],
      widths: [width],
      available: GAUGE_BOX,
      base: GAUGE_BASE,
      floor: GAUGE_FLOOR,
    });
    setSize(plan.size);
    setCut(plan.truncated);
  }, [shown]);

  const keep = Math.max(3, Math.floor(shown.length * (GAUGE_BOX / (estimateTextWidth(shown, GAUGE_BASE) || 1))));
  const visible = cut ? `${shown.slice(0, keep)}…` : shown;

  return (
    <div className="h-full rounded-card border border-line bg-surface p-4 pt-[52px] shadow-card sm:pt-4" data-card="">
      <svg viewBox="0 0 200 110" role="img" aria-label={`${label}: ${shown}`} data-part="figure" className="mx-auto block w-full max-w-[280px]">
        <title>{`${label}: ${shown}`}</title>
        {BAND_COLORS.map((color, i) => {
          const from = 180 - (i * 180) / 5;
          const to = 180 - ((i + 1) * 180) / 5;
          return (
            <path
              key={i}
              d={arcPath(from, to)}
              style={{ stroke: color }}
              strokeWidth={14}
              fill="none"
              strokeLinecap="butt"
            />
          );
        })}
        <line
          x1={CX}
          y1={CY}
          x2={needle.x}
          y2={needle.y}
          style={{ stroke: "var(--kpi-text-color)" }}
          strokeWidth={3}
          strokeLinecap="round"
        />
        <circle cx={CX} cy={CY} r={5} style={{ fill: "var(--kpi-text-color)" }} />
        <text
          ref={textRef}
          x={CX}
          y={92}
          textAnchor="middle"
          fontSize={GAUGE_BASE}
          fontWeight={700}
          fill="currentColor"
          style={{ fontSize: `${size}px` }}
        >
          {visible}
        </text>
      </svg>
      <div className="mt-2 text-center text-sm text-ink-muted" data-part="header">{label}</div>
    </div>
  );
}
