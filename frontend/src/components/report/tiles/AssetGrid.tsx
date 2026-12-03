import type { ReportImageSet, WebComponent } from "../../../api/types";
import { formatValue, formatValueCompact } from "../../../lib/numbers";
import type { ChartSecondary } from "../charts/series";
import { ReportImage } from "../ReportImage";
import { markState, type CrossFilterState } from "../crossFilter";

type AssetView = { rows: Record<string, unknown>[] };

type Roles = {
  image: string | null;
  title: string | null;
  subtitle: string | null;
  value: string | null;
  delta: string | null;
};

function resolveRoles(component: WebComponent): Roles {
  const cols = Array.isArray(component.columns) ? component.columns : [];
  const pick = (i: number): string | null => {
    const c = cols[i];
    return typeof c === "string" && c !== "" ? c : null;
  };
  return {
    image: pick(0),
    title: pick(1),
    subtitle: pick(2),
    value: pick(3),
    delta: pick(4),
  };
}

function asString(v: unknown): string {
  return v === null || v === undefined ? "" : String(v);
}

export function AssetGrid({
  component,
  view,
  image,
  dimension,
  secondary,
  crossFilter,
}: {
  component: WebComponent;
  view: AssetView;
  /** Feature 044: a declared image set; its key column takes the place of the first role. */
  image?: ReportImageSet;
  /** Feature 063: the dimension the title column represents, when it is a declared one. */
  dimension?: string;
  /** Feature 065: the second metric beside the value, with its share of the total. */
  secondary?: ChartSecondary;
  crossFilter?: CrossFilterState;
}) {
  const roles = resolveRoles(component);
  const rows = Array.isArray(view.rows) ? view.rows : [];
  const limit = component.limit ?? 8;
  const visible = rows.slice(0, limit);

  if (visible.length === 0) {
    return (
      <div className="h-full rounded-card border border-line bg-surface p-4 pt-[52px] shadow-card text-ink-muted sm:pt-4" data-card="">
        —
      </div>
    );
  }

  return (
    <div className="h-full rounded-card border border-line bg-surface p-4 pt-[52px] shadow-card sm:pt-4" data-card="">
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4" data-part="figure">
        {visible.map((row, idx) => {
          const imageSrc = !image && roles.image ? asString(row[roles.image]) : "";
          const imageName = image ? row[image.key] : undefined;
          const imageValue = image?.column ? row[image.column.split(".").pop() ?? ""] : undefined;
          const title = roles.title ? asString(row[roles.title]) : "";
          const subtitle = roles.subtitle ? asString(row[roles.subtitle]) : "";
          const secondaryValue = secondary ? secondary.values[idx] ?? null : null;
          const secondaryShare = secondary && secondary.total && secondaryValue !== null
            ? (secondaryValue / secondary.total) * 100
            : null;
          const rawValue = roles.value ? row[roles.value] : undefined;
          const numValue = Number(rawValue);
          const shownValue =
            rawValue !== null &&
            rawValue !== undefined &&
            rawValue !== "" &&
            Number.isFinite(numValue)
              ? formatValueCompact(numValue, "number")
              : asString(rawValue) || "—";
          const rawDelta = roles.delta ? row[roles.delta] : undefined;
          const pct =
            rawDelta !== null &&
            rawDelta !== undefined &&
            rawDelta !== "" &&
            Number.isFinite(Number(rawDelta))
              ? Number(rawDelta)
              : null;
          const positive = pct !== null && pct >= 0;
          const mark = dimension
            ? markState(crossFilter, dimension, title === "" ? null : title)
            : null;
          const dimmed = (crossFilter?.filters[dimension ?? ""] ?? []).length > 0
            && mark !== null && !mark.selected;

          return (
            <div
              key={idx}
              role={mark ? "button" : undefined}
              tabIndex={mark ? 0 : undefined}
              aria-pressed={mark ? mark.selected : undefined}
              onClick={(event) => mark && dimension && crossFilter?.toggle(dimension, mark.value, event.ctrlKey || event.metaKey)}
              onKeyDown={(event) => {
                if (!mark || !dimension || (event.key !== "Enter" && event.key !== " ")) return;
                event.preventDefault();
                crossFilter?.toggle(dimension, mark.value, event.ctrlKey || event.metaKey);
              }}
              className={`flex min-w-0 flex-col gap-1 rounded-lg ${mark ? "min-h-8 cursor-pointer hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus" : ""} ${dimmed ? "opacity-60" : ""}`}
            >
              {image ? (
                <ReportImage set={image} name={imageName} value={imageValue} size={40} />
              ) : null}
              {roles.image && imageSrc ? (
                <span>
                  <img
                    className="h-10 w-10 rounded-full"
                    src={imageSrc}
                    alt={title}
                    onError={(e) => {
                      e.currentTarget.style.display = "none";
                    }}
                  />
                </span>
              ) : null}
              {title ? <div className="text-lg font-bold">{title}</div> : null}
              {subtitle ? <div className="truncate text-xs text-ink-muted">{subtitle}</div> : null}
              <div className="text-2xl font-bold tabular-nums whitespace-nowrap">{shownValue}</div>
              {secondary && secondaryValue !== null && secondaryValue !== undefined ? (
                <div className="text-xs font-medium tabular-nums text-ink-muted">
                  {secondary.label} {formatValue(secondaryValue, secondary.format)}
                  {secondaryShare === null ? "" : ` (${formatValue(secondaryShare, "percent")})`}
                </div>
              ) : null}
              {pct !== null ? (
                <span
                  className="inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-semibold"
                  style={{
                    backgroundColor: positive
                      ? "var(--kpi-delta-bg-pos)"
                      : "var(--kpi-delta-bg-neg)",
                    color: positive
                      ? "var(--positive)"
                      : "var(--negative)",
                  }}
                >
                  {positive ? "▲" : "▼"} {formatValue(pct, "percent")}
                </span>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
