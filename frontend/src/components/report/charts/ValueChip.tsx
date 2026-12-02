import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";

/**
 * Feature 065: the value chip of a chart, rendered above everything.
 *
 * Feature 056 drew it as an absolutely-positioned child of the chart's box, so a card with
 * `overflow: hidden` cut it and a neighbouring card painted over it. It is now a portal: fixed at
 * the pointer's viewport coordinates, stacked with the `overlay` token, flipped left/up when it
 * would leave the viewport, and mounted into the surrounding dialog when the card is maximized so
 * it is not left behind when that dialog closes.
 */

const GAP = 14;
const EDGE = 8;

export function ValueChip({
  x,
  y,
  anchor,
  children,
}: {
  x: number;
  y: number;
  /** The chart's own box: where to look for the dialog the chip must live in. */
  anchor?: RefObject<HTMLElement | null>;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const element = anchor?.current;
    const dialog = element?.closest("[role=dialog]");
    setHost(dialog instanceof HTMLElement ? dialog : document.body);
  }, [anchor]);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const width = element.offsetWidth;
    const height = element.offsetHeight;
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    // Right edge: flip to the pointer's left. Bottom edge: flip above the pointer.
    let left = x + GAP;
    if (left + width > viewportW - EDGE) left = x - width - GAP;
    if (left < EDGE) left = Math.max(EDGE, viewportW - width - EDGE);
    let top = y + GAP;
    if (top + height > viewportH - EDGE) top = y - height - GAP;
    if (top < EDGE) top = EDGE;
    setAt({ left, top });
  }, [x, y, children]);

  if (!host) return null;
  return createPortal(
    <div
      ref={ref}
      data-value-chip=""
      role="status"
      className="pointer-events-none fixed z-overlay w-max max-w-[280px] rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs shadow-raised"
      style={{ left: at?.left ?? x, top: at?.top ?? y, visibility: at ? undefined : "hidden" }}
    >
      <span className="block text-ink [overflow-wrap:anywhere]">{children}</span>
    </div>,
    host,
  );
}
