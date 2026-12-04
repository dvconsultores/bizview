import { useCallback, useEffect, useState } from "react";

/**
 * Feature 072: the reader's «Comparar con período anterior» choice.
 *
 * Stored in the browser, per user and per report, because it is a reading preference and not a
 * report parameter: it must not travel in a shared link or another reader's session. Default on.
 */
const KEY = (userId: number | null | undefined, reportId: string) =>
  `bizview.tableCompare.${userId ?? "anon"}.${reportId}`;

export function readTableCompare(userId: number | null | undefined, reportId: string): boolean {
  try {
    const raw = localStorage.getItem(KEY(userId, reportId));
    return raw === null ? true : raw === "1";
  } catch {
    return true;   // storage unavailable: the choice lasts until the page is reloaded
  }
}

export function writeTableCompare(
  userId: number | null | undefined,
  reportId: string,
  enabled: boolean,
): void {
  try {
    localStorage.setItem(KEY(userId, reportId), enabled ? "1" : "0");
  } catch {
    /* private mode: the choice lasts until the page is reloaded */
  }
}

/** The switch state, kept across panels and dialogs of one report page. */
export function useTableCompare(
  userId: number | null | undefined,
  reportId: string,
): [boolean, (enabled: boolean) => void] {
  const [enabled, setEnabled] = useState(() => readTableCompare(userId, reportId));
  useEffect(() => {
    setEnabled(readTableCompare(userId, reportId));
  }, [userId, reportId]);
  const update = useCallback(
    (next: boolean) => {
      setEnabled(next);
      writeTableCompare(userId, reportId, next);
    },
    [userId, reportId],
  );
  return [enabled, update];
}

/** `?…` with the table switch, so the engine skips the comparison work when it is off. */
export function withTableCompare(query: string, enabled: boolean): string {
  if (enabled) return query;
  return `${query}${query.includes("?") ? "&" : "?"}table_compare=0`;
}
