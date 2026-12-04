import { useRef, type ReactNode } from "react";
import { Card } from "../../Card";
import { CHART_MIN_HEIGHT, useChartWidth } from "./chartScale";
import { useChartHeight } from "./chartScale";
import { surfaceClass } from "../layoutRoles";
import { CardActionsSlot } from "../CardActions";
import type { ChartSeries } from "./series";
import { useEntryAnimationKey } from "../entryAnimation";

/** Card chrome and measured width shared by the layout's charts: `children` receives the width in
 * px to draw with, so every kind stays responsive through the same measuring path. */
export function ChartCard({
  title,
  legend,
  caption,
  maximized = false,
  minHeight = CHART_MIN_HEIGHT,
  align = "end",
  children,
}: {
  title: string;
  legend?: ReactNode;
  /** Feature 067: the caption may carry the «ver la tabla» button, so it is a node. */
  caption?: ReactNode;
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
  // Feature 073: only a reader's own change bumps this key; a background refresh keeps the node.
  const entryKey = useEntryAnimationKey();
  const width = useChartWidth(ref);
  // Feature 056: the drawing area's height too, so a chart with few categories fills its card
  // instead of keeping a fixed 200 px and leaving the rest empty.
  const height = useChartHeight(ref);

  return (
    <Card className={`flex h-full min-h-0 flex-col ${maximized ? "border-0 p-0 shadow-none" : "p-5 sm:p-6"}`}
          data-card="" data-maximized={maximized ? "" : undefined}>
      {maximized ? null : (
        <div className="flex items-start justify-between gap-2">
          {/* Convergence of 056/064: the title keeps the remaining width (two lines, never under
              the toolbar) and the compact actions sit beside it, in flow. */}
          <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-1" data-part="header">
            <h2 className="line-clamp-2 min-w-0 text-card-title font-semibold text-ink [overflow-wrap:anywhere]">{title}</h2>
            {legend ? <div className="chart-legend-text-sm text-xs text-ink-muted">{legend}</div> : null}
          </div>
          <CardActionsSlot />
        </div>
      )}
      <figure className={`flex flex-col ${maximized ? "min-h-0 flex-1" : "mt-[12px] flex-none sm:min-h-0 sm:flex-1"}`}>
        {/* Feature 068: below 640 px the measured box is in flow (no flex growth, no height cap):
            the pie's ring + 11-row legend used to overflow the cap and print over header/caption.
            From 640 px the chart keeps its flexible, capped drawing area. */}
        <div ref={ref}
             className={`flex w-full ${maximized
               ? "min-h-0 flex-1"
               : "flex-none sm:min-h-0 sm:max-h-[min(70vh,640px)] sm:flex-1"} ${align === "center" ? "items-center" : "items-end"}`}
             style={{ minHeight }}>
          {width > 0 ? (
            <div key={entryKey > 0 ? entryKey : "static"}
                 className={`w-full${entryKey > 0 ? " chart-data-in" : ""}`}>
              {children(width, height)}
            </div>
          ) : null}
        </div>
        {caption ? <figcaption className="mt-[12px] text-xs text-ink-muted [overflow-wrap:anywhere]"
                                data-part="caption">{caption}</figcaption> : null}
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
