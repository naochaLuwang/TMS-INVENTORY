import Link from "next/link";

export type SegmentedLink = {
  label: string;
  href: string;
  active: boolean;
  count?: number;
  tone?: "default" | "danger" | "warning";
};

/** URL-driven filter chips: server-rendered, no client state. */
export function SegmentedLinks({
  items,
  label,
}: {
  items: SegmentedLink[];
  label: string;
}) {
  return (
    <nav aria-label={label} className="max-w-full overflow-x-auto">
      <ul className="bg-surface shadow-card inline-flex min-w-max items-center gap-0.5 rounded-md border p-0.5">
        {items.map((item) => {
          const countClass = item.active
            ? "bg-primary-foreground/20 text-primary-foreground"
            : item.tone === "danger" && (item.count ?? 0) > 0
              ? "bg-danger-soft text-danger"
              : item.tone === "warning" && (item.count ?? 0) > 0
                ? "bg-warning-soft text-warning"
                : "bg-surface-muted text-muted-foreground";
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={item.active ? "page" : undefined}
                className={`inline-flex h-10 items-center gap-1.5 rounded px-3 text-[12.5px] font-medium whitespace-nowrap transition-colors sm:h-7 sm:px-2.5 sm:text-[12px] ${
                  item.active
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <span>{item.label}</span>
                {item.count !== undefined ? (
                  <span
                    className={`rounded-full px-1.5 py-0 text-[10.5px] font-semibold tabular-nums ${countClass}`}
                  >
                    {item.count}
                  </span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
