import type { ImgHTMLAttributes } from "react";

/**
 * Brand mark: transparent M + bars operations mark, inverted automatically in
 * dark mode.
 */
export function BrandMark({
  className = "size-7",
  alt = "",
  ...props
}: ImgHTMLAttributes<HTMLImageElement>) {
  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      src="/logo-mark.png"
      alt={alt}
      aria-hidden={alt === ""}
      className={`object-contain dark:invert ${className}`}
      {...props}
    />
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
      <BrandMark className="h-6 w-9 shrink-0" />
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
