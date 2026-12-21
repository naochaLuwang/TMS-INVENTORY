"use client";

export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="border-border hover:bg-surface-muted no-print h-9 rounded-md border px-3 text-sm"
    >
      Print
    </button>
  );
}
