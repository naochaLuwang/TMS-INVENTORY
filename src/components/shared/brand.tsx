import type { SVGProps } from "react";

/**
 * Brand mark: three stacked shelf levels of decreasing length (stock running
 * down). The top level carries the theme accent. Fill uses the current text
 * colour, so it works in light and dark mode.
 */
export function BrandMark({
  className = "size-7",
  ...props
}: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden
      className={className}
      {...props}
    >
      <rect
        x="3"
        y="4"
        width="18"
        height="4"
        rx="2"
        style={{ fill: "var(--accent)" }}
      />
      <rect x="3" y="10" width="13" height="4" rx="2" fill="currentColor" />
      <rect x="3" y="16" width="8" height="4" rx="2" fill="currentColor" />
    </svg>
  );
}

/** Mark plus the full brand name, with the product descriptor beneath. */
export function BrandLockup({
  descriptor = "Operations",
  className = "",
}: {
  descriptor?: string;
  className?: string;
}) {
  return (
    <div className={`flex min-w-0 items-center gap-2.5 ${className}`}>
      <BrandMark className="text-foreground size-7 shrink-0" />
      <div className="min-w-0 leading-none">
        <p className="truncate text-[13px] font-semibold tracking-tight">
          The Makeup Store
        </p>
        <p className="text-muted-foreground mt-1 truncate text-[10px] tracking-[0.18em] uppercase">
          {descriptor}
        </p>
      </div>
    </div>
  );
}
