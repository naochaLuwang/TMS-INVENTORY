"use client";

export function PrintPageTrigger() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="bg-accent text-accent-foreground ml-1 h-7 rounded-md px-3 text-[12px] font-medium"
    >
      Print
    </button>
  );
}
