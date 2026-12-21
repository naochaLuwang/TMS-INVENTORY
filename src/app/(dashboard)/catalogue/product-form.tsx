"use client";

import { useActionState } from "react";
import {
  updateCatalogItemAction,
  type FormState,
} from "@/modules/catalog/actions";
import type { ProductDetail, VariantRow } from "@/modules/catalog/server";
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
  variant,
}: {
  product: ProductDetail;
  variant: VariantRow;
}) {
  const [state, action, pending] = useActionState(
    updateCatalogItemAction,
    initialState,
  );

  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="productId" value={product.id} />
      <input type="hidden" name="variantId" value={variant.id} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Product name" htmlFor="product-name">
          <input
            id="product-name"
            name="name"
            required
            maxLength={160}
            defaultValue={product.name}
            className={inputClass}
          />
        </Field>
        <Field label="SKU" htmlFor="product-sku">
          <input
            id="product-sku"
            name="sku"
            required
            maxLength={64}
            defaultValue={variant.sku}
            className={inputClass}
          />
        </Field>
        <Field label="Shade (optional)" htmlFor="product-shade">
          <input
            id="product-shade"
            name="shade"
            maxLength={80}
            defaultValue={variant.shade ?? ""}
            className={inputClass}
          />
        </Field>
        <Field label="Size (optional)" htmlFor="product-size">
          <input
            id="product-size"
            name="size"
            maxLength={80}
            defaultValue={variant.size ?? ""}
            className={inputClass}
          />
        </Field>
        <Field label="Brand (optional)" htmlFor="product-brandName">
          <input
            id="product-brandName"
            name="brandName"
            maxLength={120}
            defaultValue={product.brandName}
            className={inputClass}
          />
        </Field>
        <Field label="Category (optional)" htmlFor="product-categoryName">
          <input
            id="product-categoryName"
            name="categoryName"
            maxLength={120}
            defaultValue={product.categoryName}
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
            defaultValue={variant.mrp ?? product.mrp ?? ""}
            className={inputClass}
          />
        </Field>
        <Field label="Purchase price (optional)" htmlFor="product-defaultCost">
          <input
            id="product-defaultCost"
            name="defaultCost"
            type="number"
            min={0}
            step="0.0001"
            defaultValue={variant.defaultCost ?? product.defaultCost ?? ""}
            className={inputClass}
          />
        </Field>
        <Field label="Selling price (optional)" htmlFor="product-sellingPrice">
          <input
            id="product-sellingPrice"
            name="sellingPrice"
            type="number"
            min={0}
            step="0.01"
            defaultValue={variant.sellingPrice ?? product.sellingPrice ?? ""}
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
            defaultValue={product.gstRate}
            className={inputClass}
          />
        </Field>
        <Field label="HSN code (optional)" htmlFor="product-hsnCode">
          <input
            id="product-hsnCode"
            name="hsnCode"
            maxLength={20}
            defaultValue={product.hsnCode ?? ""}
            className={inputClass}
          />
        </Field>
        <Field
          label="Product preset discount %"
          htmlFor="product-presetDiscountPercent"
        >
          <input
            id="product-presetDiscountPercent"
            name="presetDiscountPercent"
            type="number"
            min={0}
            max={100}
            step="0.01"
            inputMode="decimal"
            placeholder="Inherit"
            defaultValue={product.presetDiscountPercent ?? ""}
            className={inputClass}
          />
        </Field>
        <Field
          label="SKU preset discount %"
          htmlFor="product-variantPresetDiscountPercent"
        >
          <input
            id="product-variantPresetDiscountPercent"
            name="variantPresetDiscountPercent"
            type="number"
            min={0}
            max={100}
            step="0.01"
            inputMode="decimal"
            placeholder="Inherit"
            defaultValue={variant.presetDiscountPercent ?? ""}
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
            defaultValue={product.minShelfLifeDays ?? ""}
            className={inputClass}
          />
        </Field>
      </div>

      <p className="text-muted-foreground text-[12px]">
        Preset discounts apply automatically at POS. Leave blank to inherit the
        next scope (SKU → product → category → brand); enter 0 to disable.
      </p>

      <Field label="Description (optional)" htmlFor="product-description">
        <textarea
          id="product-description"
          name="description"
          maxLength={500}
          rows={3}
          defaultValue={product.description ?? ""}
          className={textareaClass}
        />
      </Field>

      <div className="flex flex-wrap gap-6">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="trackBatches"
            defaultChecked={product.trackBatches}
            className="size-4"
          />
          Track batches
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="trackExpiry"
            defaultChecked={product.trackExpiry}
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
