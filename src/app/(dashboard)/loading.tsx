export default function DashboardLoading() {
  return (
    <div className="space-y-6 sm:space-y-7" aria-busy="true" aria-live="polite">
      <div className="space-y-2">
        <div className="bg-surface-muted h-3 w-24 animate-pulse rounded" />
        <div className="bg-surface-muted h-7 w-56 animate-pulse rounded" />
        <div className="bg-surface-muted h-3 w-72 animate-pulse rounded" />
      </div>

      <div className="flex items-center justify-between gap-3">
        <div className="bg-surface-muted h-8 w-64 animate-pulse rounded-md" />
        <div className="bg-surface-muted hidden h-3 w-56 animate-pulse rounded sm:block" />
      </div>

      <div className="space-y-2.5 sm:space-y-3">
        {[0, 1].map((row) => (
          <div
            key={row}
            className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4"
          >
            {Array.from({ length: 4 }).map((_, index) => (
              <div
                key={index}
                className="bg-surface shadow-card rounded-lg border p-4"
              >
                <div className="bg-surface-muted h-3 w-20 animate-pulse rounded" />
                <div className="bg-surface-muted mt-3 h-6 w-16 animate-pulse rounded" />
                <div className="bg-surface-muted mt-2 h-2.5 w-24 animate-pulse rounded" />
              </div>
            ))}
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="bg-surface shadow-card h-64 animate-pulse rounded-lg border lg:col-span-2" />
        <div className="space-y-4">
          <div className="bg-surface shadow-card h-32 animate-pulse rounded-lg border" />
          <div className="bg-surface shadow-card h-28 animate-pulse rounded-lg border" />
        </div>
      </div>

      <div className="bg-surface shadow-card h-40 animate-pulse rounded-lg border" />
    </div>
  );
}
