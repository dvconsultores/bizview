import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { FIT_PLAN_UNMEASURED, fitPlan, samePlan, type FitPlan } from "./fitText";

/**
 * Feature 067: one numeral that always fits its card.
 *
 * The component renders the chosen candidate string at the chosen size and measures the candidates
 * against the box with a `ResizeObserver`. The decision itself is `fitPlan` (pure); this file only
 * reads the browser:
 *
 * - the base size comes from whatever class the caller passes (`text-kpi-value` carries the token),
 *   so the same primitive serves the KPI card, the index tile and the share tile;
 * - the candidates are measured in a hidden, off-layout row inside the same box, so they inherit the
 *   base size;
 * - when both candidates miss the floor the visible text is cut with an ellipsis, and `title` keeps
 *   the full value.
 */
export function FitNumeral({
  texts,
  className = "",
  style,
  floor,
  title,
  label,
  data = {},
  children,
}: {
  texts: string[];
  className?: string;
  style?: CSSProperties;
  floor?: number;
  /** The full value, shown as the tooltip. */
  title?: string;
  /** The accessible name; falls back to `title`. */
  label?: string;
  /** Extra `data-*` attributes on the box (e.g. `{"data-kpi-value": ""}`). */
  data?: Record<string, string>;
  /** Optional content after the numeral (kept out of the measurement). */
  children?: ReactNode;
}) {
  const boxRef = useRef<HTMLSpanElement | null>(null);
  const measureRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const [plan, setPlan] = useState<FitPlan>(FIT_PLAN_UNMEASURED);

  // The string list is rebuilt on every render by most callers; key it so the measuring effect does
  // not run in a loop.
  const key = texts.join("\u0000");
  const candidates = useMemo(() => texts, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const measure = useCallback(() => {
    const box = boxRef.current;
    if (!box) return;
    const available = box.clientWidth;
    if (!(available > 0)) return;
    const first = measureRefs.current[0];
    if (!first) return;
    const base = Number.parseFloat(window.getComputedStyle(first).fontSize);
    if (!(base > 0)) return;
    const widths = candidates.map((_, index) => measureRefs.current[index]?.scrollWidth ?? 0);
    const next = fitPlan({ texts: candidates, widths, available, base, floor });
    setPlan((previous) => (samePlan(previous, next) ? previous : next));
  }, [candidates, floor]);

  useLayoutEffect(() => {
    measure();
  }, [measure]);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    if (typeof ResizeObserver === "undefined") {
      const onResize = () => measure();
      window.addEventListener("resize", onResize);
      return () => window.removeEventListener("resize", onResize);
    }
    const observer = new ResizeObserver(() => measure());
    observer.observe(box);
    return () => observer.disconnect();
  }, [measure]);

  const visible = candidates[plan.index] ?? candidates[0] ?? "";
  // A truncated numeral is the only case where the visible text is not the whole value: the full
  // one is read by assistive tech (and shown as the tooltip on hover).
  const fullValue = label ?? title;
  const sizing = plan.size > 0
    ? {
        fontSize: `${plan.size}px`,
        ...(plan.truncated ? { textOverflow: "ellipsis", overflow: "hidden", maxWidth: "100%" } : null),
      }
    : undefined;

  return (
    <span
      ref={boxRef}
      className={`relative block min-w-0 max-w-full overflow-hidden ${className}`}
      data-fit-box=""
      style={style}
      title={title}
      {...data}
    >
      <span
        className="inline-block whitespace-nowrap tabular-nums tracking-tight"
        style={sizing}
        aria-hidden={plan.truncated ? true : undefined}
      >
        {visible}
      </span>
      {plan.truncated && fullValue ? <span className="sr-only">{fullValue}</span> : null}
      {children}
      <span
        aria-hidden
        className="pointer-events-none absolute top-0 left-[-9999px] opacity-0"
        data-fit-measure=""
      >
        {candidates.map((text, index) => (
          <span
            key={index}
            ref={(element) => {
              measureRefs.current[index] = element;
            }}
            className="inline-block whitespace-nowrap tabular-nums"
          >
            {text}
          </span>
        ))}
      </span>
    </span>
  );
}
