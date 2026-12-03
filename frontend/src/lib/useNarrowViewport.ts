import { useEffect, useState } from "react";

/** The application's phone breakpoint (Tailwind `sm` is 640 px). Used only to choose a ring cap;
 * the ring's width itself always comes from the card content's ResizeObserver (feature 068). */
const NARROW = "(max-width: 639px)";

function matches(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia(NARROW).matches
    : false;
}

export function useNarrowViewport(): boolean {
  const [narrow, setNarrow] = useState(matches);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(NARROW);
    const update = () => setNarrow(query.matches);
    update();
    query.addEventListener?.("change", update);
    return () => query.removeEventListener?.("change", update);
  }, []);

  return narrow;
}
