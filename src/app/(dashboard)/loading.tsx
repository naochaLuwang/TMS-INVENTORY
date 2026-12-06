export default function DashboardLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-live="polite">
      <div className="bg-surface-muted h-7 w-48 animate-pulse rounded" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {Array.from({ length: 5 }).map((_, index) => (
          <div key={index} className="bg-surface rounded-md border p-4">
            <div className="bg-surface-muted h-3 w-20 animate-pulse rounded" />
            <div className="bg-surface-muted mt-3 h-7 w-12 animate-pulse rounded" />
          </div>
        ))}
      </div>
      <div className="bg-surface h-64 animate-pulse rounded-md border" />
    </div>
  );
}
