"use client";

import { cancelTransferAction } from "@/modules/transfers/actions";
import { dangerButtonClass } from "@/components/shared/form";

export function CancelTransferButton({
  id,
  transferNo,
}: {
  id: string;
  transferNo: string;
}) {
  return (
    <form action={cancelTransferAction}>
      <input type="hidden" name="id" value={id} />
      <button
        type="submit"
        onClick={(event) => {
          if (!window.confirm(`Cancel ${transferNo}? This cannot be undone.`)) {
            event.preventDefault();
          }
        }}
        className={`${dangerButtonClass} min-h-11 sm:min-h-0`}
      >
        Cancel transfer
      </button>
    </form>
  );
}
