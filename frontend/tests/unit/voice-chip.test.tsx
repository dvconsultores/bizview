import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VoiceChip } from "../../src/components/voice/VoiceChip";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  if (root) act(() => root?.unmount());
  host?.remove();
  host = null;
  root = null;
});

function renderChip(
  transcript: string,
  message: string | null,
  state: "understood" | "not_understood",
  onRetry?: () => void,
) {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => {
    root?.render(
      <VoiceChip
        state={state}
        transcript={transcript}
        message={message}
        choices={[]}
        onChoose={() => undefined}
        onRetry={onRetry}
      />,
    );
  });
  return host;
}

describe("voice chip", () => {
  it("shows the refusal message instead of hiding it behind the transcript", () => {
    const chip = renderChip(
      "“Genera noviembre contra octubre.”",
      "Este tablero no permite comparar dos meses concretos.",
      "not_understood",
    );
    expect(chip.textContent).toContain("Este tablero no permite comparar dos meses concretos.");
    expect(chip.textContent).not.toContain("Genera noviembre contra octubre.");
  });

  it("offers a retry after a failed command", () => {
    const onRetry = vi.fn();
    const chip = renderChip("“Genera noviembre contra octubre.”", "No te entendí.", "not_understood", onRetry);
    const button = chip.querySelector("button");
    expect(button?.textContent).toBe("Reintentar");
    act(() => button?.click());
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("keeps the transcript when the command succeeded", () => {
    const chip = renderChip("“filtra por marca reveex”", null, "understood");
    expect(chip.textContent).toContain("filtra por marca reveex");
  });
});
