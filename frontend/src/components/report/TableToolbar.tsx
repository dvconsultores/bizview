import { Check, Copy, Download, Loader2, Search } from "lucide-react";

/** Feature 068c: the table dialog's tools are one row on a phone.
 *
 * The search field takes the free width; the row count stays visible and the two export actions
 * become 44 px icon targets with their labels hidden below 640 px. The previous `flex-wrap` put
 * the field on one row and the actions on the next, which is the screenshot the owner reported.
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
    <div className="flex flex-nowrap items-center gap-2" data-table-toolbar="">
      <div className="relative min-w-0 flex-1">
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
      <span className="shrink-0 whitespace-nowrap text-xs text-ink-muted sm:text-sm"
            data-card-data-count="">
        {count}
      </span>
      {hideExport ? null : (
        <>
          <button type="button" onClick={onCopy} disabled={exporting}
                  aria-label={copied ? labels.copied : labels.copy}
                  title={copied ? labels.copied : labels.copy}
                  className="inline-flex min-h-tap min-w-tap shrink-0 items-center justify-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-ink-2 hover:bg-subtle disabled:opacity-60">
            {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
            <span className="hidden sm:inline">{copied ? labels.copied : labels.copy}</span>
          </button>
          <span role="status" className="sr-only">{copied ? labels.copied : ""}</span>
          <button type="button" onClick={onDownload} disabled={exporting}
                  aria-label={labels.download}
                  title={labels.download}
                  className="inline-flex min-h-tap min-w-tap shrink-0 items-center justify-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-ink-2 hover:bg-subtle disabled:opacity-60">
            {exporting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Download className="h-4 w-4" aria-hidden />}
            <span className="hidden sm:inline">{labels.download}</span>
          </button>
        </>
      )}
    </div>
  );
}
