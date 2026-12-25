"use client";

import { Printer } from "lucide-react";
import { primaryButtonClass } from "@/components/shared/form";

export function PrintLabelsButton({ count }: { count: number }) {
  return (
    <button
      type="button"
      disabled={count === 0}
      onClick={() => window.print()}
      className={primaryButtonClass}
    >
      <Printer className="mr-1.5 inline size-4" aria-hidden />
      Print {count} label{count === 1 ? "" : "s"}
    </button>
  );
}
