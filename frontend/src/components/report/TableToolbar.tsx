import { Check, Copy, Download, Loader2, Search } from "lucide-react";

/** Feature 068c / convergence of 064: the table dialog's tools on a phone are **two rows**.
 *
 * The owner's evidence (2026-12-04, `Datos: Marcas por monto top 10`, 393 px): the search field, the
 * row count and the two export actions all shared one row, so the field was squeezed into four
 * narrow columns. The phone layout is now a 3-column grid whose first row is the search alone
 * (one column, the dialog's full width) and whose second row has exactly three cells: the row count,
 * copy and download. From 640 px it goes back to one flex row — search taking the free width, count
 * beside it and the actions with their labels visible.
 */
export function TableToolbar({
  query,
  onQuery,
  count,
  copied,
  exporting = false,
  onCopy,
  onDownload,
  hideExport = false,
  labels,
}: {
  query: string;
  onQuery: (value: string) => void;
  count: string;
  copied: boolean;
  exporting?: boolean;
  onCopy: () => void;
  onDownload: () => void;
  hideExport?: boolean;
  labels: {
    search: string;
    copy: string;
    copied: string;
    download: string;
  };
}) {
  return (
    <div className="grid grid-cols-3 items-center gap-2 sm:flex sm:flex-nowrap" data-table-toolbar="">
      <div className="relative col-span-3 min-w-0 sm:col-auto sm:flex-1">
        <Search aria-hidden
                className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
        <input
          type="search"
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          aria-label={labels.search}
          placeholder={labels.search}
          className="min-h-tap w-full rounded-lg border border-line bg-surface pl-9 pr-2 text-sm text-ink placeholder:text-ink-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        />
      </div>
      <span className="min-w-0 justify-self-start whitespace-nowrap text-xs text-ink-muted sm:shrink-0 sm:text-sm"
            data-card-data-count="">
        {count}
      </span>
      {hideExport ? null : (
        <>
          <button type="button" onClick={onCopy} disabled={exporting}
                  aria-label={copied ? labels.copied : labels.copy}
                  title={copied ? labels.copied : labels.copy}
                  className="inline-flex min-h-tap min-w-tap shrink-0 items-center justify-center justify-self-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-ink-2 hover:bg-subtle disabled:opacity-60">
            {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
            <span className="hidden sm:inline">{copied ? labels.copied : labels.copy}</span>
          </button>
          <span role="status" className="sr-only">{copied ? labels.copied : ""}</span>
          <button type="button" onClick={onDownload} disabled={exporting}
                  aria-label={labels.download}
                  title={labels.download}
                  className="inline-flex min-h-tap min-w-tap shrink-0 items-center justify-center justify-self-end gap-1.5 rounded-lg px-2 text-sm font-semibold text-ink-2 hover:bg-subtle disabled:opacity-60">
            {exporting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Download className="h-4 w-4" aria-hidden />}
            <span className="hidden sm:inline">{labels.download}</span>
          </button>
        </>
      )}
    </div>
  );
}
