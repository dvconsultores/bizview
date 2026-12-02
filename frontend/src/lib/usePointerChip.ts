import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

/**
 * Feature 065: the value chip follows the pointer in viewport coordinates.
 *
 * Feature 056 kept the position relative to the chart's box, which forced the chip to be clamped
 * inside a card that clips. The chip is a portal now (`ValueChip`), so this hook only has to report
 * where the pointer is; the chip decides where it fits on screen.
 */
export function usePointerChip() {
  const ref = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    setAt({ x: event.clientX, y: event.clientY });
  };
  const onPointerLeave = () => setAt(null);

  return { ref, at, onPointerMove, onPointerLeave };
}
