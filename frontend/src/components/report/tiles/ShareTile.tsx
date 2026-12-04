import { useEffect, useRef, useState, type RefObject } from "react";
import type { KpiItem, WebComponent } from "../../../api/types";
import { localized } from "../../../lib/labels";
import { formatValue } from "../../../lib/numbers";
import { FitNumeral } from "../../../lib/useFitText";
import { useEntryAnimationKey } from "../entryAnimation";

const SEGMENT_COLORS = [
  "var(--series-1)",
  "var(--series-2)",
  "var(--series-3)",
  "var(--series-4)",
];

type Segment = {
  /** Stable identity: the metric id, or `remainder`; never the position. */
  key: string;
  label: string;
  value: number;
  color: string;
};

/** The bar keeps its 12 px floor on a short card and reaches 20 px on a tall one (feature 073). */
function barHeightFor(cardHeight: number): number {
  return Math.min(20, Math.max(12, Math.round(cardHeight / 10)));
}

/** Measured card height, so the share bar can grow into a taller row. */
function useCardHeight(ref: RefObject<HTMLDivElement | null>): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const update = () => setHeight(
      Math.floor(element.clientHeight || element.getBoundingClientRect().height),
    );
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return height;
}

export function ShareTile({ component, items, maximized = false }: {
  component: WebComponent;
  items: KpiItem[];
  /** Feature 073: the dialog header already names the card, so the tile drops its duplicate title. */
  maximized?: boolean;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const cardHeight = useCardHeight(cardRef);
  const entryKey = useEntryAnimationKey();
  const title = localized(component, "title");
  const metricIds = component.items ?? [];

  const segments: Segment[] = [];
  let total = 0;
  metricIds.forEach((id, index) => {
    const item = items.find((it) => it.metric === id);
    if (!item) return;
    const raw = item.value;
    const value = raw !== null && raw !== undefined && Number.isFinite(Number(raw)) ? Number(raw) : 0;
    total += value;
    segments.push({
      key: id,
      label: localized(item, "label"),
      value,
      color: SEGMENT_COLORS[index % SEGMENT_COLORS.length],
    });
  });

  // Feature 073: over 100 % the bar scales to the sum and there is no remainder to invent. Under
  // 100 % the declared remainder fills the rest of one hundred.
  const over = total > 100;
  if (!over && component.remainder_label) {
    const remainder = Math.max(0, 100 - total);
    if (remainder > 0) {
      segments.push({
        key: "remainder",
        label: localized(
          { label: component.remainder_label, label_en: component.remainder_label_en },
          "label",
        ),
        value: remainder,
        color: SEGMENT_COLORS[segments.length % SEGMENT_COLORS.length],
      });
    }
  }

  const denominator = over ? total : 100;
  const percentages = segments.map((segment) => {
    const share = denominator > 0 ? (segment.value / denominator) * 100 : 0;
    return {
      ...segment,
      share,
      // A tiny but real segment still paints a 2 px sliver instead of disappearing.
      minWidth: share > 0 && share < 2 ? "2px" : undefined,
      width: `${Math.min(100, Math.max(0, share))}%`,
    };
  });
  const barLabel = percentages
    .map((segment) => `${segment.label} ${formatValue(segment.value, "percent")}`)
    .join(" · ");
  const barHeight = barHeightFor(cardHeight);

  return (
    <div
      ref={cardRef}
      className="flex h-full flex-col rounded-card border border-line bg-surface p-4 shadow-card"
      data-card=""
    >
      {title && !maximized ? (
        <h2
          className="line-clamp-2 min-w-0 shrink-0 text-card-title font-semibold text-ink [overflow-wrap:anywhere]"
          data-part="header"
        >
          {title}
        </h2>
      ) : null}

      <div
        key={entryKey > 0 ? entryKey : "static"}
        className={`flex min-h-0 flex-1 flex-col justify-center gap-3${entryKey > 0 ? " chart-data-in" : ""}`}
        data-part="share"
      >
        {segments.length === 0 ? (
          <div className="text-ink-muted">—</div>
        ) : (
          <>
            <div className="flex flex-wrap items-start gap-x-4 gap-y-2" data-part="legend">
              {percentages.map((segment) => (
                <div key={segment.key} className="flex min-w-[5.5rem] flex-1 flex-col gap-0.5">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span
                      className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: segment.color }}
                    />
                    <span className="min-w-0 text-xs text-ink-muted [overflow-wrap:anywhere]">
                      {segment.label}
                    </span>
                  </div>
                  {/* Feature 067: a segment's headline number shrinks like the KPI numeral. */}
                  <FitNumeral
                    texts={[formatValue(segment.value, "percent")]}
                    className="text-xl font-bold"
                    title={formatValue(segment.value, "percent")}
                  />
                </div>
              ))}
            </div>
            <div
              className="mt-3 flex w-full overflow-hidden rounded-full"
              style={{ height: `${barHeight}px` }}
              role="img"
              aria-label={barLabel}
              data-part="figure"
              data-share-bar=""
            >
              {percentages.map((segment) => (
                <div
                  key={segment.key}
                  data-share-segment={segment.key}
                  className="h-full transition-[width] duration-200 ease-out motion-reduce:transition-none"
                  style={{
                    width: segment.width,
                    minWidth: segment.minWidth,
                    backgroundColor: segment.color,
                  }}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
