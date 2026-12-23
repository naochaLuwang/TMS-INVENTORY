import type { ReactNode } from "react";

export function EmptyState({
  title,
  description,
  action,
  compact = false,
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div
      className={`flex flex-col items-start gap-2 px-4 sm:px-5 ${
        compact ? "py-4 sm:py-5" : "py-6 sm:py-8"
      }`}
    >
      <p className="text-[13px] font-medium">{title}</p>
      {description ? (
        <p className="text-muted-foreground max-w-md text-[12.5px]">
          {description}
        </p>
      ) : null}
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}
