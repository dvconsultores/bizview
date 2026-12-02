import { useRef, type ReactNode } from "react";
import { Card } from "../../Card";
import { CHART_MIN_HEIGHT, useChartWidth } from "./chartScale";
import { useChartHeight } from "./chartScale";
import { surfaceClass } from "../layoutRoles";
import type { ChartSeries } from "./series";

/** Card chrome and measured width shared by the layout's charts: `children` receives the width in
 * px to draw with, so every kind stays responsive through the same measuring path. */
export function ChartCard({
  title,
  legend,
  caption,
  signature,
  maximized = false,
  minHeight = CHART_MIN_HEIGHT,
  align = "end",
  children,
}: {
  title: string;
  legend?: ReactNode;
  /** Feature 067: the caption may carry the «ver la tabla» button, so it is a node. */
  caption?: ReactNode;
  /** Feature 030 (FR-004): the data the chart draws; a change replays a ≤300 ms fade so a filter
   * update is visible without morphing geometry. `prefers-reduced-motion` removes it. */
  signature?: string;
  /** Feature 056b: the dialog's header already shows the title, so the card drops its own chrome. */
  maximized?: boolean;
  /** Feature 062: a kind whose drawing has a floor of its own (a 240 px ring), reserved before the
   * first measurement so the card does not grow when the data lands. */
  minHeight?: number;
  /** Feature 064: a ring is centred in its card; bar and line charts keep their baseline at the bottom. */
  align?: "end" | "center";
  children: (width: number, height: number) => ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const width = useChartWidth(ref);
  // Feature 056: the drawing area's height too, so a chart with few categories fills its card
  // instead of keeping a fixed 200 px and leaving the rest empty.
  const height = useChartHeight(ref);

  return (
    <Card className={`flex h-full min-h-0 flex-col ${maximized ? "border-0 p-0 shadow-none" : "p-5 sm:p-6"}`}
          data-maximized={maximized ? "" : undefined}>
      {maximized ? null : (
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h2 className="min-w-0 text-card-title font-semibold text-ink [overflow-wrap:anywhere]">{title}</h2>
          {legend ? <p className="chart-legend-text-sm text-xs text-ink-muted">{legend}</p> : null}
        </div>
      )}
      <figure className={`flex min-h-0 flex-1 flex-col ${maximized ? "" : "mt-3"}`}>
        {/* Feature 065: an explicit cap so the drawing never grows on a flex item that has no
            height of its own; the chart's own height is clamped below this ceiling. */}
        <div ref={ref}
             className={`flex w-full min-h-0 flex-1 ${align === "center" ? "items-center" : "items-end"}`}
             style={{ flex: "1 1 auto", minHeight,
                      maxHeight: maximized ? undefined : "min(70vh, 640px)" }}>
          {width > 0 ? (
            <div key={signature} className="chart-data-in w-full">
              {children(width, height)}
            </div>
          ) : null}
        </div>
        {caption ? <figcaption className="mt-2 text-xs text-ink-muted [overflow-wrap:anywhere]">{caption}</figcaption> : null}
      </figure>
    </Card>
  );
}

/** Series legend with the role the chart actually draws. */
export function ChartLegend({ series }: { series: ChartSeries[] }) {
  if (series.length < 2) return null;
  return (
    <ul className="chart-legend-text-sm flex flex-wrap items-center gap-x-3 gap-y-1">
      {series.map((item) => (
        <li key={item.id} className="flex min-w-0 items-center gap-1.5">
          <span className={`${surfaceClass(item.role)} h-2.5 w-2.5 shrink-0 rounded-sm`} aria-hidden />
          <span className="[overflow-wrap:anywhere]">{item.label}</span>
        </li>
      ))}
    </ul>
  );
}
