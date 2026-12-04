import { createContext, useContext, useEffect, useRef, useState } from "react";

/**
 * Feature 073: the entry fade belongs to a reader's action, never to a background refresh.
 *
 * A key of `0` means "the data was already on screen" and renders no animation. The page raises the
 * key exactly once per user change of the selection (filter, parameter, period, comparison), which
 * is when the cards may replay the short fade. A scheduled refresh keeps the same key, so the cards
 * keep their DOM nodes and update in place.
 */
export const EntryAnimationContext = createContext(0);

export function useEntryAnimationKey(): number {
  return useContext(EntryAnimationContext);
}

/** The key for a page: `query` is the serialized selection sent to the data door. */
export function useEntryAnimation(query: string | null): number {
  const [key, setKey] = useState(0);
  const previous = useRef<string | null>(null);

  useEffect(() => {
    const prior = previous.current;
    previous.current = query;
    if (prior !== null && query !== null && prior !== query) {
      setKey((current) => current + 1);
    }
  }, [query]);

  return key;
}
