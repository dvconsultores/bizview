import { useBranding } from "../config/BrandingContext";
import { useTheme } from "../theme/ThemeContext";
import { initials } from "../lib/format";
import type { LogoView } from "../api/types";

/** The installation logo (066): uploaded light/dark, `LOGO_URL`, or the built-in text tile.
 *
 * The image is always contained, never stretched or cropped, and its `alt` is the organisation
 * name (the product name when that is empty) — the logo is often the only brand on the screen.
 * On a dark surface without an uploaded dark version the same file sits on a neutral chip, so a
 * dark-ink logo stays visible. */
export function Logo({
  className = "h-9 w-9",
  inverted = false,
  size = "256",
}: {
  className?: string;
  /** The surface is a dark band regardless of the viewer's theme (chrome, hero). */
  inverted?: boolean;
  /** Which stored rendition to request; 256 is enough for every place the logo is drawn. */
  size?: "64" | "256";
}) {
  const { logo_url, product_name, organization_name, branding } = useBranding();
  const { resolved } = useTheme();
  const dark = inverted || resolved === "dark";
  const alt = organization_name || product_name;
  const state = branding?.logo;

  let view: LogoView | null = null;
  if (!state) {
    // A page rendered with an older context (tests, a cached bundle): keep the environment logo.
    if (logo_url) view = { kind: "raster", width: 0, height: 0, urls: { "64": logo_url, "256": logo_url } };
  } else if (state.source === "upload") {
    view = dark && state.dark ? state.dark : state.light;
  } else if (state.source === "url") {
    view = state.light;
  }
  const src = view?.urls[size] ?? null;
  // A chip only when the surface is dark and there is no dedicated dark file.
  const chip = Boolean(src) && dark && !(state?.source === "upload" && state.dark);
  if (src && chip) {
    return (
      <span className={`${className} inline-flex items-center justify-center rounded-lg bg-white p-1 ring-1 ring-white/30`}>
        <img src={src} alt={alt} className="block h-full w-full object-contain" />
      </span>
    );
  }
  if (src) {
    return <img src={src} alt={alt} className={`${className} block object-contain`} />;
  }
  return (
    <span
      aria-hidden
      className={`${className} inline-flex items-center justify-center rounded-lg text-sm font-bold ${
        inverted ? "bg-white/15 text-on-chrome ring-1 ring-white/30" : "bg-primary text-on-primary"
      }`}
    >
      {initials(product_name.trim().split(/\s+/)[0] ?? product_name)}
    </span>
  );
}
