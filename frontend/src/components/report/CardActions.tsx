import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Maximize2, Table2 } from "lucide-react";
import { useT } from "../../i18n";
import { CardMenu } from "./CardMenu";
import { CARD_ACTION_CLASS, CARD_ACTION_ICON } from "./cardActionClass";

export { CARD_ACTION_CLASS, CARD_ACTION_ICON } from "./cardActionClass";

/**
 * Convergence of 056/064 — the compact action toolbar every card header shares.
 *
 * The owner's production evidence (2026-12-04, `/r/ventas-marca`, desktop): the three actions sat
 * ~50 px apart across the top-right corner, and on KPI cards they crowded the title. They are now
 * one right-aligned group of 28 px buttons with a 2 px gap and 16 px icons, in the order
 * **Ver como tabla · Ampliar · ⋯** — the menu last, because it holds the same two actions plus
 * CSV, and the first two disappear inside it on a card narrower than 260 px.
 *
 * The 28 px square is the visual size only. On touch the hit area reaches 44 px tall through the
 * button's `::after` (8 px above and below) and 1 px sideways, which fills the 2 px gap exactly:
 * neighbouring targets touch but never overlap, so a tap is never ambiguous. The toolbar itself
 * stays 88 px wide, well inside the 96 px the layout reserves for it.
 */
export interface CardActionsValue {
  /** The card identity the buttons report (`data-table-action` / `data-maximize`). */
  id: string;
  title: string;
  onDownloadCsv?: () => void;
  onMaximize?: () => void;
  onViewAsTable?: () => void;
  /** The dialog already draws the card without chrome, so it shows no toolbar. */
  maximized?: boolean;
}

const CardActionsContext = createContext<CardActionsValue | null>(null);

export function CardActionsProvider({ value, children }: { value: CardActionsValue; children: ReactNode }) {
  return <CardActionsContext.Provider value={value}>{children}</CardActionsContext.Provider>;
}

/** The toolbar for this card, or nothing when the card is drawn outside a report surface. */
export function useCardActions(): CardActionsValue | null {
  return useContext(CardActionsContext);
}

export interface CardActionsProps {
  value: CardActionsValue;
  /** Feature 068: the card's own width, so sub-260 px cards keep only the menu. */
  className?: string;
}

/** Below this card width the toolbar keeps only `⋯`; the menu already holds the other two. */
export const COMPACT_CARD_WIDTH = 260;

export function CardActions({ value, className = "" }: CardActionsProps) {
  const t = useT();
  const { id, title, onViewAsTable, onMaximize, onDownloadCsv } = value;
  const ref = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(false);

  // Feature 056/064 convergence: a card narrower than 260 px would push the title to a sliver with
  // three icons beside it, so the two that the menu also offers fold into it. Measured, not guessed:
  // the card is the container (its own width, borders included).
  useEffect(() => {
    const card = ref.current?.closest<HTMLElement>("[data-card]");
    if (!card || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect?.width ?? card.getBoundingClientRect().width;
      setCompact(width < COMPACT_CARD_WIDTH);
    });
    observer.observe(card);
    return () => observer.disconnect();
  }, []);

  if (value.maximized) return null;

  return (
    <div ref={ref} data-part="actions" data-card-actions=""
         data-card-actions-compact={compact ? "" : undefined}
         className={`flex shrink-0 items-center gap-0.5 ${className}`}>
      {onViewAsTable && !compact ? (
        <button type="button" onClick={onViewAsTable}
                aria-label={t.reportParams.dataTable.title(title)}
                title={t.reportParams.dataTable.action}
                data-table-action={id}
                className={CARD_ACTION_CLASS}>
          <Table2 className={CARD_ACTION_ICON} aria-hidden />
        </button>
      ) : null}
      {onMaximize && !compact ? (
        <button type="button" onClick={onMaximize}
                aria-label={t.layout.maximize(title)}
                title={t.layout.maximize(title)}
                data-maximize={id}
                className={CARD_ACTION_CLASS}>
          <Maximize2 className={CARD_ACTION_ICON} aria-hidden />
        </button>
      ) : null}
      <CardMenu title={title} onDownloadCsv={onDownloadCsv ?? (() => undefined)}
                onMaximize={onMaximize} onViewAsTable={onViewAsTable} />
    </div>
  );
}

/** Rendered by a card header: the toolbar of the card that contains it, if any. */
export function CardActionsSlot({ className }: { className?: string }) {
  const value = useCardActions();
  if (!value) return null;
  return <CardActions value={value} className={className} />;
}
