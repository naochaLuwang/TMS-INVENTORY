"use client";

import { secondaryButtonClass } from "@/components/shared/form";

export function CancelDraftButton() {
  return (
    <button
      type="submit"
      onClick={(event) => {
        if (
          !window.confirm(
            "Cancel this draft purchase invoice? It has not moved any stock.",
          )
        ) {
          event.preventDefault();
        }
      }}
      className={secondaryButtonClass}
    >
      Cancel draft
    </button>
  );
}
