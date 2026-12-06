"use client";

import { useActionState } from "react";
import {
  createSupplierAction,
  updateSupplierAction,
  type FormState,
} from "@/modules/procurement/actions";
import {
  buttonClass,
  Field,
  FormError,
  inputClass,
} from "@/components/shared/form";
import type { SupplierRow } from "@/modules/procurement/server";

const initialState: FormState = {};

export function SupplierForm({ supplier }: { supplier?: SupplierRow }) {
  const action = supplier ? updateSupplierAction : createSupplierAction;
  const [state, formAction, pending] = useActionState(action, initialState);

  return (
    <form action={formAction} className="space-y-4">
      {supplier ? <input type="hidden" name="id" value={supplier.id} /> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Code"
          htmlFor="supplier-code"
          hint="Letters, numbers, dot, dash."
        >
          <input
            id="supplier-code"
            name="code"
            required
            maxLength={32}
            defaultValue={supplier?.code}
            className={inputClass}
            placeholder="SUP-001"
          />
        </Field>
        <Field label="Name" htmlFor="supplier-name">
          <input
            id="supplier-name"
            name="name"
            required
            maxLength={160}
            defaultValue={supplier?.name}
            className={inputClass}
          />
        </Field>
        <Field label="Contact person (optional)" htmlFor="supplier-contact">
          <input
            id="supplier-contact"
            name="contactName"
            maxLength={120}
            defaultValue={supplier?.contactName ?? ""}
            className={inputClass}
          />
        </Field>
        <Field label="Phone (optional)" htmlFor="supplier-phone">
          <input
            id="supplier-phone"
            name="phone"
            maxLength={40}
            defaultValue={supplier?.phone ?? ""}
            className={inputClass}
          />
        </Field>
        <Field label="Email (optional)" htmlFor="supplier-email">
          <input
            id="supplier-email"
            name="email"
            type="email"
            maxLength={160}
            defaultValue={supplier?.email ?? ""}
            className={inputClass}
          />
        </Field>
        <Field label="GSTIN (optional)" htmlFor="supplier-gstin">
          <input
            id="supplier-gstin"
            name="gstin"
            maxLength={20}
            defaultValue={supplier?.gstin ?? ""}
            className={inputClass}
          />
        </Field>
        <Field label="Payment terms (optional)" htmlFor="supplier-terms">
          <input
            id="supplier-terms"
            name="paymentTerms"
            maxLength={120}
            defaultValue={supplier?.paymentTerms ?? ""}
            className={inputClass}
            placeholder="Net 30"
          />
        </Field>
        <Field label="Lead time (days)" htmlFor="supplier-lead">
          <input
            id="supplier-lead"
            name="leadTimeDays"
            type="number"
            min={0}
            step={1}
            defaultValue={supplier?.leadTimeDays ?? 0}
            className={inputClass}
          />
        </Field>
        <div className="sm:col-span-2">
          <Field label="Address (optional)" htmlFor="supplier-address">
            <input
              id="supplier-address"
              name="address"
              maxLength={300}
              defaultValue={supplier?.address ?? ""}
              className={inputClass}
            />
          </Field>
        </div>
      </div>

      <FormError error={state.error} correlationId={state.correlationId} />

      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Saving..." : supplier ? "Save supplier" : "Create supplier"}
      </button>
    </form>
  );
}
