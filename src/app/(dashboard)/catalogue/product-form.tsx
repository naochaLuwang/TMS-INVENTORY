"use client";

import { useActionState } from "react";
import { updateProductAction, type FormState } from "@/modules/catalog/actions";
import type { ProductDetail } from "@/modules/catalog/server";
import {
  buttonClass,
  Field,
  FormError,
  inputClass,
  textareaClass,
} from "@/components/shared/form";

const initialState: FormState = {};

export function ProductForm({
  product,
  variantId,
}: {
  product: ProductDetail;
  variantId?: string;
}) {
  const [state, action, pending] = useActionState(
    updateProductAction,
    initialState,
  );

  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="productId" value={product.id} />
      {variantId ? (
        <input type="hidden" name="variantId" value={variantId} />
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Product name" htmlFor="product-name">
          <input
            id="product-name"
            name="name"
            required
            maxLength={160}
            defaultValue={product?.name}
            className={inputClass}
          />
        </Field>
        <Field label="Brand (optional)" htmlFor="product-brandName">
          <input
            id="product-brandName"
            name="brandName"
            maxLength={120}
            defaultValue={product?.brandName}
            className={inputClass}
          />
        </Field>
        <Field label="Category (optional)" htmlFor="product-categoryName">
          <input
            id="product-categoryName"
            name="categoryName"
            maxLength={120}
            defaultValue={product?.categoryName}
            className={inputClass}
          />
        </Field>
        <Field label="HSN code (optional)" htmlFor="product-hsnCode">
          <input
            id="product-hsnCode"
            name="hsnCode"
            maxLength={20}
            defaultValue={product?.hsnCode ?? ""}
            className={inputClass}
          />
        </Field>
        <Field label="GST rate %" htmlFor="product-gstRate">
          <input
            id="product-gstRate"
            name="gstRate"
            type="number"
            min={0}
            max={100}
            step="0.01"
            defaultValue={product?.gstRate ?? 0}
            className={inputClass}
          />
        </Field>
        <Field label="MRP (optional)" htmlFor="product-mrp">
          <input
            id="product-mrp"
            name="mrp"
            type="number"
            min={0}
            step="0.01"
            defaultValue={product?.mrp ?? ""}
            className={inputClass}
          />
        </Field>
        <Field label="Default cost (optional)" htmlFor="product-defaultCost">
          <input
            id="product-defaultCost"
            name="defaultCost"
            type="number"
            min={0}
            step="0.0001"
            defaultValue={product?.defaultCost ?? ""}
            className={inputClass}
          />
        </Field>
        <Field
          label="Min shelf life days (optional)"
          htmlFor="product-minShelfLifeDays"
        >
          <input
            id="product-minShelfLifeDays"
            name="minShelfLifeDays"
            type="number"
            min={0}
            step={1}
            defaultValue={product?.minShelfLifeDays ?? ""}
            className={inputClass}
          />
        </Field>
      </div>

      <Field label="Description (optional)" htmlFor="product-description">
        <textarea
          id="product-description"
          name="description"
          maxLength={500}
          rows={3}
          defaultValue={product?.description ?? ""}
          className={textareaClass}
        />
      </Field>

      <div className="flex flex-wrap gap-6">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="trackBatches"
            defaultChecked={product?.trackBatches}
            className="size-4"
          />
          Track batches
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="trackExpiry"
            defaultChecked={product?.trackExpiry}
            className="size-4"
          />
          Track expiry
        </label>
      </div>

      <FormError error={state.error} correlationId={state.correlationId} />

      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Saving..." : "Save product"}
      </button>
    </form>
  );
}
