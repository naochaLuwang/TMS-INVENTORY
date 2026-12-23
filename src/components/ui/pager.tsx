import Link from "next/link";

const pagerLink =
  "border-border bg-surface hover:bg-surface-muted inline-flex h-10 items-center rounded border px-3 text-[12px] font-medium transition-colors sm:h-7 sm:px-2.5";

/**
 * Server-rendered pagination: the caller owns the URL, so every list keeps its
 * filters in Next's search params instead of client state.
 */
export function Pager({
  page,
  pageCount,
  total,
  label,
  href,
}: {
  page: number;
  pageCount: number;
  total: number;
  label: string;
  href: (page: number) => string;
}) {
  if (pageCount <= 1) return null;

  return (
    <nav
      aria-label={`${label} pages`}
      className="border-border flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 sm:px-5 sm:py-2.5"
    >
      <p className="text-muted-foreground text-[12px]">
        Page {page} of {pageCount} · {total.toLocaleString("en-IN")} {label}
      </p>
      <div className="flex items-center gap-1.5">
        {page > 1 ? (
          <Link href={href(page - 1)} rel="prev" className={pagerLink}>
            Previous
          </Link>
        ) : (
          <span className={`${pagerLink} pointer-events-none opacity-40`}>
            Previous
          </span>
        )}
        {page < pageCount ? (
          <Link href={href(page + 1)} rel="next" className={pagerLink}>
            Next
          </Link>
        ) : (
          <span className={`${pagerLink} pointer-events-none opacity-40`}>
            Next
          </span>
        )}
      </div>
    </nav>
  );
}
