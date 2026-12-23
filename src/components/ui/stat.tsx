import Link from "next/link";
import type { ReactNode } from "react";

export function Stat({
  label,
  value,
  hint,
  href,
  tone = "default",
  compact = false,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  href?: string;
  tone?: "default" | "warning" | "danger" | "success";
  compact?: boolean;
}) {
  const valueTone =
    tone === "warning"
      ? "text-warning"
      : tone === "danger"
        ? "text-danger"
        : tone === "success"
          ? "text-success"
          : "text-foreground";

  const body = (
    <>
      <p
        className={
          compact
            ? "text-muted-foreground text-[11px] font-medium"
            : "text-muted-foreground text-[11px] font-medium sm:tracking-[0.08em] sm:uppercase"
        }
      >
        {label}
      </p>
      <p
        className={`mt-1.5 leading-none font-semibold tabular-nums ${
          compact ? "text-[19px]" : "text-[20px] sm:text-[24px]"
        } ${valueTone}`}
      >
        {value}
      </p>
      {hint && !compact ? (
        <p className="text-muted-foreground mt-1 hidden text-[12px] sm:block">
          {hint}
        </p>
      ) : null}
    </>
  );

  const className = compact
    ? "bg-surface shadow-card block rounded-lg border p-3 transition-colors"
    : "bg-surface shadow-card block rounded-lg border p-3 transition-colors sm:p-4";

  if (!href) return <div className={className}>{body}</div>;

  return (
    <Link href={href} className={`${className} hover:border-border-strong`}>
      {body}
    </Link>
  );
}

export function StatGrid({ children }: { children: ReactNode }) {
  return (
    <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
      {children}
    </div>
  );
}
