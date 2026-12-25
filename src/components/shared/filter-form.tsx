"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import Link from "next/link";
import { SlidersHorizontal, X } from "lucide-react";
import {
  primaryButtonClass,
  secondaryButtonClass,
} from "@/components/shared/form";

export function ResponsiveFilterForm({
  action,
  sheetTitle = "Filters",
  variant = "card",
  search,
  mobileSummary,
  filterCount = 0,
  hasFilters = false,
  resetHref,
  hiddenFields,
  children,
}: {
  action: string;
  sheetTitle?: string;
  variant?: "card" | "bar" | "plain";
  search?: ReactNode;
  mobileSummary?: string;
  filterCount?: number;
  hasFilters?: boolean;
  resetHref?: string;
  hiddenFields?: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    function onCloseOverlays() {
      setOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("tms:close-overlays", onCloseOverlays);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("tms:close-overlays", onCloseOverlays);
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  const formClass =
    variant === "bar"
      ? "border-border border-b bg-surface p-2.5 sm:flex sm:flex-wrap sm:items-end sm:gap-2.5 sm:px-5 sm:py-3"
      : variant === "plain"
        ? "sm:flex sm:flex-wrap sm:items-end sm:gap-2"
        : "border-border bg-surface shadow-card rounded-lg border p-2.5 sm:flex sm:flex-wrap sm:items-end sm:gap-2 sm:p-3";

  const sheetClass = open
    ? "bg-surface fixed inset-x-0 bottom-0 z-50 flex max-h-[88dvh] flex-col overflow-hidden rounded-t-2xl border-t shadow-xl sm:contents"
    : "hidden sm:contents";

  const bodyClass = open
    ? "flex-1 space-y-3 overflow-y-auto px-4 py-4 [&_input]:min-h-11 [&_select]:min-h-11 sm:contents sm:space-y-0 sm:px-0 sm:py-0 sm:[&_input]:min-h-0 sm:[&_select]:min-h-0"
    : "sm:contents";

  const actionsClass = open
    ? "border-border bg-surface flex shrink-0 items-center gap-2 border-t px-4 py-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] sm:contents sm:border-0 sm:p-0"
    : "sm:contents";

  return (
    <form action={action} method="get" className={formClass}>
      {hiddenFields}

      <div className="flex items-center gap-2 sm:contents">
        {search ? (
          <div className="min-w-0 flex-1">{search}</div>
        ) : (
          <p className="text-muted-foreground min-w-0 flex-1 truncate px-1 text-[12.5px] sm:hidden">
            {mobileSummary ?? sheetTitle}
          </p>
        )}
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={`Open ${sheetTitle.toLowerCase()}${filterCount > 0 ? ` (${filterCount} active)` : ""}`}
          aria-expanded={open}
          className="border-border bg-surface text-muted-foreground hover:text-foreground relative grid size-11 shrink-0 place-items-center rounded-lg border transition-colors sm:hidden"
        >
          <SlidersHorizontal className="size-[18px]" aria-hidden />
          {filterCount > 0 ? (
            <span className="bg-accent text-primary-foreground absolute -top-1 -right-1 grid h-5 min-w-5 place-items-center rounded-full px-1 text-[10px] font-semibold tabular-nums">
              {filterCount}
            </span>
          ) : null}
        </button>
      </div>

      {open ? (
        <button
          type="button"
          aria-label={`Close ${sheetTitle.toLowerCase()}`}
          onClick={() => setOpen(false)}
          className="bg-foreground/30 fixed inset-0 z-40 sm:hidden"
        />
      ) : null}

      <div
        role={open ? "dialog" : undefined}
        aria-modal={open ? "true" : undefined}
        aria-labelledby={open ? titleId : undefined}
        className={sheetClass}
      >
        <div className="border-border bg-surface flex shrink-0 items-center justify-between border-b px-4 py-3 sm:hidden">
          <h2 id={titleId} className="text-[15px] font-semibold">
            {sheetTitle}
          </h2>
          <button
            type="button"
            autoFocus={open}
            onClick={() => setOpen(false)}
            aria-label={`Close ${sheetTitle.toLowerCase()}`}
            className="text-muted-foreground hover:text-foreground grid size-9 place-items-center rounded-full transition-colors"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>

        <div className={bodyClass}>{children}</div>

        <div className={actionsClass}>
          <button
            type="submit"
            className={`${primaryButtonClass} min-h-11 flex-1 sm:flex-none`}
          >
            Apply
          </button>
          {hasFilters && resetHref ? (
            <Link
              href={resetHref}
              onClick={() => setOpen(false)}
              className={`${secondaryButtonClass} min-h-11`}
            >
              Clear
            </Link>
          ) : null}
        </div>
      </div>
    </form>
  );
}
