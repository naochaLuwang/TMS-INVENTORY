import Link from "next/link";
import type { ReactNode } from "react";

export function Stat({
  label,
  value,
  hint,
  href,
  tone = "default",
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  href?: string;
  tone?: "default" | "warning" | "danger" | "success";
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
      <p className="text-muted-foreground text-[11px] font-medium tracking-[0.08em] uppercase">
        {label}
      </p>
      <p
        className={`mt-1.5 text-[22px] leading-none font-semibold tabular-nums sm:text-[24px] ${valueTone}`}
      >
        {value}
      </p>
      {hint ? (
        <p className="text-muted-foreground mt-1 text-[12px]">{hint}</p>
      ) : null}
    </>
  );

  const className =
    "bg-surface shadow-card block rounded-lg border p-4 transition-colors";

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
