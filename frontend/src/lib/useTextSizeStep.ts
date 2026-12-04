import { useLayoutEffect, useState, type RefObject } from "react";
import type { TextSize } from "../api/types";

const STEPS: readonly TextSize[] = ["normal", "grande", "muy_grande"];

function read(host: HTMLElement): TextSize {
  const value = host.getAttribute("data-text-size");
  return STEPS.includes(value as TextSize) ? (value as TextSize) : "normal";
}

/** Feature 068b: the report's «Tamaño de texto» step, read from the nearest `[data-text-size]` so a
 * chart label can scale with it without threading the setting through every card. */
export function useTextSizeStep(ref: RefObject<Element | null>): TextSize {
  const [step, setStep] = useState<TextSize>("normal");

  useLayoutEffect(() => {
    const host = ref.current?.closest<HTMLElement>("[data-text-size]");
    if (!host) return;
    const update = () => setStep(read(host));
    update();
    if (typeof MutationObserver === "undefined") return;
    const observer = new MutationObserver(update);
    observer.observe(host, { attributes: true, attributeFilter: ["data-text-size"] });
    return () => observer.disconnect();
  }, [ref]);

  return step;
}
