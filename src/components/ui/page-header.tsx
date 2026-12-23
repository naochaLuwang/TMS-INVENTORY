import type { ReactNode } from "react";

export function PageHeader({
  eyebrow,
  title,
  subtitle,
  meta,
  actions,
}: {
  eyebrow?: string;
  title: ReactNode;
  subtitle?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
      <div className="min-w-0">
        {eyebrow ? (
          <p className="text-accent hidden text-[11px] font-semibold tracking-[0.14em] uppercase sm:block">
            {eyebrow}
          </p>
        ) : null}
        <h1 className="text-[20px] leading-tight font-semibold tracking-tight sm:mt-1 sm:text-[26px]">
          {title}
        </h1>
        {subtitle ? (
          <p className="text-muted-foreground mt-1 line-clamp-2 max-w-2xl text-[12.5px] leading-5 sm:line-clamp-none sm:text-[13px]">
            {subtitle}
          </p>
        ) : null}
        {meta ? (
          <div className="text-muted-foreground mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] sm:mt-2 sm:text-[12px]">
            {meta}
          </div>
        ) : null}
      </div>
      {actions ? (
        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          {actions}
        </div>
      ) : null}
    </header>
  );
}
