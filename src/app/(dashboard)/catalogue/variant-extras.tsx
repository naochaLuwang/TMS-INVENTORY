"use client";

import { useActionState } from "react";
import {
  addBarcodeAction,
  addBatchAction,
  type FormState,
} from "@/modules/catalog/actions";
import {
  buttonClass,
  Field,
  FormError,
  inputClass,
  selectClass,
} from "@/components/shared/form";

const initialState: FormState = {};

type Props = { variantId: string; productId: string };

export function AddBarcodeForm({ variantId, productId }: Props) {
  const [state, action, pending] = useActionState(
    addBarcodeAction,
    initialState,
  );

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="variantId" value={variantId} />
      <input type="hidden" name="productId" value={productId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Barcode" htmlFor="barcode">
          <input
            id="barcode"
            name="barcode"
            required
            maxLength={64}
            className={inputClass}
          />
        </Field>
        <Field label="Kind" htmlFor="barcodeKind">
          <select
            id="barcodeKind"
            name="barcodeKind"
            className={selectClass}
            defaultValue="manufacturer"
          >
            <option value="manufacturer">Manufacturer</option>
            <option value="internal">Internal</option>
            <option value="legacy">Legacy</option>
          </select>
        </Field>
      </div>
      <FormError error={state.error} correlationId={state.correlationId} />
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Adding..." : "Add barcode"}
      </button>
    </form>
  );
}

export function AddBatchForm({
  variantId,
  productId,
  trackExpiry,
}: Props & { trackExpiry: boolean }) {
  const [state, action, pending] = useActionState(addBatchAction, initialState);

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="variantId" value={variantId} />
      <input type="hidden" name="productId" value={productId} />
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Batch number" htmlFor="batchNo">
          <input
            id="batchNo"
            name="batchNo"
            required
            maxLength={80}
            className={inputClass}
          />
        </Field>
        <Field
          label="Expiry date"
          htmlFor="expiryDate"
          hint={trackExpiry ? "Required for this product." : "Optional."}
        >
          <input
            id="expiryDate"
            name="expiryDate"
            type="date"
            required={trackExpiry}
            className={inputClass}
          />
        </Field>
        <Field
          label="Selling price (optional)"
          htmlFor="sellingPrice"
          hint="Defaults to product price."
        >
          <input
            id="sellingPrice"
            name="sellingPrice"
            type="number"
            min={0}
            step="0.01"
            inputMode="decimal"
            className={inputClass}
          />
        </Field>
      </div>
      <FormError error={state.error} correlationId={state.correlationId} />
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Adding..." : "Add batch"}
      </button>
    </form>
  );
}
