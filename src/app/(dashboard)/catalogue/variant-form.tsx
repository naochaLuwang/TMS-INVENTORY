"use client";

import { useActionState } from "react";
import { updateVariantAction, type FormState } from "@/modules/catalog/actions";
import type { VariantRow } from "@/modules/catalog/server";
import {
  buttonClass,
  Field,
  FormError,
  inputClass,
} from "@/components/shared/form";

const initialState: FormState = {};

export function VariantForm({
  productId,
  variant,
}: {
  productId: string;
  variant: VariantRow;
}) {
  const [state, action, pending] = useActionState(
    updateVariantAction,
    initialState,
  );

  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="productId" value={productId} />
      {variant ? (
        <input type="hidden" name="variantId" value={variant.id} />
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="SKU" htmlFor="variant-sku">
          <input
            id="variant-sku"
            name="sku"
            required
            maxLength={64}
            defaultValue={variant?.sku}
            className={inputClass}
          />
        </Field>
        <Field label="Item name" htmlFor="variant-name">
          <input
            id="variant-name"
            name="name"
            required
            maxLength={160}
            defaultValue={variant?.name}
            className={inputClass}
          />
        </Field>
        <Field label="Shade (optional)" htmlFor="variant-shade">
          <input
            id="variant-shade"
            name="shade"
            maxLength={80}
            defaultValue={variant?.shade ?? ""}
            className={inputClass}
          />
        </Field>
        <Field label="Size (optional)" htmlFor="variant-size">
          <input
            id="variant-size"
            name="size"
            maxLength={80}
            defaultValue={variant?.size ?? ""}
            className={inputClass}
          />
        </Field>
        <Field label="MRP (optional)" htmlFor="variant-mrp">
          <input
            id="variant-mrp"
            name="mrp"
            type="number"
            min={0}
            step="0.01"
            defaultValue={variant?.mrp ?? ""}
            className={inputClass}
          />
        </Field>
        <Field label="Default cost (optional)" htmlFor="variant-defaultCost">
          <input
            id="variant-defaultCost"
            name="defaultCost"
            type="number"
            min={0}
            step="0.0001"
            defaultValue={variant?.defaultCost ?? ""}
            className={inputClass}
          />
        </Field>
      </div>

      <FormError error={state.error} correlationId={state.correlationId} />

      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Saving..." : "Save variant"}
      </button>
    </form>
  );
}
