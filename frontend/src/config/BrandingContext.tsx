import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "../api/client";
import type { Branding, PublicConfig } from "../api/types";

const DEFAULT: PublicConfig = {
  product_name: "Bizview",
  organization_name: "",
  logo_url: null,
  version: "",
  source_url: null,
  license: "AGPL-3.0-or-later",
  ai_enabled: false,
  telegram_sign_in: false,
  telegram_bot: null,
  google_auth: false,
  legal_privacy_url: null,
  legal_terms_url: null,
};

/** Feature 066: the branding document before it arrives — the built-in tile, no favicon change. */
export const DEFAULT_BRANDING: Branding = {
  product_name: DEFAULT.product_name,
  organization_name: "",
  text_mode: "organization",
  logo: { source: "default", server_url: null, light: null, dark: null },
  favicon: null,
};

/** What every screen reads: the public config (feature 030/047) plus the installation logo. */
export type BrandingValue = PublicConfig & { branding: Branding };

const DEFAULT_VALUE: BrandingValue = { ...DEFAULT, branding: DEFAULT_BRANDING };
const BrandingContext = createContext<BrandingValue>(DEFAULT_VALUE);
/** Feature 051: re-read the config so a change made here reaches every mounted page at once. */
const RefreshContext = createContext<() => Promise<void>>(async () => undefined);

/** Feature 066: the browser tab carries the installation's icon when the server has one. */
const DEFAULT_ICON = "/favicon.svg";

function applyFavicon(favicon: Branding["favicon"]) {
  const head = document.head;
  const icons = Array.from(head.querySelectorAll<HTMLLinkElement>('link[data-branding="true"]'));
  if (!favicon) {
    icons.forEach((link) => link.remove());
    // The static link in index.html is the built-in icon: restore it if it had been replaced.
    const base = head.querySelector<HTMLLinkElement>('link[rel="icon"]:not([data-branding])');
    if (base) {
      base.href = DEFAULT_ICON;
      base.type = "image/svg+xml";
      base.removeAttribute("sizes");
    }
    return;
  }
  const set = (rel: string, size: string | null) => {
    const entry = size ? favicon[size] : undefined;
    let link = head.querySelector<HTMLLinkElement>(
      `link[data-branding="true"][rel="${rel}"]${size ? `[data-size="${size}"]` : ""}`,
    );
    if (!entry) {
      link?.remove();
      return;
    }
    if (!link) {
      link = document.createElement("link");
      link.rel = rel;
      link.dataset.branding = "true";
      if (size) link.dataset.size = size;
      if (rel === "icon" && size) link.sizes = `${size}x${size}`;
      head.appendChild(link);
    }
    link.type = entry.type;
    link.href = entry.url;
  };
  // 32 px replaces the static tab icon (some browsers keep the last `rel=icon`, others the one
  // with a size); 192 px is Android's home screen; 180 px is the iOS touch icon.
  const base = head.querySelector<HTMLLinkElement>('link[rel="icon"]:not([data-branding])');
  if (base && favicon["32"]) {
    base.href = favicon["32"].url;
    base.type = favicon["32"].type;
  }
  set("icon", "32");
  set("icon", "192");
  set("apple-touch-icon", "180");
}

export function BrandingProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<PublicConfig>(DEFAULT);
  const [branding, setBranding] = useState<Branding>(DEFAULT_BRANDING);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /** One read of `/api/config` + `/api/branding`; rejects so a caller that needs it can await it. */
  const read = useCallback(async () => {
    const [next, brand] = await Promise.all([
      api.get<PublicConfig>("/api/config"),
      api.get<Branding>("/api/branding"),
    ]);
    if (mounted.current) {
      setConfig(next);
      setBranding(brand);
    }
  }, []);
  const refresh = useCallback(async () => {
    try {
      await read();
    } catch {
      /* the caller reports it; the page keeps the theme it has */
    }
  }, [read]);

  // Fetched at start; retried every 5 s while the backend is unreachable (otherwise AI-dependent
  // menus stay hidden until a full reload) and refreshed when the tab becomes visible again.
  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;
    const load = (attempt: number) => {
      window.clearTimeout(timer);
      read().catch(() => {
        if (!cancelled && attempt < 60) timer = window.setTimeout(() => load(attempt + 1), 5000);
      });
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") load(0);
    };
    load(0);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [read]);
  useEffect(() => {
    document.title = config.organization_name
      ? `${config.product_name} · ${config.organization_name}`
      : config.product_name;
  }, [config]);
  useEffect(() => {
    applyFavicon(branding.favicon);
  }, [branding]);
  const value = useMemo<BrandingValue>(() => ({ ...config, branding }), [config, branding]);
  return (
    <RefreshContext.Provider value={refresh}>
      <BrandingContext.Provider value={value}>{children}</BrandingContext.Provider>
    </RefreshContext.Provider>
  );
}

export const useBranding = () => useContext(BrandingContext);
export const useBrandingRefresh = () => useContext(RefreshContext);
