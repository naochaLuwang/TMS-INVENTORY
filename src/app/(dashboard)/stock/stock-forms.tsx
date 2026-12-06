"use client";

import { useActionState, type ReactNode } from "react";
import {
  postAdjustmentAction,
  postOpeningAction,
  postReceiptAction,
  type FormState,
} from "@/modules/inventory/actions";
import {
  Field,
  FormError,
  inputClass,
  primaryButtonClass,
} from "@/components/shared/form";
import {
  StockLineFields,
  type CatalogOption,
  type LocationOption,
} from "./stock-line-fields";

const initialState: FormState = {};

function FormSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <fieldset className="space-y-3">
      <legend className="text-muted-foreground text-[10px] font-semibold tracking-[0.12em] uppercase">
        {title}
      </legend>
      {children}
    </fieldset>
  );
}

export function OpeningForm({
  locations,
  catalog,
}: {
  locations: LocationOption[];
  catalog: CatalogOption[];
}) {
  const [state, action, pending] = useActionState(
    postOpeningAction,
    initialState,
  );

  return (
    <form action={action} className="space-y-6">
      <FormSection title="Product and location">
        <StockLineFields
          idPrefix="opening"
          locations={locations}
          catalog={catalog}
        />
      </FormSection>

      <FormSection title="Counted quantity">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Quantity" htmlFor="opening-qty">
            <input
              id="opening-qty"
              name="qty"
              type="number"
              min={1}
              step={1}
              required
              inputMode="numeric"
              className={inputClass}
            />
          </Field>
          <Field label="Unit cost (optional)" htmlFor="opening-cost">
            <input
              id="opening-cost"
              name="unitCost"
              type="number"
              min={0}
              step="0.0001"
              inputMode="decimal"
              className={inputClass}
            />
          </Field>
          <Field label="Reference (optional)" htmlFor="opening-ref">
            <input
              id="opening-ref"
              name="referenceNo"
              maxLength={80}
              className={inputClass}
            />
          </Field>
        </div>
      </FormSection>

      <FormError error={state.error} correlationId={state.correlationId} />
      <button
        type="submit"
        disabled={pending}
        className={`${primaryButtonClass} w-full sm:w-auto`}
      >
        {pending ? "Posting…" : "Post opening stock"}
      </button>
    </form>
  );
}

export function ReceiptForm({
  locations,
  catalog,
}: {
  locations: LocationOption[];
  catalog: CatalogOption[];
}) {
  const [state, action, pending] = useActionState(
    postReceiptAction,
    initialState,
  );

  return (
    <form action={action} className="space-y-6">
      <FormSection title="Product and location">
        <StockLineFields
          idPrefix="receipt"
          locations={locations}
          catalog={catalog}
        />
      </FormSection>

      <FormSection title="Received quantity">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Quantity received" htmlFor="receipt-qty">
            <input
              id="receipt-qty"
              name="qty"
              type="number"
              min={1}
              step={1}
              required
              inputMode="numeric"
              className={inputClass}
            />
          </Field>
          <Field label="Unit cost" htmlFor="receipt-cost">
            <input
              id="receipt-cost"
              name="unitCost"
              type="number"
              min={0}
              step="0.0001"
              inputMode="decimal"
              className={inputClass}
            />
          </Field>
          <Field label="GRN / reference" htmlFor="receipt-ref">
            <input
              id="receipt-ref"
              name="referenceNo"
              maxLength={80}
              className={inputClass}
            />
          </Field>
        </div>
      </FormSection>

      <FormError error={state.error} correlationId={state.correlationId} />
      <button
        type="submit"
        disabled={pending}
        className={`${primaryButtonClass} w-full sm:w-auto`}
      >
        {pending ? "Receiving…" : "Receive stock"}
      </button>
    </form>
  );
}

export function AdjustmentForm({
  locations,
  catalog,
}: {
  locations: LocationOption[];
  catalog: CatalogOption[];
}) {
  const [state, action, pending] = useActionState(
    postAdjustmentAction,
    initialState,
  );

  return (
    <form action={action} className="space-y-6">
      <FormSection title="Product and location">
        <StockLineFields
          idPrefix="adjustment"
          locations={locations}
          catalog={catalog}
        />
      </FormSection>

      <FormSection title="Correction">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Change (+/− units)" htmlFor="adjustment-delta">
            <input
              id="adjustment-delta"
              name="qtyDelta"
              type="number"
              step={1}
              required
              inputMode="numeric"
              className={inputClass}
            />
          </Field>
          <Field label="Reference (optional)" htmlFor="adjustment-ref">
            <input
              id="adjustment-ref"
              name="referenceNo"
              maxLength={80}
              className={inputClass}
            />
          </Field>
          <Field label="Reason" htmlFor="adjustment-reason">
            <input
              id="adjustment-reason"
              name="reason"
              required
              maxLength={300}
              className={inputClass}
            />
          </Field>
        </div>
      </FormSection>

      <FormError error={state.error} correlationId={state.correlationId} />
      <button
        type="submit"
        disabled={pending}
        className={`${primaryButtonClass} w-full sm:w-auto`}
      >
        {pending ? "Posting…" : "Post adjustment"}
      </button>
    </form>
  );
}
