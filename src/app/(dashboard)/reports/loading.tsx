export default function ReportsLoading() {
  return (
    <div className="space-y-4" aria-busy="true" aria-live="polite">
      <div className="space-y-2">
        <div className="bg-surface-muted h-3 w-20 animate-pulse rounded" />
        <div className="bg-surface-muted h-7 w-56 animate-pulse rounded" />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="bg-surface border-border h-24 animate-pulse rounded-lg border"
          />
        ))}
      </div>
      <div className="bg-surface border-border h-72 animate-pulse rounded-lg border" />
    </div>
  );
}
