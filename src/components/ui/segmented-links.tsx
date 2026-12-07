import Link from "next/link";

export type SegmentedLink = {
  label: string;
  href: string;
  active: boolean;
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
    <nav aria-label={label}>
      <ul className="bg-surface shadow-card inline-flex items-center gap-0.5 rounded-md border p-0.5">
        {items.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={item.active ? "page" : undefined}
              className={`inline-flex h-7 items-center rounded px-2.5 text-[12px] font-medium transition-colors ${
                item.active
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
