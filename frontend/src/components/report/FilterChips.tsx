import { X } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import type { ReportDefinition } from "../../api/types";
import { useT } from "../../i18n";
import { localized } from "../../lib/labels";
import type { ReportSelection } from "../../lib/reportQuery";

interface FilterChipsProps {
  def: ReportDefinition;
  applied: ReportSelection;
  onRemove: (filterId: string, value: string) => void;
  /** Feature 063/063b: removes the dimension's whole selection from the opened value list. */
  onRemoveAll: (filterId: string) => void;
  /** Feature 063b: «Limpiar» in the chip row removes every applied filter; absent, no control is
   * drawn (a widget with its controls switched off). */
  onClearAll?: () => void;
  /** Opens the sheet's Filtros tab ("+N más"). */
  onMore: () => void;
  /** How many chips fit before the overflow (feature 030 edge case: two lines, then "+N más"). */
  limit?: number;
}

/** The applied filters as removable chips under the meta line (FR-004, US3.2). */
export function FilterChips({
  def,
  applied,
  onRemove,
  onRemoveAll,
  onClearAll,
  onMore,
  limit = 6,
}: FilterChipsProps) {
  const t = useT();
  const chipsId = useId();
  // Feature 063b: a multi-value chip opens the list of its values, so one value can go without
  // dropping the rest. Only one list is open at a time.
  const [openId, setOpenId] = useState<string | null>(null);
  // Feature 063: a click can filter a dimension the sheet does not list, so every applied filter
  // has a chip; a multi-select collapses to one chip with its count.
  const entries = Object.entries(applied.filters)
    .filter(([, values]) => values.length > 0)
    .map(([filterId, values]) => ({
      filterId,
      values,
      label: localized(def.dimensions[filterId], "label") ?? filterId,
    }));
  if (entries.length === 0) return null;

  const shown = entries.slice(0, limit);
  const hidden = entries.length - shown.length;

  return (
    <div className="min-w-0">
      <ul aria-labelledby={chipsId} className="flex flex-wrap items-center gap-2">
        <li className="sr-only" id={chipsId}>
          {t.reportParams.activeFilters}
        </li>
        {shown.map(({ filterId, values, label }) => {
          const multiple = values.length > 1;
          return (
            <li key={filterId} className="max-w-full">
              {multiple ? (
                <MultiValueChip
                  label={label}
                  values={values}
                  open={openId === filterId}
                  onToggle={() => setOpenId((current) => (current === filterId ? null : filterId))}
                  onClose={() => setOpenId(null)}
                  onRemoveValue={(value) => {
                    onRemove(filterId, value);
                    setOpenId(null);
                  }}
                  onRemoveDimension={() => {
                    onRemoveAll(filterId);
                    setOpenId(null);
                  }}
                />
              ) : (
                <button
                  type="button"
                  aria-label={t.reportParams.removeFilter(label, values[0])}
                  onClick={() => onRemove(filterId, values[0])}
                  className="flex min-h-tap max-w-full items-center gap-1.5 rounded-full bg-accent-soft px-3 py-1 text-left text-sm font-semibold text-accent ring-1 ring-inset ring-accent-line transition-colors hover:bg-accent-soft-2 hover:text-accent-deep"
                >
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    <span className="font-normal">{label}:</span>{" "}
                    {values[0]}
                  </span>
                  <X className="h-4 w-4 shrink-0" aria-hidden />
                </button>
              )}
            </li>
          );
        })}
        {hidden > 0 ? (
          <li>
            <button
              type="button"
              onClick={onMore}
              className="flex min-h-tap items-center rounded-full bg-surface-2 px-3 text-sm font-semibold text-ink-2 ring-1 ring-inset ring-line hover:text-ink"
            >
              {t.reportSheet.moreChips(hidden)}
            </button>
          </li>
        ) : null}
        {onClearAll ? (
          <li>
            <button
              type="button"
              onClick={onClearAll}
              className="flex min-h-tap items-center rounded-full px-2 text-sm font-semibold text-ink-muted underline-offset-2 hover:text-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              {t.reportSheet.clear}
            </button>
          </li>
        ) : null}
      </ul>
    </div>
  );
}

/** One dimension with several selected values: the chip opens the list, each row removes one value
 * and the last row drops the dimension (feature 063b). */
function MultiValueChip({
  label,
  values,
  open,
  onToggle,
  onClose,
  onRemoveValue,
  onRemoveDimension,
}: {
  label: string;
  values: string[];
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  onRemoveValue: (value: string) => void;
  onRemoveDimension: () => void;
}) {
  const t = useT();
  const listId = useId();
  const wrapper = useRef<HTMLDivElement>(null);
  const firstRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    firstRef.current?.focus();

    function onPointerDown(event: PointerEvent) {
      if (wrapper.current && !wrapper.current.contains(event.target as Node)) onClose();
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open, onClose]);

  function onKeyDown(event: ReactKeyboardEvent) {
    if (!open || event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    onClose();
  }

  return (
    <div ref={wrapper} className="relative" onKeyDown={onKeyDown}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={t.reportParams.removeFilterAll(label)}
        onClick={onToggle}
        className="flex min-h-tap max-w-full items-center gap-1.5 rounded-full bg-accent-soft px-3 py-1 text-left text-sm font-semibold text-accent ring-1 ring-inset ring-accent-line transition-colors hover:bg-accent-soft-2 hover:text-accent-deep"
      >
        <span className="min-w-0 [overflow-wrap:anywhere]">
          <span className="font-normal">{label}:</span>{" "}
          {t.reportParams.selectedValues(values.length)}
        </span>
        <X className="h-4 w-4 shrink-0" aria-hidden />
      </button>
      {open ? (
        <div
          id={listId}
          role="group"
          aria-label={t.reportParams.chipValues(label, values.length)}
          className="absolute left-0 top-full z-20 mt-1 w-max min-w-[12rem] max-w-[20rem] rounded-xl border border-line bg-surface p-1 shadow-raised"
        >
          <ul>
            {values.map((value, index) => (
              <li key={value}>
                <button
                  ref={index === 0 ? firstRef : undefined}
                  type="button"
                  aria-label={t.reportParams.removeFilter(label, value)}
                  onClick={() => onRemoveValue(value)}
                  className="flex min-h-tap w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm text-ink-2 hover:bg-subtle hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-field-focus"
                >
                  <span className="min-w-0 [overflow-wrap:anywhere]">{value}</span>
                  <X className="h-4 w-4 shrink-0" aria-hidden />
                </button>
              </li>
            ))}
            <li>
              <button
                type="button"
                aria-label={t.reportParams.removeFilterAll(label)}
                onClick={onRemoveDimension}
                className="flex min-h-tap w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold text-ink-2 hover:bg-subtle hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-field-focus"
              >
                {t.reportParams.removeFilterAll(label)}
              </button>
            </li>
          </ul>
        </div>
      ) : null}
    </div>
  );
}
