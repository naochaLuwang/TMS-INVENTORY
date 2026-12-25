"use client";

import { useActionState, useState } from "react";
import { deleteStaffAction, type FormState } from "@/modules/staff/actions";
import {
  dangerButtonClass,
  FormError,
  secondaryButtonSmClass,
} from "@/components/shared/form";

const initialState: FormState = {};

export function DeleteStaffButton({
  userId,
  label,
  compact = false,
}: {
  userId: string;
  label: string;
  compact?: boolean;
}) {
  const [confirming, setConfirming] = useState(false);
  const [state, action, pending] = useActionState(
    deleteStaffAction,
    initialState,
  );

  if (compact) {
    return (
      <span className="inline-flex flex-col items-end gap-1">
        {!confirming ? (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="text-danger text-[12.5px] font-medium hover:underline"
          >
            Delete
          </button>
        ) : (
          <form action={action} className="inline-flex items-center gap-1.5">
            <input type="hidden" name="userId" value={userId} />
            <button
              type="submit"
              disabled={pending}
              className="bg-danger text-danger-foreground rounded px-2 py-0.5 text-[11.5px] font-medium disabled:opacity-50"
            >
              {pending ? "Deleting..." : "Confirm"}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => setConfirming(false)}
              className="text-muted-foreground text-[11.5px] hover:underline"
            >
              Cancel
            </button>
          </form>
        )}
        {state.error ? (
          <span className="text-danger max-w-[260px] text-right text-[11px] leading-tight">
            {state.error}
          </span>
        ) : null}
      </span>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-muted-foreground text-[12.5px]">
        Permanently deletes{" "}
        <span className="text-foreground font-medium">{label}</span> and revokes
        sign-in. Accounts with recorded sales, shifts, or inventory history
        cannot be deleted — deactivate them instead.
      </p>
      <FormError error={state.error} correlationId={state.correlationId} />
      {!confirming ? (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className={dangerButtonClass}
        >
          Delete user
        </button>
      ) : (
        <form action={action} className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="userId" value={userId} />
          <button
            type="submit"
            disabled={pending}
            className={dangerButtonClass}
          >
            {pending ? "Deleting..." : `Confirm delete ${label}`}
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => setConfirming(false)}
            className={secondaryButtonSmClass}
          >
            Cancel
          </button>
        </form>
      )}
    </div>
  );
}
