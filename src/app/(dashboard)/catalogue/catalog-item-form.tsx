"use client";

import { useActionState } from "react";
import {
  createCatalogItemAction,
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

export function CatalogItemForm() {
  const [state, action, pending] = useActionState(
    createCatalogItemAction,
    initialState,
  );

  return (
    <form action={action} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Product name" htmlFor="productName">
          <input
            id="productName"
            name="productName"
            required
            maxLength={160}
            className={inputClass}
          />
        </Field>
        <Field label="SKU" htmlFor="sku">
          <input
            id="sku"
            name="sku"
            required
            maxLength={64}
            className={inputClass}
          />
        </Field>
        <Field label="Brand (optional)" htmlFor="brandName">
          <input
            id="brandName"
            name="brandName"
            maxLength={120}
            className={inputClass}
          />
        </Field>
        <Field label="Category (optional)" htmlFor="categoryName">
          <input
            id="categoryName"
            name="categoryName"
            maxLength={120}
            className={inputClass}
          />
        </Field>
        <Field label="Shade (optional)" htmlFor="shade">
          <input
            id="shade"
            name="shade"
            maxLength={80}
            className={inputClass}
          />
        </Field>
        <Field label="Size (optional)" htmlFor="size">
          <input id="size" name="size" maxLength={80} className={inputClass} />
        </Field>
        <Field label="HSN code (optional)" htmlFor="hsnCode">
          <input
            id="hsnCode"
            name="hsnCode"
            maxLength={20}
            className={inputClass}
          />
        </Field>
        <Field label="GST rate %" htmlFor="gstRate">
          <input
            id="gstRate"
            name="gstRate"
            type="number"
            min={0}
            max={100}
            step="0.01"
            defaultValue={0}
            className={inputClass}
          />
        </Field>
        <Field label="MRP (optional)" htmlFor="mrp">
          <input
            id="mrp"
            name="mrp"
            type="number"
            min={0}
            step="0.01"
            className={inputClass}
          />
        </Field>
        <Field label="Default cost (optional)" htmlFor="defaultCost">
          <input
            id="defaultCost"
            name="defaultCost"
            type="number"
            min={0}
            step="0.0001"
            className={inputClass}
          />
        </Field>
        <Field
          label="Min shelf life days (optional)"
          htmlFor="minShelfLifeDays"
        >
          <input
            id="minShelfLifeDays"
            name="minShelfLifeDays"
            type="number"
            min={0}
            step={1}
            className={inputClass}
          />
        </Field>
        <Field label="Barcode (optional)" htmlFor="barcode">
          <input
            id="barcode"
            name="barcode"
            maxLength={64}
            className={inputClass}
          />
        </Field>
        <Field label="Barcode kind" htmlFor="barcodeKind">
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
        <Field label="Batch number" htmlFor="batchNo">
          <input
            id="batchNo"
            name="batchNo"
            maxLength={80}
            className={inputClass}
          />
        </Field>
        <Field label="Expiry date" htmlFor="expiryDate">
          <input
            id="expiryDate"
            name="expiryDate"
            type="date"
            className={inputClass}
          />
        </Field>
      </div>

      <div className="flex flex-wrap gap-6">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="trackBatches" className="size-4" />
          Track batches
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="trackExpiry" className="size-4" />
          Track expiry
        </label>
      </div>

      <FormError error={state.error} correlationId={state.correlationId} />

      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Creating..." : "Create product"}
      </button>
    </form>
  );
}
