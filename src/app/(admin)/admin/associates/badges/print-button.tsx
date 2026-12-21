"use client";

import { Printer } from "lucide-react";
import { primaryButtonClass } from "@/components/shared/form";

export function PrintBadgesButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className={primaryButtonClass}
    >
      <Printer className="size-4" aria-hidden />
      Print badges
    </button>
  );
}
