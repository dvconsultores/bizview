/**
 * Convergence of 056/064 — the one compact action button of a card toolbar.
 *
 * 28 px visual square, 16 px icon, muted ink with a hover/focus background. The `::after` carries
 * the touch target: 8 px above and below reach the 44 px the platforms ask for, and 1 px sideways
 * fills half of the toolbar's 2 px gap, so neighbouring targets touch but never overlap. The
 * visual size and the gap stay 28 px / 2 px, so the toolbar is 88 px wide at every width.
 *
 * Kept in its own module so `CardMenu` (the ⋯ trigger) and `CardActions` can both use it without
 * importing each other.
 */
export const CARD_ACTION_CLASS =
  "relative inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-ink-muted " +
  "transition-colors hover:bg-subtle hover:text-accent focus:outline-none focus-visible:ring-2 " +
  "focus-visible:ring-field-focus after:absolute after:-inset-x-px after:-inset-y-2 after:content-['']";

/** The icon size inside that button (feature 056's old rail used 20 px at 44 px). */
export const CARD_ACTION_ICON = "h-4 w-4";
