import type { ReactNode } from "react";

export type ColumnSeries = {
  key: string;
  label: string;
  /** Background token class for the bar fill, e.g. `bg-success`. */
  className: string;
};

export type ColumnPoint = {
  key: string;
  label: string;
  values: Record<string, number>;
};

/**
 * Server-rendered column chart. Every point also carries its values in a `title`
 * and in the accessible summary, so the chart is never colour-only.
 */
export function ColumnChart({
  series,
  points,
  labelEvery = 1,
  summary,
  caption,
  unit = "pcs",
}: {
  series: ColumnSeries[];
  points: ColumnPoint[];
  labelEvery?: number;
  summary: string;
  caption?: ReactNode;
  unit?: string;
}) {
  const max = Math.max(
    1,
    ...points.flatMap((point) =>
      series.map((seriesItem) => point.values[seriesItem.key] ?? 0),
    ),
  );

  const totals = series.map((seriesItem) => ({
    ...seriesItem,
    total: points.reduce(
      (sum, point) => sum + (point.values[seriesItem.key] ?? 0),
      0,
    ),
  }));

  return (
    <figure className="px-4 pt-4 pb-3 sm:px-5">
      <div className="flex items-end gap-[3px]" aria-hidden="true">
        {points.map((point) => (
          <div
            key={point.key}
            className="flex h-32 flex-1 items-end justify-center gap-[2px]"
            title={`${point.label} — ${series
              .map(
                (seriesItem) =>
                  `${seriesItem.label} ${(point.values[seriesItem.key] ?? 0).toLocaleString("en-IN")}`,
              )
              .join(" · ")} ${unit}`}
          >
            {series.map((seriesItem) => {
              const value = point.values[seriesItem.key] ?? 0;
              const height = value === 0 ? 0 : Math.max(2, (value / max) * 100);
              return (
                <span
                  key={seriesItem.key}
                  className={`w-full max-w-[8px] rounded-t-[2px] ${seriesItem.className}`}
                  style={{ height: `${height}%` }}
                />
              );
            })}
          </div>
        ))}
      </div>

      <div
        className="text-muted-foreground mt-1.5 flex gap-[3px] text-[10px] tabular-nums"
        aria-hidden="true"
      >
        {points.map((point, position) => (
          <span
            key={point.key}
            className="flex-1 truncate text-center whitespace-nowrap"
          >
            {position % labelEvery === 0 ? point.label : ""}
          </span>
        ))}
      </div>

      <p className="sr-only">{summary}</p>

      <div className="border-border mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 border-t pt-2">
        {totals.map((seriesItem) => (
          <span
            key={seriesItem.key}
            className="text-muted-foreground inline-flex items-center gap-1.5 text-[11.5px]"
          >
            <span
              className={`size-2 rounded-[2px] ${seriesItem.className}`}
              aria-hidden="true"
            />
            {seriesItem.label}
            <span className="text-foreground font-medium tabular-nums">
              {seriesItem.total.toLocaleString("en-IN")} {unit}
            </span>
          </span>
        ))}
      </div>

      {caption ? (
        <figcaption className="text-muted-foreground mt-1 text-[11px]">
          {caption}
        </figcaption>
      ) : null}
    </figure>
  );
}

export type BarListItem = {
  key: string;
  label: string;
  value: number;
  formatted: string;
  hint?: string;
};

/** Labelled proportion list — the label and value are always visible as text. */
export function BarList({
  items,
  emptyLabel,
  barClassName = "bg-primary/30",
}: {
  items: BarListItem[];
  emptyLabel: string;
  barClassName?: string;
}) {
  if (items.length === 0) {
    return (
      <p className="text-muted-foreground px-4 py-4 text-[12.5px] sm:px-5">
        {emptyLabel}
      </p>
    );
  }

  const max = Math.max(1, ...items.map((item) => item.value));

  return (
    <ul className="divide-border divide-y">
      {items.map((item) => (
        <li key={item.key} className="px-4 py-2.5 sm:px-5">
          <div className="flex items-baseline justify-between gap-3">
            <p className="min-w-0 truncate text-[12.5px]">{item.label}</p>
            <p className="shrink-0 text-[12px] font-medium tabular-nums">
              {item.formatted}
            </p>
          </div>
          {item.hint ? (
            <p className="text-muted-foreground mt-0.5 text-[11px]">
              {item.hint}
            </p>
          ) : null}
          <div
            className="bg-surface-sunken mt-1.5 h-1 overflow-hidden rounded-full"
            aria-hidden="true"
          >
            <div
              className={`h-full rounded-full ${barClassName}`}
              style={{ width: `${Math.max(2, (item.value / max) * 100)}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
