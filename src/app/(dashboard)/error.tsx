"use client";

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="bg-surface rounded-md border p-6">
      <h1 className="text-lg font-semibold">Something went wrong</h1>
      <p className="text-muted-foreground mt-1 text-sm">
        The page could not be loaded. Try again.
        {error.digest ? (
          <span className="text-muted-foreground"> (ref {error.digest})</span>
        ) : null}
      </p>
      <button
        type="button"
        onClick={reset}
        className="bg-primary text-primary-foreground mt-4 h-9 rounded-md px-3 text-sm font-medium"
      >
        Retry
      </button>
    </div>
  );
}
