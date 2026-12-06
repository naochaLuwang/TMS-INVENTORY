"use client";

import { useActionState } from "react";
import {
  createPurchaseOrderAction,
  type FormState,
} from "@/modules/procurement/actions";
import {
  buttonClass,
  Field,
  FormError,
  inputClass,
  selectClass,
  textareaClass,
} from "@/components/shared/form";
import type { SupplierRow, VariantOption } from "@/modules/procurement/server";
import { LineItemsEditor } from "../line-items-editor";

const initialState: FormState = {};

export function PurchaseOrderForm({
  locations,
  suppliers,
  variants,
}: {
  locations: { id: string; code: string; name: string }[];
  suppliers: SupplierRow[];
  variants: VariantOption[];
}) {
  const [state, action, pending] = useActionState(
    createPurchaseOrderAction,
    initialState,
  );

  return (
    <form action={action} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Supplier" htmlFor="po-supplier">
          <select
            id="po-supplier"
            name="supplierId"
            required
            className={selectClass}
            defaultValue=""
          >
            <option value="">Select a supplier…</option>
            {suppliers
              .filter((supplier) => supplier.isActive)
              .map((supplier) => (
                <option key={supplier.id} value={supplier.id}>
                  {supplier.code} · {supplier.name}
                </option>
              ))}
          </select>
        </Field>
        <Field label="Deliver to" htmlFor="po-location">
          <select
            id="po-location"
            name="locationId"
            required
            className={selectClass}
            defaultValue={locations[0]?.id}
          >
            {locations.map((location) => (
              <option key={location.id} value={location.id}>
                {location.code} · {location.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Expected date (optional)" htmlFor="po-expected">
          <input
            id="po-expected"
            name="expectedDate"
            type="date"
            className={inputClass}
          />
        </Field>
        <Field label="Terms (optional)" htmlFor="po-terms">
          <input
            id="po-terms"
            name="terms"
            maxLength={300}
            className={inputClass}
            placeholder="Net 30, FOB"
          />
        </Field>
        <div className="sm:col-span-2">
          <Field label="Notes (optional)" htmlFor="po-notes">
            <textarea
              id="po-notes"
              name="notes"
              maxLength={300}
              className={textareaClass}
            />
          </Field>
        </div>
      </div>

      <div>
        <h2 className="mb-2 text-sm font-semibold">Order lines</h2>
        <LineItemsEditor variants={variants} qtyKey="orderedQty" />
      </div>

      <FormError error={state.error} correlationId={state.correlationId} />
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Creating..." : "Create purchase order"}
      </button>
    </form>
  );
}
