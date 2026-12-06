import type { ReactNode } from "react";

export const inputClass =
  "border-border bg-surface focus:border-border-strong h-9 w-full rounded-md border px-2.5 text-sm outline-none focus:ring-2 focus:ring-border-strong/30";

export const selectClass = inputClass;

export const textareaClass =
  "border-border bg-surface focus:border-border-strong min-h-20 w-full rounded-md border px-2.5 py-2 text-sm outline-none focus:ring-2 focus:ring-border-strong/30";

export const buttonClass =
  "bg-primary text-primary-foreground h-9 rounded-md px-3 text-sm font-medium disabled:opacity-60";

export const buttonLinkClass =
  "bg-primary text-primary-foreground inline-flex h-9 items-center rounded-md px-3 text-sm font-medium";

export const secondaryLinkClass =
  "border-border bg-surface hover:bg-surface-muted inline-flex h-9 items-center rounded-md border px-3 text-sm font-medium";

export const backLinkClass =
  "text-muted-foreground hover:text-foreground text-sm";

export function Field({
  label,
  htmlFor,
  hint,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="text-[13px] font-medium">
        {label}
      </label>
      {children}
      {hint ? <p className="text-muted-foreground text-xs">{hint}</p> : null}
    </div>
  );
}

export function FormError({
  error,
  correlationId,
}: {
  error?: string;
  correlationId?: string;
}) {
  if (!error) return null;
  return (
    <p role="alert" className="text-danger text-sm">
      {error}
      {correlationId ? (
        <span className="text-muted-foreground"> (ref {correlationId})</span>
      ) : null}
    </p>
  );
}
