import { currentIntlTag } from "../i18n/live";

/** A formatter with only what the product uses; a plain object lets the fallback regroup parts. */
export interface NumberFormatter {
  format(value: number): string;
}

const numberFormatters = new Map<string, NumberFormatter>();
const dateTimeFormatters = new Map<string, Intl.DateTimeFormat>();

/**
 * Feature 068: Spanish locales set `minimumGroupingDigits: 2`, so `useGrouping: true` leaves
 * 1000–9999 ungrouped (`1370,52`). `"always"` groups from 1000 in every locale.
 *
 * Some engines still only accept a boolean (or ignore the string silently). The probe below is per
 * locale; when the string is unsupported the formatter regroups its own `formatToParts` output,
 * keeping the locale's currency placement, decimal mark and percent spacing (unlike formatting the
 * whole value with `en-US`).
 *
 * TS's bundled `Intl` type still declares `useGrouping: boolean`; the runtime accepts the ECMA-402
 * string values (iOS 14 / Chrome 87 are in the browserslist). */
const ALWAYS = "always" as unknown as boolean;

const GROUPING_SUPPORT = new Map<string, boolean>();

/** Probed per locale, not once with a hard-coded tag: the no-literals gate refuses a literal
 * locale in product code, and English groups four digits even without `"always"`. */
function alwaysSupported(tag: string): boolean {
  const cached = GROUPING_SUPPORT.get(tag);
  if (cached !== undefined) return cached;
  let supported = false;
  try {
    const probe = new Intl.NumberFormat(tag, { useGrouping: ALWAYS });
    supported = (probe.resolvedOptions().useGrouping as unknown as string) === "always"
      && probe.formatToParts(1000).some((part) => part.type === "group");
  } catch {
    supported = false;
  }
  GROUPING_SUPPORT.set(tag, supported);
  return supported;
}

function groupSeparator(tag: string): string {
  const parts = new Intl.NumberFormat(tag, { useGrouping: true }).formatToParts(12345);
  return parts.find((part) => part.type === "group")?.value ?? ",";
}

/** Add the locale's group separator to every integer part; never touches literal/currency parts. */
function regroup(formatter: Intl.NumberFormat, tag: string): NumberFormatter {
  const separator = groupSeparator(tag);
  return {
    format(value: number): string {
      return formatter.formatToParts(value).map((part) => {
        if (part.type !== "integer" || !/^\d+$/.test(part.value)) return part.value;
        return part.value.replace(/\B(?=(\d{3})+(?!\d))/g, separator);
      }).join("");
    },
  };
}

/** Intl constructors are costly; one instance per language + options. */
export function numberFormat(options: Intl.NumberFormatOptions): NumberFormatter {
  const tag = currentIntlTag();
  const grouped: Intl.NumberFormatOptions = { ...options, useGrouping: ALWAYS };
  const key = `${tag}|${JSON.stringify(grouped)}`;
  const cached = numberFormatters.get(key);
  if (cached) return cached;

  let formatter: NumberFormatter;
  if (alwaysSupported(tag)) {
    try {
      const native = new Intl.NumberFormat(tag, grouped);
      formatter = { format: (value: number) => native.format(value) };
    } catch {
      formatter = regroup(new Intl.NumberFormat(tag, { ...options, useGrouping: true }), tag);
    }
  } else {
    formatter = regroup(new Intl.NumberFormat(tag, { ...options, useGrouping: true }), tag);
  }
  numberFormatters.set(key, formatter);
  return formatter;
}

/** Same cache for dates; a constructor that throws (unknown time zone) stores nothing. */
export function dateTimeFormat(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${currentIntlTag()}|${JSON.stringify(options)}`;
  let formatter = dateTimeFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(currentIntlTag(), options);
    dateTimeFormatters.set(key, formatter);
  }
  return formatter;
}
