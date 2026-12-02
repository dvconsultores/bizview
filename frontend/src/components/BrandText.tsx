import { useBranding } from "../config/BrandingContext";

/** The text beside the logo (066), chosen by the installation.
 *
 * `organization` (the default) leads with the company name and keeps the product name as the
 * smaller line; `product` shows the product name only; `logo` shows nothing, for a wordmark that
 * already carries the name. Nothing here replaces the product attribution in the footer. */
export function BrandText({
  className = "",
  primaryClassName = "",
  secondaryClassName = "",
  secondary = true,
}: {
  className?: string;
  primaryClassName?: string;
  secondaryClassName?: string;
  secondary?: boolean;
}) {
  const { product_name, organization_name, branding } = useBranding();
  const mode = branding?.text_mode ?? "organization";
  if (mode === "logo") return null;
  const primary = mode === "product" || !organization_name ? product_name : organization_name;
  const below = mode === "organization" && organization_name ? product_name : null;
  return (
    <span className={`min-w-0 ${className}`}>
      <span className={`block truncate ${primaryClassName}`}>{primary}</span>
      {secondary && below ? (
        <span className={`block truncate ${secondaryClassName}`}>{below}</span>
      ) : null}
    </span>
  );
}
