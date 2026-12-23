export default function PosLoading() {
  return (
    <div className="space-y-4" aria-busy="true" aria-live="polite">
      <div className="flex items-center justify-between gap-3">
        <div className="bg-surface-muted h-7 w-44 animate-pulse rounded" />
        <div className="bg-surface-muted h-8 w-52 animate-pulse rounded-md" />
      </div>
      <div className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
        <div className="bg-surface border-border h-96 animate-pulse rounded-lg border" />
        <div className="bg-surface border-border h-96 animate-pulse rounded-lg border" />
      </div>
    </div>
  );
}
