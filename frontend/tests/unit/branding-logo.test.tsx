/** Feature 066: the installation logo in the chrome — the three sources, the dark variant, the
 * neutral chip and the text beside it. `alt` is the organisation name (the product name when it is
 * empty), because the image is often the only brand on the screen. */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const state = vi.hoisted(() => ({
  branding: undefined as unknown,
  config: { logo_url: null as string | null, product_name: "Bizview", organization_name: "MedicalVet" },
  resolved: "light" as "light" | "dark",
}));

vi.mock("../../src/config/BrandingContext", () => ({
  useBranding: () => ({
    ...state.config,
    branding: state.branding,
  }),
}));
vi.mock("../../src/theme/ThemeContext", () => ({
  useTheme: () => ({ resolved: state.resolved }),
}));

import { BrandText } from "../../src/components/BrandText";
import { Logo } from "../../src/components/Logo";

const VIEW = {
  kind: "raster" as const,
  width: 512,
  height: 128,
  urls: { "64": "/api/branding/logo?theme=light&size=64&v=aaa", "256": "/api/branding/logo?theme=light&size=256&v=aaa" },
};
const DARK = {
  kind: "raster" as const,
  width: 512,
  height: 128,
  urls: { "64": "/api/branding/logo?theme=dark&size=64&v=bbb", "256": "/api/branding/logo?theme=dark&size=256&v=bbb" },
};

function branding(overrides: Record<string, unknown> = {}) {
  return {
    product_name: "Bizview",
    organization_name: "MedicalVet",
    text_mode: "organization",
    logo: { source: "upload", server_url: null, light: VIEW, dark: null },
    favicon: null,
    ...overrides,
  };
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  state.branding = branding();
  state.config = { logo_url: null, product_name: "Bizview", organization_name: "MedicalVet" };
  state.resolved = "light";
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

async function render(node: React.ReactNode) {
  await act(async () => {
    root.render(node);
  });
}

describe("the logo", () => {
  it("draws the uploaded file with the organisation name as its alternative text", async () => {
    await render(<Logo />);
    const img = container.querySelector("img") as HTMLImageElement;
    expect(img.src).toContain(VIEW.urls["256"]);
    expect(img.alt).toBe("MedicalVet");
    expect(img.className).toContain("object-contain");
  });

  it("falls back to the product name when the installation has no organisation name", async () => {
    state.config = { ...state.config, organization_name: "" };
    await render(<Logo />);
    expect((container.querySelector("img") as HTMLImageElement).alt).toBe("Bizview");
  });

  it("uses the dark version on dark surfaces when the installation uploaded one", async () => {
    state.branding = branding({ logo: { source: "upload", server_url: null, light: VIEW, dark: DARK } });
    state.resolved = "dark";
    await render(<Logo />);
    const img = container.querySelector("img") as HTMLImageElement;
    expect(img.src).toContain(DARK.urls["256"]);
    expect(img.className).not.toContain("bg-white");
  });

  it("puts the same file on a neutral chip on dark surfaces without a dark version", async () => {
    state.resolved = "dark";
    await render(<Logo />);
    const chip = container.querySelector("span") as HTMLElement;
    expect(chip.className).toContain("bg-white");
    expect((chip.querySelector("img") as HTMLImageElement).src).toContain(VIEW.urls["256"]);
  });

  it("keeps the environment logo working, and chips it on a dark band", async () => {
    state.branding = undefined; // an older context, or a mocked page
    state.config = { ...state.config, logo_url: "/branding/logo.svg" };
    await render(<Logo inverted />);
    const chip = container.querySelector("span") as HTMLElement;
    expect(chip.className).toContain("bg-white");
    expect((chip.querySelector("img") as HTMLImageElement).src).toContain("/branding/logo.svg");
  });

  it("shows the built-in tile when there is no logo at all", async () => {
    state.branding = branding({ logo: { source: "default", server_url: null, light: null, dark: null } });
    await render(<Logo />);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("span")?.textContent).toBe("BI");
  });
});

describe("the text beside the logo", () => {
  it("leads with the organisation name and keeps the product name below it", async () => {
    await render(<BrandText />);
    expect(container.textContent).toContain("MedicalVet");
    expect(container.textContent).toContain("Bizview");
  });

  it("shows the product name only when that is the choice", async () => {
    state.branding = branding({ text_mode: "product" });
    await render(<BrandText />);
    expect(container.textContent).toContain("Bizview");
    expect(container.textContent).not.toContain("MedicalVet");
  });

  it("shows nothing for logo only, for a wordmark that already carries the name", async () => {
    state.branding = branding({ text_mode: "logo" });
    await render(<BrandText />);
    expect(container.textContent).toBe("");
  });

  it("keeps the product name visible on one line when asked for a single line", async () => {
    await render(<BrandText secondary={false} />);
    expect(container.textContent).toBe("MedicalVet");
  });
});
