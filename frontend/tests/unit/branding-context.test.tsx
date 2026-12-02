/** Feature 066: the branding document reaches every screen and the browser tab. The provider reads
 * `/api/config` + `/api/branding` once, exposes the logo, and swaps the favicon links (restoring the
 * built-in icon when the installation removes the logo). */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("../../src/api/client", () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), del: vi.fn() },
}));

import { api } from "../../src/api/client";
import { BrandingProvider, useBranding, useBrandingRefresh } from "../../src/config/BrandingContext";
import type { Branding, PublicConfig } from "../../src/api/types";

const CONFIG: PublicConfig = {
  product_name: "Bizview",
  organization_name: "MedicalVet",
  logo_url: null,
  version: "0.2.0",
  source_url: null,
  license: "AGPL-3.0-or-later",
  ai_enabled: false,
  telegram_sign_in: false,
  telegram_bot: null,
  google_auth: false,
};

const FAVICON = {
  "32": { url: "/api/branding/favicon?size=32&v=aaa", type: "image/png" },
  "180": { url: "/api/branding/favicon?size=180&v=aaa", type: "image/png" },
  "192": { url: "/api/branding/favicon?size=192&v=aaa", type: "image/png" },
};

const BRANDING: Branding = {
  product_name: "Bizview",
  organization_name: "MedicalVet",
  text_mode: "organization",
  logo: {
    source: "upload",
    server_url: null,
    light: {
      kind: "raster", width: 300, height: 300,
      urls: { "64": "/api/branding/logo?theme=light&size=64&v=aaa", "256": "/api/branding/logo?theme=light&size=256&v=aaa" },
    },
    dark: null,
  },
  favicon: FAVICON,
};

let container: HTMLDivElement;
let root: Root;
let refresh: () => Promise<void> = async () => undefined;

function Probe() {
  const { branding, organization_name } = useBranding();
  refresh = useBrandingRefresh();
  return <span data-probe="">{`${organization_name}:${branding.logo.source}:${branding.favicon ? "icon" : "none"}`}</span>;
}

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  document.head.innerHTML = '<link rel="icon" type="image/svg+xml" href="/favicon.svg">';
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  document.head.innerHTML = "";
});

async function render() {
  await act(async () => {
    root.render(<BrandingProvider><Probe /></BrandingProvider>);
  });
  await flush();
}

describe("the branding provider", () => {
  it("exposes the installation logo and swaps the favicon links", async () => {
    vi.mocked(api.get).mockImplementation(((path: string) =>
      Promise.resolve(path === "/api/branding" ? BRANDING : CONFIG)) as never);
    await render();

    expect(container.textContent).toBe("MedicalVet:upload:icon");
    const tab = document.querySelector<HTMLLinkElement>('link[data-branding="true"][data-size="32"]');
    expect(tab?.href).toContain("/api/branding/favicon?size=32");
    const touch = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
    expect(touch?.href).toContain("size=180");
    const base = document.querySelector<HTMLLinkElement>('link[rel="icon"]:not([data-branding])');
    expect(base?.href).toContain("/api/branding/favicon?size=32");
  });

  it("restores the built-in icon when the installation removes the logo", async () => {
    vi.mocked(api.get).mockImplementation(((path: string) =>
      Promise.resolve(path === "/api/branding" ? BRANDING : CONFIG)) as never);
    await render();
    expect(document.querySelectorAll('link[data-branding="true"]').length).toBeGreaterThan(0);

    vi.mocked(api.get).mockImplementation(((path: string) =>
      Promise.resolve(path === "/api/branding"
        ? { ...BRANDING, logo: { source: "default", server_url: null, light: null, dark: null }, favicon: null }
        : CONFIG)) as never);
    await act(async () => {
      await refresh();
    });
    await flush();
    expect(document.querySelectorAll('link[data-branding="true"]')).toHaveLength(0);
    const base = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    expect(base?.getAttribute("href")).toBe("/favicon.svg");
  });
});
