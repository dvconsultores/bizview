import { useRef, useState } from "react";
import type { ColorRole, MetricFormat } from "../../../api/types";
import { formatValue } from "../../../lib/numbers";
import { useReducedMotion } from "../../../lib/useReducedMotion";
import { usePointerChip } from "../../../lib/usePointerChip";
import { useResolvedColors } from "../../../lib/useResolvedColors";
import { useTextSizeStep } from "../../../lib/useTextSizeStep";
import { measureText } from "../../../lib/chartLabel";
import { composite, labelInk, PILL_BACKGROUND, UNKNOWN_FILL } from "../../../theme/derive";
import { useNarrowViewport } from "../../../lib/useNarrowViewport";
import { ChartCard } from "./ChartCard";
import { ValueChip } from "./ValueChip";
import { fillClass, roleAt, surfaceClass } from "../layoutRoles";
import { chartSummary, type ChartCategory, type ChartFrame, type ChartSecondary } from "./series";
import { markState, type CrossFilterState } from "../crossFilter";
import { useT } from "../../../i18n";

export interface PieChartProps {
  frame: ChartFrame;
  categories: ChartCategory[];
  values: (number | null)[];
  roles: ColorRole[];
  /** Keep the top N categories; the rest become one slice with their summed value (2–12). */
  topN: number;
  otherLabel: string;
  donut: boolean;
  format: MetricFormat;
  emptyText: string;
  /** Feature 056: `true`/`values`/`percent`/`both` prints the figure on each slice. */
  labels?: boolean | "values" | "percent" | "both";
  /** Feature 056b: the dialog gives the ring its own size instead of the card's 240 px. */
  maximized?: boolean;
  /** Feature 063: click a slice or legend entry to filter its dimension. */
  crossFilter?: CrossFilterState;
  dimension?: string;
  /**
   * Feature 067: what the legend does with negative/zero categories — `hide` (the default) leaves
   * them out entirely and the caption mentions their net figure; `list` shows up to five of them
   * plus «y N más».
   */
  negatives?: "hide" | "list";
  /** Feature 067: opens «Ver como tabla» sorted ascending so the returns come first. */
  onViewNegatives?: () => void;
}

interface Slice {
  key: string;
  label: string;
  value: number;
  role: ColorRole;
  /** Feature 063: the dimension value to filter by; absent on the grouped "otros" slice. */
  filter: string | null;
  /** Feature 065: the secondary metric of the same category (or of the grouped remainder). */
  secondaryValue?: number | null;
}

interface Negative {
  key: string;
  label: string;
  value: number;
}

const SIZE = 240;
/** The tallest ring the card draws: reserved before the first measure so nothing jumps into place. */
const RING_FLOOR = 240;
/** Before the first measurement: wide enough for the max ring, so nothing reflows when it lands. */
const FALLBACK_WIDTH = 320;
const GAP_DEG = 1;
/** Feature 067: `negatives: list` shows this many categories, then «y N más». */
const NEGATIVE_LIST_LIMIT = 5;

function point(cx: number, cy: number, radius: number, degrees: number): [number, number] {
  const radians = ((degrees - 90) * Math.PI) / 180;
  return [cx + radius * Math.cos(radians), cy + radius * Math.sin(radians)];
}

function arcPath(cx: number, cy: number, radius: number, inner: number, from: number, to: number): string {
  const large = to - from > 180 ? 1 : 0;
  const [x0, y0] = point(cx, cy, radius, from);
  const [x1, y1] = point(cx, cy, radius, to);
  if (inner <= 0) {
    return `M${cx.toFixed(1)},${cy.toFixed(1)} L${x0.toFixed(1)},${y0.toFixed(1)} A${radius.toFixed(1)},${radius.toFixed(1)} 0 ${large} 1 ${x1.toFixed(1)},${y1.toFixed(1)} Z`;
  }
  const [i1, j1] = point(cx, cy, inner, to);
  const [i0, j0] = point(cx, cy, inner, from);
  return `M${x0.toFixed(1)},${y0.toFixed(1)} A${radius.toFixed(1)},${radius.toFixed(1)} 0 ${large} 1 ${x1.toFixed(1)},${y1.toFixed(1)} L${i1.toFixed(1)},${j1.toFixed(1)} A${inner.toFixed(1)},${inner.toFixed(1)} 0 ${large} 0 ${i0.toFixed(1)},${j0.toFixed(1)} Z`;
}

/** Feature 065: one legend row's figures: `<value> (<share> %) · <secondary value> (<share> %)`. */
function figures(value: number | null | undefined, format: MetricFormat, total: number | null | undefined,
                 currency: string, secondary?: { value: number | null | undefined; format: MetricFormat;
                   total: number | null | undefined }): string {
  const primary = value === null || value === undefined ? "—" : formatValue(value, format, currency);
  const share = value !== null && value !== undefined && total
    ? ` (${formatValue((value / total) * 100, "percent")})` : "";
  const parts = [`${primary}${share}`];
  if (secondary) {
    const sv = secondary.value === null || secondary.value === undefined
      ? "—"
      : formatValue(secondary.value, secondary.format, currency);
    const ss = secondary.value !== null && secondary.value !== undefined && secondary.total
      ? ` (${formatValue((secondary.value / secondary.total) * 100, "percent")})` : "";
    parts.push(`${sv}${ss}`);
  }
  return parts.join(" · ");
}

interface LabelBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface SliceLabelPlan {
  key: string;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  pill: boolean;
  box: LabelBox;
}

function overlaps(a: LabelBox, b: LabelBox): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

/** Every corner of the label box is inside the ring (feature 068b): a label never leaves its slice. */
function insideRing(box: LabelBox, cx: number, cy: number, outer: number, inner: number): boolean {
  return [
    [box.left, box.top], [box.right, box.top],
    [box.left, box.bottom], [box.right, box.bottom],
  ].every(([x, y]) => {
    const distance = Math.hypot(x - cx, y - cy);
    return distance <= outer - 1 && distance >= inner + 1;
  });
}

/**
 * Top-N slices plus the exact remainder of the selection (feature 065).
 *
 * «Otros» is `total − Σ(top_n)`: never the rows the view's `limit` happens to have returned. When
 * that remainder is not positive there is no «Otros» slice at all. Negative categories stay out of
 * the ring and are returned separately so the legend can still list them.
 */
export function topSlices(
  categories: ChartCategory[],
  values: (number | null)[],
  topN: number,
  otherLabel: string,
  roles: ColorRole[],
  options: { total?: number | null; secondary?: ChartSecondary } = {},
): { slices: Slice[]; negatives: Negative[] } {
  const entries = categories.map((category, i) => ({
    key: category.key,
    label: category.label,
    value: values[i] ?? null,
    filter: category.value ?? null,
    secondaryValue: options.secondary?.values[i] ?? null,
  }));
  const negatives = entries
    .filter((entry): entry is typeof entry & { value: number } =>
      entry.value !== null && entry.value < 0)
    .map((entry) => ({ key: entry.key, label: entry.label, value: entry.value }));
  const usable = entries.filter((entry): entry is typeof entry & { value: number } =>
    entry.value !== null && entry.value > 0);
  const kept = usable.slice(0, Math.max(1, topN));
  const slices: Slice[] = kept.map((entry, i) => ({ ...entry, role: roleAt(roles, i) }));
  const keptSum = kept.reduce((sum, entry) => sum + entry.value, 0);
  const grand = options.total ?? (keptSum + usable.slice(kept.length)
    .reduce((sum, entry) => sum + entry.value, 0));
  const remainder = grand - keptSum;
  if (remainder > 1e-9) {
    const keptSecondary = options.secondary
      ? kept.reduce((sum, entry) => sum + (entry.secondaryValue ?? 0), 0)
      : null;
    const secondaryRemainder = options.secondary && options.secondary.total !== null
      ? options.secondary.total - (keptSecondary ?? 0)
      : null;
    slices.push({
      key: "__other__",
      label: otherLabel,
      value: remainder,
      role: roleAt(roles, kept.length),
      filter: null,
      secondaryValue: secondaryRemainder,
    });
  }
  return { slices, negatives };
}

/** Pie and donut as SVG, with a real legend so every slice is readable as text. */
export function PieChart({
  frame,
  categories,
  values,
  roles,
  topN,
  otherLabel,
  donut,
  format,
  emptyText,
  labels,
  maximized = false,
  crossFilter,
  dimension,
  negatives: negativesMode = "hide",
  onViewNegatives,
}: PieChartProps) {
  const t = useT();
  const narrow = useNarrowViewport();
  const label = chartSummary(frame);
  const reduced = useReducedMotion();
  const pointer = usePointerChip();
  const [hover, setHover] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const textStep = useTextSizeStep(svgRef);
  const colors = useResolvedColors(svgRef);
  const { slices, negatives } = topSlices(categories, values, topN, otherLabel, roles, {
    total: frame.total ?? null,
    secondary: frame.secondary,
  });
  const drawn = slices.reduce((sum, slice) => sum + slice.value, 0);
  // Feature 065: the denominator is the selection's grand total, not the drawn slices.
  const total = frame.total ?? drawn;
  const selected = dimension ? crossFilter?.filters[dimension] ?? [] : [];
  const selectMark = (additive: boolean, mark: ReturnType<typeof markState>) => {
    if (mark && dimension) crossFilter?.toggle(dimension, mark.value, additive);
  };
  const dims = (value: string | null | undefined) =>
    selected.length > 0 && value !== null && value !== undefined && !selected.includes(value);
  const secondary = frame.secondary;
  // Feature 067: the negatives are out of the ring and, by default, out of the legend too. The
  // legend is therefore at most `top_n + 1` lines (the slices and «Otros»); only `negatives: list`
  // shows up to five categories, and the card caption is the one place that names the net figure.
  const negativeSum = negatives.reduce((sum, entry) => sum + entry.value, 0);
  const negativeCaption = negatives.length > 0 && negativesMode === "hide"
    ? t.layout.negativeCaption(formatValue(negativeSum, format, frame.currency))
    : null;
  const caption = negativeCaption
    ? (
      <>
        {label}{" "}
        {onViewNegatives ? (
          <button type="button" onClick={onViewNegatives} data-negative-caption=""
                  className="underline decoration-line underline-offset-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
            {negativeCaption}
          </button>
        ) : <span>{negativeCaption}</span>}
      </>
    )
    : label;
  const listed = negativesMode === "list" ? negatives.slice(0, NEGATIVE_LIST_LIMIT) : [];
  const moreNegatives = negativesMode === "list" && negatives.length > NEGATIVE_LIST_LIMIT
    ? t.layout.moreCategories(negatives.length - NEGATIVE_LIST_LIMIT)
    : null;

  return (
    <ChartCard title={frame.title} caption={caption} signature={JSON.stringify(values)}
               maximized={maximized} minHeight={maximized ? undefined : RING_FLOOR} align="center">
      {(width, height) => {
        if (drawn <= 0) {
          // Every category is negative or missing: no ring, but the legend still lists them.
          return (
            <div className="w-full">
              <p className="text-sm text-ink-muted">{emptyText}</p>
              {listed.length > 0 ? (
                <ul className="mt-2 space-y-1 text-xs text-ink-muted" data-part="legend">
                  {listed.map((entry) => (
                    <li key={entry.key} className="flex items-center gap-2 px-1">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-sm bg-surface-2 ring-1 ring-inset ring-line" aria-hidden />
                      <span className="min-w-0 flex-1 line-clamp-2 [overflow-wrap:anywhere]">{entry.label}</span>
                      <span className="shrink-0 tabular-nums">{figures(entry.value, format, total, frame.currency)}</span>
                    </li>
                  ))}
                  {moreNegatives ? <li className="px-1">{moreNegatives}</li> : null}
                </ul>
              ) : null}
            </div>
          );
        }
        // Feature 062: the ring is the container's, never a constant and never `window`. Feature 068
        // raises the phone cap to 260 px; from 640 px the card keeps 240 px. Maximized it grows with
        // the dialog's body but stops at 60 vh and 520 px so a tall tablet does not get a ring taller
        // than the legend can sit beside.
        const box = width > 0 ? width : FALLBACK_WIDTH;
        // The dialog's body is already padded, so the maximized ring may take the whole measured
        // width; the card keeps a 32 px gutter so the ring never touches its border.
        // Feature 068: on a phone the ring is min(card content, 260 px); from 640 px the verified
        // desktop size is unchanged. Both use the card's measured content width, never `window`.
        const size = maximized
          ? Math.min(Math.max(200, box), Math.round((height > 0 ? height : box) * 0.6), 520)
          : narrow
            ? Math.min(260, Math.max(120, box))
            : Math.min(SIZE, Math.max(120, box - 32));
        const radius = size / 2 - 4;
        const inner = donut ? radius * 0.55 : 0;
        const stepOffset = textStep === "muy_grande" ? 2 : textStep === "grande" ? 1 : 0;
        const labelFontSize = Math.min(18, (maximized ? 14 : narrow ? 12 : 13) + stepOffset);
        const labelRadius = inner > 0 ? radius * 0.78 : radius * 0.62;
        const thickness = radius - inner;
        const labelPlans: SliceLabelPlan[] = [];
        if (labels && total > 0 && colors) {
          let cursor = 0;
          for (const slice of slices) {
            const sweep = (slice.value / drawn) * 360;
            const from = cursor;
            cursor += sweep;
            const mid = slices.length === 1 ? 0 : from + sweep / 2;
            const percent = formatValue((slice.value / total) * 100, "percent");
            const value = formatValue(slice.value, format, frame.currency);
            const text = labels === "percent"
              ? percent
              : labels === "both" ? `${value} · ${percent}` : value;
            const width = measureText(text, labelFontSize, 600);
            const height = labelFontSize;
            const arc = (sweep / 360) * 2 * Math.PI * labelRadius;
            if (arc < width + 6 || thickness < height + 4) continue;
            const [x, y] = point(size / 2, size / 2, labelRadius, mid);
            const box: LabelBox = {
              left: x - width / 2 - 3,
              right: x + width / 2 + 3,
              top: y - height / 2 - 2,
              bottom: y + height / 2 + 2,
            };
            if (!insideRing(box, size / 2, size / 2, radius, inner)) continue;
            if (labelPlans.some((plan) => overlaps(plan.box, box))) continue;
            const dimmed = (hover !== null && hover !== slice.key) || dims(slice.filter);
            const fill = colors.fills[slice.key] ?? UNKNOWN_FILL;
            const ink = labelInk(composite(fill, colors.surface, dimmed ? 0.7 : 1),
                                colors.onDark, colors.onLight);
            labelPlans.push({
              key: slice.key, text, x, y, width, height,
              color: ink.color, pill: ink.pill, box,
            });
          }
        }
        let angle = 0;
        return (
          <div className="flex w-full flex-col items-center gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative shrink-0" ref={pointer.ref} onPointerMove={pointer.onPointerMove}
                 onPointerLeave={() => { pointer.onPointerLeave(); setHover(null); }}>
            <svg
              ref={svgRef}
              width={size}
              height={size}
              viewBox={`0 0 ${size} ${size}`}
              role={crossFilter?.enabled && dimension ? "group" : label ? "img" : undefined}
              aria-label={label}
              className="shrink-0"
              data-part="figure"
            >
              {slices.length === 1 ? (
                // A 360° arc has coincident endpoints, which SVG draws as nothing: use a circle.
                <>
                  <circle cx={size / 2} cy={size / 2} r={radius} className={fillClass(slices[0].role)}
                          data-fill-key={slices[0].key}
                          role={markState(crossFilter, dimension, slices[0].filter) ? "button" : undefined}
                          tabIndex={markState(crossFilter, dimension, slices[0].filter) ? 0 : undefined}
                          aria-pressed={markState(crossFilter, dimension, slices[0].filter)?.selected}
                          onClick={(event) => selectMark(event.ctrlKey || event.metaKey,
                                                         markState(crossFilter, dimension, slices[0].filter))} />
                  {inner > 0 ? <circle cx={size / 2} cy={size / 2} r={inner} className="fill-surface" /> : null}
                </>
              ) : null}
              {(slices.length === 1 ? [] : slices).map((slice) => {
                const sweep = (slice.value / drawn) * 360;
                const from = angle;
                const to = Math.max(angle + GAP_DEG, angle + sweep);
                angle += sweep;
                const mark = markState(crossFilter, dimension, slice.filter);
                const dim = hover !== null && hover !== slice.key;
                return (
                  <g key={slice.key}
                     onPointerEnter={() => setHover(slice.key)}
                     onPointerLeave={() => setHover((current) => (current === slice.key ? null : current))}
                     role={mark ? "button" : undefined}
                     tabIndex={mark ? 0 : undefined}
                     aria-pressed={mark ? mark.selected : undefined}
                     aria-label={mark ? slice.label : undefined}
                     className={mark ? "cursor-pointer focus-visible:outline-none" : undefined}
                     onClick={(event) => selectMark(event.ctrlKey || event.metaKey, mark)}
                     onKeyDown={(event) => {
                       if (!mark || (event.key !== "Enter" && event.key !== " ")) return;
                       event.preventDefault();
                       selectMark(event.ctrlKey || event.metaKey, mark);
                     }}>
                    <title>{`${slice.label}: ${figures(slice.value, format, total, frame.currency,
                      secondary ? { value: slice.secondaryValue, format: secondary.format,
                        total: secondary.total } : undefined)}`}</title>
                    <path
                      d={arcPath(size / 2, size / 2, radius, inner, from, to)}
                      className={fillClass(slice.role)}
                      data-fill-key={slice.key}
                      stroke={mark?.selected ? "var(--focus)" : undefined}
                      strokeWidth={mark?.selected ? 2 : undefined}
                      opacity={dim || dims(slice.filter) ? 0.7 : 1}
                      style={{
                        transition: reduced ? "opacity 150ms" : "opacity 150ms, transform 150ms",
                        transformBox: "fill-box",
                        transformOrigin: "center",
                        transform: hover === slice.key && !reduced ? "scale(1.03)" : undefined,
                      }}
                    />
                  </g>
                );
              })}
              {labelPlans.map((plan) => (
                <g key={`label-${plan.key}`} data-slice-label={plan.key} pointerEvents="none">
                  {plan.pill ? (
                    <rect x={plan.x - plan.width / 2 - 4} y={plan.y - plan.height / 2 - 3}
                          width={plan.width + 8} height={plan.height + 6} rx={4}
                          fill={PILL_BACKGROUND} data-slice-pill="" />
                  ) : null}
                  <text x={plan.x} y={plan.y} textAnchor="middle" dominantBaseline="central"
                        fontSize={labelFontSize} fontWeight={600} fill={plan.color}
                        className="chart-slice-label tabular-nums"
                        data-slice-label-text="">{plan.text}</text>
                </g>
              ))}
            </svg>
            {(() => {
              const slice = slices.find((entry) => entry.key === hover);
              if (!slice || !pointer.at) return null;
              const hint = markState(crossFilter, dimension, slice.filter)?.selected
                ? t.reportParams.clickToRemoveFilter : t.reportParams.clickToFilter;
              return (
                <ValueChip x={pointer.at.x} y={pointer.at.y} anchor={pointer.ref}>
                  {slice.label} · {figures(slice.value, format, total, frame.currency,
                    secondary ? { value: slice.secondaryValue, format: secondary.format,
                      total: secondary.total } : undefined)} · {hint}
                </ValueChip>
              );
            })()}
            </div>
            <ul className="chart-legend-text w-full min-w-0 space-y-1.5 text-sm" data-part="legend">
              {slices.map((slice) => {
                const mark = markState(crossFilter, dimension, slice.filter);
                return (
                  <li key={slice.key}
                      className={`flex items-center gap-2 ${hover === slice.key ? "text-ink" : ""}`}
                      onPointerEnter={() => setHover(slice.key)}
                      onPointerLeave={() => setHover((current) => (current === slice.key ? null : current))}>
                    <button
                      type="button"
                      disabled={!mark}
                      aria-pressed={mark ? mark.selected : undefined}
                      onClick={(event) => selectMark(event.ctrlKey || event.metaKey, mark)}
                      className={`flex min-h-[32px] w-full items-center gap-2 rounded-lg px-1 text-left ${mark ? "cursor-pointer hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus" : "cursor-default"} ${dims(slice.filter) ? "opacity-60" : ""}`}
                    >
                      <span className={`${surfaceClass(slice.role)} h-2.5 w-2.5 shrink-0 rounded-sm`} aria-hidden />
                      <span className="line-clamp-2 min-w-0 flex-1 [overflow-wrap:anywhere] text-ink-2">{slice.label}</span>
                      <span className="shrink-0 text-right tabular-nums text-ink-muted">
                        {figures(slice.value, format, total, frame.currency,
                          secondary ? { value: slice.secondaryValue, format: secondary.format,
                            total: secondary.total } : undefined)}
                      </span>
                    </button>
                  </li>
                );
              })}
              {/* Feature 067: `negatives: list` keeps the detail, capped at five lines plus
                  «y N más»; the default hides it and the caption names the net figure. */}
              {listed.map((entry) => (
                <li key={entry.key} className="flex items-center gap-2 px-1 text-xs text-ink-muted">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-sm bg-surface-2 ring-1 ring-inset ring-line" aria-hidden />
                  <span className="line-clamp-2 min-w-0 flex-1 [overflow-wrap:anywhere]">{entry.label}</span>
                  <span className="shrink-0 tabular-nums">
                    {figures(entry.value, format, total, frame.currency)}
                  </span>
                </li>
              ))}
              {moreNegatives ? (
                <li className="px-1 text-xs text-ink-muted">{moreNegatives}</li>
              ) : null}
            </ul>
          </div>
        );
      }}
    </ChartCard>
  );
}
