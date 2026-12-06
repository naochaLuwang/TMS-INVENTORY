"use client";

import { useActionState } from "react";
import {
  createRequisitionAction,
  type FormState,
} from "@/modules/procurement/actions";
import {
  buttonClass,
  Field,
  FormError,
  selectClass,
  textareaClass,
} from "@/components/shared/form";
import type { SupplierRow, VariantOption } from "@/modules/procurement/server";
import { LineItemsEditor } from "../line-items-editor";

const initialState: FormState = {};

export function RequisitionForm({
  locations,
  suppliers,
  variants,
}: {
  locations: { id: string; code: string; name: string }[];
  suppliers: SupplierRow[];
  variants: VariantOption[];
}) {
  const [state, action, pending] = useActionState(
    createRequisitionAction,
    initialState,
  );

  return (
    <form action={action} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Location" htmlFor="req-location">
          <select
            id="req-location"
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
        <Field label="Supplier (optional)" htmlFor="req-supplier">
          <select
            id="req-supplier"
            name="supplierId"
            className={selectClass}
            defaultValue=""
          >
            <option value="">No preferred supplier</option>
            {suppliers
              .filter((supplier) => supplier.isActive)
              .map((supplier) => (
                <option key={supplier.id} value={supplier.id}>
                  {supplier.code} · {supplier.name}
                </option>
              ))}
          </select>
        </Field>
        <div className="sm:col-span-2">
          <Field label="Notes (optional)" htmlFor="req-notes">
            <textarea
              id="req-notes"
              name="notes"
              maxLength={300}
              className={textareaClass}
            />
          </Field>
        </div>
      </div>

      <div>
        <h2 className="mb-2 text-sm font-semibold">Requested items</h2>
        <LineItemsEditor
          variants={variants}
          qtyKey="qty"
          costLabel="Est. unit cost"
        />
      </div>

      <FormError error={state.error} correlationId={state.correlationId} />
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Submitting..." : "Create requisition"}
      </button>
    </form>
  );
}
