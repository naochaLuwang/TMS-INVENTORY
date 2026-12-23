"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { createGiftCardAction, type FormState } from "@/modules/pos/actions";
import {
  Field,
  FormError,
  inputClass,
  primaryButtonClass,
} from "@/components/shared/form";

const initialState: FormState = {};

export function GiftCardForm() {
  const router = useRouter();
  const [state, action, pending] = useActionState(
    createGiftCardAction,
    initialState,
  );

  useEffect(() => {
    if (state.ok) router.refresh();
  }, [state.ok, router]);

  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <Field label="Amount (₹)" htmlFor="gc-amount">
        <input
          id="gc-amount"
          name="initialAmount"
          type="number"
          min="1"
          step="1"
          required
          placeholder="1000"
          className={inputClass}
        />
      </Field>
      <Field label="Code (optional)" htmlFor="gc-code">
        <input
          id="gc-code"
          name="code"
          maxLength={32}
          placeholder="Auto GC-XXXXXXXX"
          className={`${inputClass} font-mono uppercase`}
        />
      </Field>
      <Field label="Recipient name" htmlFor="gc-name">
        <input
          id="gc-name"
          name="issuedToName"
          maxLength={100}
          placeholder="Optional"
          className={inputClass}
        />
      </Field>
      <Field label="Phone" htmlFor="gc-phone">
        <input
          id="gc-phone"
          name="issuedToPhone"
          maxLength={20}
          placeholder="Optional"
          className={inputClass}
        />
      </Field>
      <Field label="Expires at (optional)" htmlFor="gc-exp">
        <input
          id="gc-exp"
          name="expiresAt"
          type="datetime-local"
          className={inputClass}
        />
      </Field>

      <div className="sm:col-span-2 lg:col-span-5">
        <FormError error={state.error} correlationId={state.correlationId} />
        {state.ok ? (
          <p className="text-success mb-2 text-[12px]" role="status">
            Gift card issued.
          </p>
        ) : null}
        <button type="submit" disabled={pending} className={primaryButtonClass}>
          {pending ? "Issuing…" : "Issue gift card"}
        </button>
      </div>
    </form>
  );
}
