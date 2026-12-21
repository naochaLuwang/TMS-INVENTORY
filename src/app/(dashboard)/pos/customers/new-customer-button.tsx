"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { UserPlus, X } from "lucide-react";
import { createPosCustomerAction, type FormState } from "@/modules/pos/actions";
import {
  FormError,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/components/shared/form";

const initialState: FormState & { customerId?: string } = {};

export function NewCustomerButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(
    async (prev: FormState & { customerId?: string }, formData: FormData) => {
      const res = await createPosCustomerAction(prev, formData);
      if (res.ok && res.customerId) {
        setOpen(false);
        router.push(`/pos/customers/${res.customerId}`);
      }
      return res;
    },
    initialState,
  );

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={secondaryButtonClass}
      >
        <UserPlus className="mr-1.5 inline size-3.5" aria-hidden />
        New customer
      </button>

      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="New customer"
          onClick={() => setOpen(false)}
        >
          <div
            className="border-border bg-surface w-full max-w-md rounded-lg border shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="border-border flex items-center justify-between border-b px-4 py-3">
              <h2 className="text-[14px] font-semibold">New customer</h2>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close"
                className="border-border hover:bg-surface-muted flex size-8 items-center justify-center rounded-md border"
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>
            <form action={action} className="space-y-3 p-4">
              <FormError error={state.error} />
              <div className="space-y-1">
                <label
                  htmlFor="new-cust-name"
                  className="text-muted-foreground text-[11px] font-medium uppercase"
                >
                  Full name *
                </label>
                <input
                  id="new-cust-name"
                  name="name"
                  required
                  placeholder="Customer name"
                  className={inputClass}
                  autoFocus
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="new-cust-phone"
                  className="text-muted-foreground text-[11px] font-medium uppercase"
                >
                  Phone
                </label>
                <input
                  id="new-cust-phone"
                  name="phone"
                  type="tel"
                  placeholder="10-digit mobile number"
                  className={inputClass}
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="new-cust-email"
                  className="text-muted-foreground text-[11px] font-medium uppercase"
                >
                  Email
                </label>
                <input
                  id="new-cust-email"
                  name="email"
                  type="email"
                  placeholder="Optional"
                  className={inputClass}
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="new-cust-gstin"
                  className="text-muted-foreground text-[11px] font-medium uppercase"
                >
                  GSTIN
                </label>
                <input
                  id="new-cust-gstin"
                  name="gstin"
                  placeholder="Optional"
                  className={inputClass}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className={secondaryButtonClass}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={pending}
                  className={primaryButtonClass}
                >
                  {pending ? "Saving…" : "Save customer"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </>
  );
}
