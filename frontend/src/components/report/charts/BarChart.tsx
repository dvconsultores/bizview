import { useRef, useState } from "react";
import type { BarOrientation } from "../../../api/types";
import { formatCompact, formatValue } from "../../../lib/numbers";
import { LABEL_ABOVE, fitLabel, labelColumn, measureText, trimLabel } from "../../../lib/chartLabel";
import { useReducedMotion } from "../../../lib/useReducedMotion";
import { usePointerChip } from "../../../lib/usePointerChip";
import { useNarrowViewport } from "../../../lib/useNarrowViewport";
import { useResolvedColors } from "../../../lib/useResolvedColors";
import { useTextSizeStep } from "../../../lib/useTextSizeStep";
import { composite, labelInk, PILL_BACKGROUND, UNKNOWN_FILL } from "../../../theme/derive";
import type { TextSize } from "../../../api/types";
import { ValueChip } from "./ValueChip";
import { BottomLabels } from "./ChartAxes";
import { ChartCard, ChartLegend } from "./ChartCard";
import {
  CHART_HEIGHT,
  CHART_MIN_HEIGHT,
  PAD,
  axisLabelIndexes,
  chartScale,
  niceTicks,
  valueRange,
} from "./chartScale";
import { fillClass } from "../layoutRoles";
import { chartSummary, type ChartCategory, type ChartFrame, type ChartSeries } from "./series";
import { markState, type CrossFilterState } from "../crossFilter";
import { useT } from "../../../i18n";

export interface BarChartProps {
  frame: ChartFrame;
  categories: ChartCategory[];
  series: ChartSeries[];
  orientation: BarOrientation;
  stacked: boolean;
  /** Feature 056: print the value at the end of each bar, hiding the ones that do not fit. */
  labels?: boolean;
  /** Feature 056b: the card is drawn in the dialog, so its labels get the dialog's width. */
  maximized?: boolean;
  /** Feature 063: click a bar to filter its dimension. */
  crossFilter?: CrossFilterState;
  dimension?: string;
}

/** Feature 065: a horizontal bar never stretches. The band is clamped; the row adds its gap. */
const BAR_BAND_MIN = 12;
const BAR_BAND_MAX = 28;
const ROW_GAP = 8;
/** Phone layout: the label line over its bar needs its own room (feature 056, FR-005). */
const ROW_ABOVE_GAP = 22;
/** Feature 065: the same guard for vertical bars, in pixels of width. */
const VERTICAL_BAR_MAX = 72;

/** Bars as SVG: vertical or horizontal, grouped or stacked (feature 026, research R5). */
export function BarChart({ frame, categories, series, orientation, stacked, labels,
                          maximized = false, crossFilter, dimension }: BarChartProps) {
  const label = chartSummary(frame);
  const drawn = series.filter((entry) => entry.values.some((value) => value !== null));

  return (
    <ChartCard
      title={frame.title}
      legend={<ChartLegend series={drawn} />}
      caption={label}
      signature={JSON.stringify([stacked, categories.length, drawn.map((entry) => [entry.id, entry.values])])}
      maximized={maximized}
    >
      {(width, available) =>
        orientation === "horizontal" ? (
          <HorizontalBars width={width} height={Math.max(CHART_MIN_HEIGHT, available)}
                          categories={categories} series={drawn} stacked={stacked}
                          label={label} labels={labels} frame={frame} maximized={maximized}
                          crossFilter={crossFilter} dimension={dimension} />
        ) : (
          <VerticalBars width={width} categories={categories} series={drawn} stacked={stacked}
                        label={label} labels={labels} frame={frame} maximized={maximized}
                        crossFilter={crossFilter} dimension={dimension} />
        )
      }
    </ChartCard>
  );
}

/** Feature 065: the hovered element's figures, with every share over the selection's total. */
function parts(category: ChartCategory, entry: ChartSeries, index: number, frame: ChartFrame) {
  const value = entry.values[index];
  if (value === null || value === undefined) return null;
  // A payload cached before feature 065 has no `total`; the series sum is then the best base.
  const total = frame.total ?? entry.values.reduce<number>((sum, v) => sum + (v ?? 0), 0);
  const share = total ? (value / total) * 100 : null;
  const secondary = frame.secondary;
  const secondaryValue = secondary ? secondary.values[index] : null;
  const secondaryShare = secondary && secondary.total && secondaryValue !== null
    && secondaryValue !== undefined
    ? (secondaryValue / secondary.total) * 100
    : null;
  const primary = `${formatValue(value, entry.format, frame.currency)}`
    + (share === null ? "" : ` (${formatValue(share, "percent")})`);
  const second = secondary
    ? `${secondary.label} ${secondaryValue === null || secondaryValue === undefined
      ? "—" : formatValue(secondaryValue, secondary.format, frame.currency)}`
      + (secondaryShare === null ? "" : ` (${formatValue(secondaryShare, "percent")})`)
    : null;
  return {
    name: trimLabel(category.label),
    text: [primary, second].filter(Boolean).join(" · "),
  };
}

function labelSize(maximized: boolean, narrow: boolean, step: TextSize): number {
  const offset = step === "muy_grande" ? 2 : step === "grande" ? 1 : 0;
  return Math.min(18, (maximized ? 14 : narrow ? 12 : 13) + offset);
}

/** Feature 068b: a value inside a bar, readable on the bar's own fill. The caller has already
 * checked that the text fits the bar; the pill is the last resort when neither ink reaches 4.5:1. */
function InsideBarValue({ x, y, text, width, height, color, pill, fontSize }: {
  x: number;
  y: number;
  text: string;
  width: number;
  height: number;
  color: string;
  pill: boolean;
  fontSize: number;
}) {
  return (
    <g data-bar-label="" pointerEvents="none">
      {pill ? (
        <rect x={x - width / 2 - 4} y={y - height / 2 - 3} width={width + 8} height={height + 6}
              rx={4} fill={PILL_BACKGROUND} data-bar-pill="" />
      ) : null}
      <text x={x} y={y} textAnchor="middle" dominantBaseline="central" fontSize={fontSize}
            fontWeight={600} fill={color} className="tabular-nums" data-bar-label-text="">
        {text}
      </text>
    </g>
  );
}

function VerticalBars({
  width, categories, series, stacked, label, labels, frame, maximized = false,
  crossFilter, dimension,
}: {
  width: number;
  categories: ChartCategory[];
  series: ChartSeries[];
  stacked: boolean;
  label?: string;
  labels?: boolean;
  frame: ChartFrame;
  maximized?: boolean;
  crossFilter?: CrossFilterState;
  dimension?: string;
}) {
  const t = useT();
  const reduced = useReducedMotion();
  const pointer = usePointerChip();
  const [hover, setHover] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const colors = useResolvedColors(svgRef);
  const fontPx = labelSize(maximized, useNarrowViewport(), useTextSizeStep(svgRef));
  const scale = chartScale(series.flatMap((entry) => entry.values), categories.length, width);
  const count = Math.max(1, categories.length);
  const step = scale.innerW / count;
  // Feature 065: a vertical bar has a ceiling too, so a card with one category does not draw a block.
  const group = Math.min(step * (count > 6 ? 0.8 : 0.62), VERTICAL_BAR_MAX);
  const bar = stacked ? group : Math.max(1, group / Math.max(1, series.length));
  const base = scale.y(0);
  const center = (i: number) => PAD.left + i * step + step / 2;
  const hovered = hover === null ? null : parts(categories[hover], series[0], hover, frame);

  const selected = dimension ? crossFilter?.filters[dimension] ?? [] : [];
  const selectMark = (additive: boolean, mark: ReturnType<typeof markState>) => {
    if (mark && dimension) crossFilter?.toggle(dimension, mark.value, additive);
  };
  const dims = (value: string | null | undefined) =>
    selected.length > 0 && value !== null && value !== undefined && !selected.includes(value);
  return (
    <div className="relative" ref={pointer.ref} onPointerMove={pointer.onPointerMove}
         onPointerLeave={() => { pointer.onPointerLeave(); setHover(null); }}>
      <svg ref={svgRef} width={width} height={CHART_HEIGHT}
             role={crossFilter?.enabled && dimension ? "group" : label ? "img" : undefined}
             aria-label={label} className="block" data-part="figure">
        <ValueGrid scale={scale} width={width} />
        {categories.map((category, i) => {
          let positive = 0;
          let negative = 0;
          const dim = hover !== null && hover !== i;
          const mark = markState(crossFilter, dimension, category.value);
          return (
            <g key={category.key}
               onPointerEnter={() => setHover(i)}
               onPointerLeave={() => setHover((current) => (current === i ? null : current))}
               role={mark ? "button" : undefined}
               tabIndex={mark ? 0 : undefined}
               aria-pressed={mark ? mark.selected : undefined}
               aria-label={mark ? `${category.label}` : undefined}
               className={mark ? "cursor-pointer focus-visible:outline-none" : undefined}
               onClick={(event) => selectMark(event.ctrlKey || event.metaKey, mark)}
               onKeyDown={(event) => {
                 if (!mark || (event.key !== "Enter" && event.key !== " ")) return;
                 event.preventDefault();
                 selectMark(event.ctrlKey || event.metaKey, mark);
               }}>
              <title>{`${trimLabel(category.label)}: ${formatValue(series[0]?.values[i], series[0]?.format, frame.currency)}`}</title>
              {series.map((entry, j) => {
                const value = entry.values[i];
                if (value === null || value === undefined) return null;
                const from = stacked ? (value >= 0 ? positive : negative) : 0;
                const to = from + value;
                if (stacked) {
                  if (value >= 0) positive = to;
                  else negative = to;
                }
                const x = stacked ? center(i) - group / 2 : center(i) - group / 2 + j * bar;
                const y = Math.min(scale.y(from), scale.y(to));
                const h = Math.max(0, Math.abs(scale.y(from) - scale.y(to)));
                return (
                  <rect
                    key={entry.id}
                    x={x}
                    y={y}
                    width={Math.max(1, stacked ? group : bar - 2)}
                    height={h}
                    className={fillClass(entry.role)}
                    data-fill-key={`${category.key}-${entry.id}`}
                    stroke={mark?.selected ? "var(--focus)" : undefined}
                    strokeWidth={mark?.selected ? 2 : undefined}
                    opacity={dim || dims(category.value) ? 0.7 : 1}
                    style={{
                      transition: reduced ? "opacity 150ms" : "opacity 150ms, transform 150ms",
                      transformBox: "fill-box",
                      transformOrigin: "center",
                      transform: hover === i && !reduced ? "scale(1.03)" : undefined,
                    }}
                  />
                );
              })}
              {(() => {
                const value = series[0]?.values[i];
                if (!labels || value === null || value === undefined || !colors) return null;
                const text = formatCompact(value);
                const barWidth = Math.max(1, stacked ? group : bar - 2);
                const barHeight = Math.abs(base - scale.y(value));
                const width = measureText(text, fontPx, 600);
                if (barHeight < fontPx + 4 || barWidth < width + 6) return null;
                const dimmed = dim || dims(category.value);
                const fill = colors.fills[`${category.key}-${series[0]?.id}`] ?? UNKNOWN_FILL;
                const ink = labelInk(composite(fill, colors.surface, dimmed ? 0.7 : 1),
                                    colors.onDark, colors.onLight);
                const y = (base + scale.y(value)) / 2;
                return <InsideBarValue x={center(i)} y={y} text={text} width={width}
                                      height={fontPx} color={ink.color} pill={ink.pill}
                                      fontSize={fontPx} />;
              })()}
            </g>
          );
        })}
        <BottomLabels
          indexes={axisLabelIndexes(categories.length)}
          x={center}
          height={CHART_HEIGHT}
          labelAt={(i) => fitLabel(trimLabel(categories[i]?.label ?? ""), step - 6)}
        />
      </svg>
      {hovered && pointer.at ? (
        <ValueChip x={pointer.at.x} y={pointer.at.y} anchor={pointer.ref}>
          {[hovered.name, hovered.text,
            markState(crossFilter, dimension, categories[hover ?? 0]?.value)?.selected
              ? t.reportParams.clickToRemoveFilter : t.reportParams.clickToFilter]
            .filter(Boolean).join(" · ")}
        </ValueChip>
      ) : null}
    </div>
  );
}

function HorizontalBars({
  width, height, categories, series, stacked, label, labels, frame, maximized = false,
  crossFilter, dimension,
}: {
  width: number;
  height: number;
  categories: ChartCategory[];
  series: ChartSeries[];
  stacked: boolean;
  label?: string;
  labels?: boolean;
  frame: ChartFrame;
  maximized?: boolean;
  crossFilter?: CrossFilterState;
  dimension?: string;
}) {
  const t = useT();
  const reduced = useReducedMotion();
  const pointer = usePointerChip();
  const [hover, setHover] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const colors = useResolvedColors(svgRef);
  const fontPx = labelSize(maximized, useNarrowViewport(), useTextSizeStep(svgRef));
  const above = width < LABEL_ABOVE;
  const count = Math.max(1, categories.length);
  // Feature 065: rows × band + gaps, with the band clamped and the plot capped by the card. The
  // Firefox defect was a percentage height inside an auto-height flex item: with the card taller
  // than its content the rows ate the measured height and the bars became blocks.
  const gap = above ? ROW_ABOVE_GAP : ROW_GAP;
  const available = height > 0 ? height : PAD.top + PAD.bottom + count * (BAR_BAND_MIN + gap);
  const ideal = Math.max(1, (available - PAD.top - PAD.bottom) / count);
  const band = Math.min(BAR_BAND_MAX, Math.max(BAR_BAND_MIN, ideal - gap));
  const row = band + gap;
  const natural = PAD.top + PAD.bottom + count * row;
  const chartHeight = natural;
  // Feature 056: the column is measured from the real font, up to 220 px and 40 % of the chart.
  const left = above ? 8 : labelColumn(width, categories.map((c) => c.label), { maximized });
  const innerW = Math.max(1, width - left - PAD.right - (labels ? 56 : 8));
  const [lo, hi] = valueRange(series.flatMap((entry) => entry.values));
  const ticks = niceTicks(lo, hi);
  const span = (ticks[ticks.length - 1] - ticks[0]) || 1;
  const xOf = (value: number) => left + ((value - ticks[0]) / span) * innerW;
  const zero = xOf(0);
  const bar = stacked ? band : Math.max(1, band / Math.max(1, series.length));
  const axisLine = chartHeight - PAD.bottom + 14;
  const hovered = hover === null ? null : parts(categories[hover], series[0], hover, frame);
  const selected = dimension ? crossFilter?.filters[dimension] ?? [] : [];
  const selectMark = (additive: boolean, mark: ReturnType<typeof markState>) => {
    if (mark && dimension) crossFilter?.toggle(dimension, mark.value, additive);
  };
  const dims = (value: string | null | undefined) =>
    selected.length > 0 && value !== null && value !== undefined && !selected.includes(value);

  return (
    <div className="relative max-h-full w-full overflow-y-auto" ref={pointer.ref}
         onPointerMove={pointer.onPointerMove}
         onPointerLeave={() => { pointer.onPointerLeave(); setHover(null); }}>
      <svg ref={svgRef} width={width} height={chartHeight}
             role={crossFilter?.enabled && dimension ? "group" : label ? "img" : undefined}
             aria-label={label} className="block" data-part="figure">
        {!above ? (
          <>
            {ticks.map((tick) => (
              <g key={tick}>
                <line x1={xOf(tick)} x2={xOf(tick)} y1={PAD.top} y2={chartHeight - PAD.bottom}
                      className={tick === 0 ? "stroke-chart-axis" : "stroke-chart-grid"} />
                <text x={xOf(tick)} y={axisLine} textAnchor="middle" fontSize="11" className="fill-chart-label chart-axis-text">
                  {formatCompact(tick)}
                </text>
              </g>
            ))}
            <line x1={left - 2} x2={left - 2} y1={PAD.top} y2={chartHeight - PAD.bottom} className="stroke-chart-axis" />
          </>
        ) : null}
        {categories.map((category, i) => {
          const center = above ? PAD.top + i * row + row / 2 + 8 : PAD.top + i * row + row / 2;
          let accumulated = 0;
          const dim = hover !== null && hover !== i;
          const mark = markState(crossFilter, dimension, category.value);
          return (
            <g key={category.key}
               onPointerEnter={() => setHover(i)}
               onPointerLeave={() => setHover((current) => (current === i ? null : current))}
               role={mark ? "button" : undefined}
               tabIndex={mark ? 0 : undefined}
               aria-pressed={mark ? mark.selected : undefined}
               aria-label={mark ? `${category.label}` : undefined}
               className={mark ? "cursor-pointer focus-visible:outline-none" : undefined}
               onClick={(event) => selectMark(event.ctrlKey || event.metaKey, mark)}
               onKeyDown={(event) => {
                 if (!mark || (event.key !== "Enter" && event.key !== " ")) return;
                 event.preventDefault();
                 selectMark(event.ctrlKey || event.metaKey, mark);
               }}>
              <title>{`${trimLabel(category.label)}: ${formatValue(series[0]?.values[i], series[0]?.format, frame.currency)}`}</title>
              {above ? (
                <text x={4} y={center - row / 2 + 11} fontSize="11" textAnchor="start" className="fill-chart-label chart-axis-text">
                  {category.label}
                </text>
              ) : (
                <text x={left - 8} y={center + 4} textAnchor="end" fontSize="11" className="fill-chart-label chart-axis-text">
                  {fitLabel(trimLabel(category.label), left - 14)}
                </text>
              )}
              {series.map((entry, j) => {
                const value = entry.values[i];
                if (value === null || value === undefined) return null;
                const start = xOf(accumulated);
                if (stacked) accumulated += value;
                const from = stacked ? start : zero;
                const to = stacked ? xOf(accumulated) : xOf(value);
                const barHeight = stacked ? (above ? 12 : bar) : Math.max(1, (above ? 12 : bar) - 2);
                const y = above
                  ? center + row / 2 - 8 - barHeight
                  : stacked ? center - bar / 2 : center - (series.length * bar) / 2 + j * bar;
                return (
                  <rect
                    key={entry.id}
                    x={Math.min(from, to)}
                    y={y}
                    width={Math.max(1, Math.abs(to - from))}
                    height={barHeight}
                    className={fillClass(entry.role)}
                    data-fill-key={`${category.key}-${entry.id}`}
                    stroke={mark?.selected ? "var(--focus)" : undefined}
                    strokeWidth={mark?.selected ? 2 : undefined}
                    opacity={dim || dims(category.value) ? 0.7 : 1}
                    style={{
                      transition: reduced ? "opacity 150ms" : "opacity 150ms, transform 150ms",
                      transformBox: "fill-box",
                      transformOrigin: "center",
                      transform: hover === i && !reduced ? "scale(1.03)" : undefined,
                    }}
                  />
                );
              })}
              {(() => {
                const first = series[0];
                const value = first?.values[i];
                if (!labels || value === null || value === undefined || !colors) return null;
                const text = formatCompact(value);
                const from = zero;
                const to = xOf(value);
                const barWidth = Math.abs(to - from);
                const barHeight = stacked ? (above ? 12 : bar) : Math.max(1, (above ? 12 : bar) - 2);
                const width = measureText(text, fontPx, 600);
                if (barWidth < width + 6 || barHeight < fontPx + 4) return null;
                const dimmed = dim || dims(category.value);
                const fill = colors.fills[`${category.key}-${first?.id}`] ?? UNKNOWN_FILL;
                const ink = labelInk(composite(fill, colors.surface, dimmed ? 0.7 : 1),
                                    colors.onDark, colors.onLight);
                return <InsideBarValue x={(from + to) / 2} y={center} text={text} width={width}
                                      height={fontPx} color={ink.color} pill={ink.pill}
                                      fontSize={fontPx} />;
              })()}
            </g>
          );
        })}
      </svg>
      {hovered && pointer.at ? (
        <ValueChip x={pointer.at.x} y={pointer.at.y} anchor={pointer.ref}>
          {[hovered.name, hovered.text,
            markState(crossFilter, dimension, categories[hover ?? 0]?.value)?.selected
              ? t.reportParams.clickToRemoveFilter : t.reportParams.clickToFilter]
            .filter(Boolean).join(" · ")}
        </ValueChip>
      ) : null}
    </div>
  );
}

/** Ticks and grid lines of a vertical bar chart (the same grammar as the line charts). */
function ValueGrid({ scale, width }: { scale: ReturnType<typeof chartScale>; width: number }) {
  return (
    <>
      {scale.ticks.map((tick) => (
        <g key={tick}>
          <line
            x1={PAD.left}
            x2={width - PAD.right}
            y1={scale.y(tick)}
            y2={scale.y(tick)}
            className={tick === 0 ? "stroke-chart-axis" : "stroke-chart-grid"}
          />
          <text x={PAD.left - 6} y={scale.y(tick) + 4} textAnchor="end" fontSize="11" className="fill-chart-label chart-axis-text">
            {formatCompact(tick)}
          </text>
        </g>
      ))}
    </>
  );
}
