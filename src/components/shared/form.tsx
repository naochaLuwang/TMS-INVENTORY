import type { ReactNode } from "react";

const focusRing =
  "focus:border-accent/60 focus:ring-2 focus:ring-accent/15 focus:outline-none";

export const inputClass = `border-border bg-surface h-9 w-full rounded-md border px-2.5 text-[13px] transition-colors outline-none placeholder:text-muted-foreground/70 ${focusRing}`;

export const selectClass = inputClass;

export const textareaClass = `border-border bg-surface focus:border-accent/60 focus:ring-2 focus:ring-accent/15 min-h-20 w-full rounded-md border px-2.5 py-2 text-[13px] outline-none`;

const buttonBase =
  "inline-flex items-center justify-center gap-1.5 rounded-md text-[13px] font-medium transition-colors disabled:pointer-events-none disabled:opacity-60";

export const primaryButtonClass = `${buttonBase} bg-primary text-primary-foreground hover:bg-primary/90 h-9 px-3.5`;

export const secondaryButtonClass = `${buttonBase} border-border bg-surface hover:bg-surface-muted h-9 border px-3.5`;

export const dangerButtonClass = `${buttonBase} border-danger/30 bg-danger-soft text-danger hover:bg-danger/10 h-9 border px-3.5`;

export const secondaryButtonSmClass = `${buttonBase} border-border bg-surface hover:bg-surface-muted h-8 border px-2.5 text-[12px]`;

export const buttonClass = primaryButtonClass;
export const buttonLinkClass = primaryButtonClass;
export const secondaryLinkClass = secondaryButtonClass;

export const backLinkClass =
  "text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-[12.5px] transition-colors";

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
      <label htmlFor={htmlFor} className="text-[12.5px] font-medium">
        {label}
      </label>
      {children}
      {hint ? (
        <p className="text-muted-foreground text-[11.5px]">{hint}</p>
      ) : null}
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
    <p
      role="alert"
      className="border-danger/25 bg-danger-soft text-danger rounded-md border px-3 py-2 text-[12.5px]"
    >
      {error}
      {correlationId ? (
        <span className="text-muted-foreground"> (ref {correlationId})</span>
      ) : null}
    </p>
  );
}
