"use client";

import { useState } from "react";
import { Field, selectClass } from "@/components/shared/form";
import { BarcodeScanner } from "@/components/shared/barcode-scanner";
import { sortBatchesFefo } from "@/modules/inventory/fefo";

export type LocationOption = { id: string; code: string; name: string };

export type CatalogOption = {
  id: string;
  sku: string;
  name: string;
  productName: string;
  brandName?: string;
  trackBatches: boolean;
  trackExpiry: boolean;
  barcodes: string[];
  batches: { id: string; batchNo: string | null; expiryDate: string | null }[];
};

export function StockLineFields({
  idPrefix,
  locations,
  catalog,
  batchHint,
}: {
  idPrefix: string;
  locations: LocationOption[];
  catalog: CatalogOption[];
  batchHint?: string;
}) {
  const [variantId, setVariantId] = useState("");
  const [barcodeError, setBarcodeError] = useState<string>();
  const selected = catalog.find((item) => item.id === variantId);

  function handleScan(value: string) {
    const match = catalog.find((item) => item.barcodes.includes(value));
    if (match) {
      setVariantId(match.id);
      setBarcodeError(undefined);
    } else {
      setBarcodeError(`No variant found for barcode ${value}.`);
    }
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <div className="sm:col-span-2 lg:col-span-3">
        <BarcodeScanner onScan={handleScan} />
        {barcodeError ? (
          <p role="alert" className="text-danger mt-1 text-sm">
            {barcodeError}
          </p>
        ) : null}
      </div>
      <Field label="Location" htmlFor={`${idPrefix}-location`}>
        <select
          id={`${idPrefix}-location`}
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

      <Field label="Product" htmlFor={`${idPrefix}-variant`}>
        <select
          id={`${idPrefix}-variant`}
          name="variantId"
          required
          className={selectClass}
          value={variantId}
          onChange={(event) => setVariantId(event.target.value)}
        >
          <option value="">Select a product…</option>
          {catalog.map((item) => (
            <option key={item.id} value={item.id}>
              {item.sku} · {item.productName} · {item.name}
            </option>
          ))}
        </select>
      </Field>

      <Field
        label="Batch"
        htmlFor={`${idPrefix}-batch`}
        hint={
          batchHint ??
          (selected?.trackExpiry
            ? "Expiry-tracked product. Expired batches are rejected."
            : undefined)
        }
      >
        <select
          id={`${idPrefix}-batch`}
          name="batchId"
          required={selected?.trackBatches}
          disabled={!selected}
          className={selectClass}
        >
          <option value="">
            {selected?.trackBatches ? "Select a batch…" : "No batch"}
          </option>
          {selected &&
            sortBatchesFefo(selected.batches).map((batch) => (
              <option key={batch.id} value={batch.id}>
                {batch.batchNo ?? "batch"}
                {batch.expiryDate ? ` · exp ${batch.expiryDate}` : ""}
              </option>
            ))}
        </select>
      </Field>
    </div>
  );
}
