"use client";

import { useActionState, useState } from "react";
import { Pencil, X } from "lucide-react";
import { updatePosCustomerAction, type FormState } from "@/modules/pos/actions";
import {
  FormError,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/components/shared/form";

const initialState: FormState = {};

export function EditCustomerButton({
  customer,
}: {
  customer: {
    id: string;
    name: string;
    phone: string | null;
    email: string | null;
    gstin: string | null;
  };
}) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(
    async (prev: FormState, formData: FormData) => {
      const res = await updatePosCustomerAction(prev, formData);
      if (res.ok) setOpen(false);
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
        <Pencil className="mr-1.5 inline size-3.5" aria-hidden />
        Edit
      </button>

      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Edit customer"
          onClick={() => setOpen(false)}
        >
          <div
            className="border-border bg-surface w-full max-w-md rounded-lg border shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="border-border flex items-center justify-between border-b px-4 py-3">
              <h2 className="text-[14px] font-semibold">Edit customer</h2>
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
              <input type="hidden" name="customerId" value={customer.id} />
              <FormError error={state.error} />
              <div className="space-y-1">
                <label
                  htmlFor="edit-cust-name"
                  className="text-muted-foreground text-[11px] font-medium uppercase"
                >
                  Full name *
                </label>
                <input
                  id="edit-cust-name"
                  name="name"
                  required
                  defaultValue={customer.name}
                  className={inputClass}
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="edit-cust-phone"
                  className="text-muted-foreground text-[11px] font-medium uppercase"
                >
                  Phone
                </label>
                <input
                  id="edit-cust-phone"
                  name="phone"
                  type="tel"
                  defaultValue={customer.phone ?? ""}
                  className={inputClass}
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="edit-cust-email"
                  className="text-muted-foreground text-[11px] font-medium uppercase"
                >
                  Email
                </label>
                <input
                  id="edit-cust-email"
                  name="email"
                  type="email"
                  defaultValue={customer.email ?? ""}
                  className={inputClass}
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="edit-cust-gstin"
                  className="text-muted-foreground text-[11px] font-medium uppercase"
                >
                  GSTIN
                </label>
                <input
                  id="edit-cust-gstin"
                  name="gstin"
                  defaultValue={customer.gstin ?? ""}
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
                  {pending ? "Saving…" : "Save changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </>
  );
}
