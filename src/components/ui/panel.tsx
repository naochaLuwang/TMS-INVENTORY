import type { ReactNode } from "react";

export function Panel({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`bg-surface shadow-card overflow-hidden rounded-lg border ${className}`}
    >
      {children}
    </section>
  );
}

export function PanelHeader({
  title,
  description,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="border-border flex items-start justify-between gap-3 border-b px-4 py-2.5 sm:px-5 sm:py-3">
      <div className="min-w-0">
        <h2 className="text-[13px] font-semibold tracking-tight sm:text-sm">
          {title}
        </h2>
        {description ? (
          <p className="text-muted-foreground mt-0.5 line-clamp-2 text-[12px] sm:line-clamp-none">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex shrink-0 items-center gap-2">{actions}</div>
      ) : null}
    </div>
  );
}
