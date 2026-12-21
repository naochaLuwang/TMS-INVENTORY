"use client";

import { useActionState, useRef, useState, type KeyboardEvent } from "react";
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

const tabs = [
  {
    id: "basics",
    label: "Basics",
    hint: "What the product is and how it is classified.",
  },
  {
    id: "barcode",
    label: "Barcode & batch",
    hint: "Identifiers, the first batch and tracking choices.",
  },
  {
    id: "pricing",
    label: "Pricing",
    hint: "MRP, purchase price, selling price, GST and HSN.",
  },
  {
    id: "variant",
    label: "Shade & size",
    hint: "Optional shade, size and minimum shelf life for this product.",
  },
] as const;

type TabId = (typeof tabs)[number]["id"];

export function CatalogItemForm() {
  const [state, action, pending] = useActionState(
    createCatalogItemAction,
    initialState,
  );
  const [active, setActive] = useState<TabId>("basics");
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  function selectTab(index: number) {
    const next = tabs[(index + tabs.length) % tabs.length];
    setActive(next.id);
    tabRefs.current[tabs.indexOf(next)]?.focus();
  }

  function onTabKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      event.preventDefault();
      selectTab(index + 1);
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      event.preventDefault();
      selectTab(index - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      selectTab(0);
    } else if (event.key === "End") {
      event.preventDefault();
      selectTab(tabs.length - 1);
    }
  }

  return (
    <form action={action} className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-[176px_1fr] lg:grid-cols-[200px_1fr]">
        <div
          role="tablist"
          aria-label="Product sections"
          aria-orientation="vertical"
          className="border-border -mx-4 flex [scrollbar-width:none] gap-1 overflow-x-auto border-b px-4 sm:mx-0 sm:flex-col sm:gap-0.5 sm:overflow-visible sm:border-b-0 sm:px-0"
        >
          {tabs.map((tab, index) => {
            const selected = active === tab.id;
            return (
              <button
                key={tab.id}
                ref={(element) => {
                  tabRefs.current[index] = element;
                }}
                type="button"
                role="tab"
                id={`tab-${tab.id}`}
                aria-selected={selected}
                aria-controls={`panel-${tab.id}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => setActive(tab.id)}
                onKeyDown={(event) => onTabKeyDown(event, index)}
                className={`relative w-full shrink-0 rounded-r-md border-l-2 px-2 py-2.5 text-left text-[12.5px] font-medium transition-colors sm:px-3 sm:text-[13px] ${
                  selected
                    ? "border-accent text-foreground bg-surface-muted"
                    : "text-muted-foreground hover:text-foreground border-transparent"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="min-w-0 space-y-4">
          {tabs.map((tab) => (
            <div
              key={tab.id}
              role="tabpanel"
              id={`panel-${tab.id}`}
              aria-labelledby={`tab-${tab.id}`}
              hidden={active !== tab.id}
              className="space-y-4"
            >
              <p className="text-muted-foreground text-[12px]">{tab.hint}</p>

              {tab.id === "basics" ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Product name" htmlFor="productName">
                    <input
                      id="productName"
                      name="productName"
                      required
                      maxLength={160}
                      autoComplete="off"
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Brand (optional)" htmlFor="brandName">
                    <input
                      id="brandName"
                      name="brandName"
                      maxLength={120}
                      autoComplete="off"
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Category (optional)" htmlFor="categoryName">
                    <input
                      id="categoryName"
                      name="categoryName"
                      maxLength={120}
                      autoComplete="off"
                      className={inputClass}
                    />
                  </Field>
                  <p className="text-muted-foreground text-[12px] sm:col-span-2">
                    SKU is generated automatically as MUS- followed by a 6-digit
                    number.
                  </p>
                </div>
              ) : null}

              {tab.id === "pricing" ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="MRP (optional)" htmlFor="mrp">
                    <input
                      id="mrp"
                      name="mrp"
                      type="number"
                      min={0}
                      step="0.01"
                      inputMode="decimal"
                      className={inputClass}
                    />
                  </Field>
                  <Field
                    label="Purchase price (optional)"
                    htmlFor="defaultCost"
                  >
                    <input
                      id="defaultCost"
                      name="defaultCost"
                      type="number"
                      min={0}
                      step="0.0001"
                      inputMode="decimal"
                      className={inputClass}
                    />
                  </Field>
                  <Field
                    label="Selling price (optional)"
                    htmlFor="sellingPrice"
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
                  <Field label="GST rate %" htmlFor="gstRate">
                    <input
                      id="gstRate"
                      name="gstRate"
                      type="number"
                      min={0}
                      max={100}
                      step="0.01"
                      inputMode="decimal"
                      defaultValue={0}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="HSN code (optional)" htmlFor="hsnCode">
                    <input
                      id="hsnCode"
                      name="hsnCode"
                      maxLength={20}
                      inputMode="numeric"
                      className={inputClass}
                    />
                  </Field>
                  <Field
                    label="Product preset discount % (optional)"
                    htmlFor="presetDiscountPercent"
                  >
                    <input
                      id="presetDiscountPercent"
                      name="presetDiscountPercent"
                      type="number"
                      min={0}
                      max={100}
                      step="0.01"
                      inputMode="decimal"
                      placeholder="Inherit"
                      className={inputClass}
                    />
                  </Field>
                </div>
              ) : null}

              {tab.id === "variant" ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Shade (optional)" htmlFor="shade">
                    <input
                      id="shade"
                      name="shade"
                      maxLength={80}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Size (optional)" htmlFor="size">
                    <input
                      id="size"
                      name="size"
                      maxLength={80}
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
                      inputMode="numeric"
                      className={inputClass}
                    />
                  </Field>
                  <Field
                    label="SKU preset discount % (optional)"
                    htmlFor="variantPresetDiscountPercent"
                  >
                    <input
                      id="variantPresetDiscountPercent"
                      name="variantPresetDiscountPercent"
                      type="number"
                      min={0}
                      max={100}
                      step="0.01"
                      inputMode="decimal"
                      placeholder="Inherit"
                      className={inputClass}
                    />
                  </Field>
                  <p className="text-muted-foreground text-[12px] sm:col-span-2">
                    Preset discounts apply automatically at POS. Leave blank to
                    inherit product, category or brand; enter 0 to disable.
                  </p>
                </div>
              ) : null}

              {tab.id === "barcode" ? (
                <div className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Barcode (optional)" htmlFor="barcode">
                      <input
                        id="barcode"
                        name="barcode"
                        maxLength={64}
                        inputMode="numeric"
                        autoComplete="off"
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
                        autoComplete="off"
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

                  <div className="border-border bg-surface-muted/50 rounded-md border p-3 sm:p-4">
                    <p className="text-[13px] font-medium">Tracking</p>
                    <p className="text-muted-foreground mt-0.5 text-[12px]">
                      Batch tracking requires a batch number. Expiry tracking
                      requires an expiry date.
                    </p>
                    <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:gap-6">
                      <label className="flex min-h-11 items-center gap-2.5 text-[13px] sm:min-h-0">
                        <input
                          type="checkbox"
                          name="trackBatches"
                          className="size-4"
                        />
                        Track batches
                      </label>
                      <label className="flex min-h-11 items-center gap-2.5 text-[13px] sm:min-h-0">
                        <input
                          type="checkbox"
                          name="trackExpiry"
                          className="size-4"
                        />
                        Track expiry
                      </label>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      </div>

      <FormError error={state.error} correlationId={state.correlationId} />

      <div className="border-border flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-muted-foreground text-[12px]">
          All tabs are saved together when you create the product.
        </p>
        <button
          type="submit"
          disabled={pending}
          className={`${buttonClass} w-full sm:w-auto`}
        >
          {pending ? "Creating..." : "Create product"}
        </button>
      </div>
    </form>
  );
}
