"use client";

import { useActionState } from "react";
import {
  postAdjustmentAction,
  postOpeningAction,
  postReceiptAction,
  type FormState,
} from "@/modules/inventory/actions";
import {
  buttonClass,
  Field,
  FormError,
  inputClass,
} from "@/components/shared/form";
import {
  StockLineFields,
  type CatalogOption,
  type LocationOption,
} from "./stock-line-fields";

const initialState: FormState = {};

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
    <form action={action} className="space-y-4">
      <StockLineFields
        idPrefix="opening"
        locations={locations}
        catalog={catalog}
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Quantity" htmlFor="opening-qty">
          <input
            id="opening-qty"
            name="qty"
            type="number"
            min={1}
            step={1}
            required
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
      <FormError error={state.error} correlationId={state.correlationId} />
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Posting..." : "Post opening stock"}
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
    <form action={action} className="space-y-4">
      <StockLineFields
        idPrefix="receipt"
        locations={locations}
        catalog={catalog}
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Quantity received" htmlFor="receipt-qty">
          <input
            id="receipt-qty"
            name="qty"
            type="number"
            min={1}
            step={1}
            required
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
      <FormError error={state.error} correlationId={state.correlationId} />
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Receiving..." : "Receive stock"}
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
    <form action={action} className="space-y-4">
      <StockLineFields
        idPrefix="adjustment"
        locations={locations}
        catalog={catalog}
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Change (+/− units)" htmlFor="adjustment-delta">
          <input
            id="adjustment-delta"
            name="qtyDelta"
            type="number"
            step={1}
            required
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
      <FormError error={state.error} correlationId={state.correlationId} />
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Posting..." : "Post adjustment"}
      </button>
    </form>
  );
}
