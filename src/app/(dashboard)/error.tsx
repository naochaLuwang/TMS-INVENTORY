"use client";

import { primaryButtonClass } from "@/components/shared/form";

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="bg-surface shadow-card mx-auto max-w-lg rounded-lg border p-6">
      <p className="text-danger text-[11px] font-semibold tracking-[0.14em] uppercase">
        Error
      </p>
      <h1 className="mt-1 text-[18px] font-semibold tracking-tight">
        Something went wrong
      </h1>
      <p className="text-muted-foreground mt-1 text-[13px]">
        The page could not be loaded. Nothing was saved. Try again, and quote
        the reference if it keeps failing.
        {error.digest ? (
          <span className="text-muted-foreground"> (ref {error.digest})</span>
        ) : null}
      </p>
      <button
        type="button"
        onClick={reset}
        className={`${primaryButtonClass} mt-4`}
      >
        Retry
      </button>
    </div>
  );
}
