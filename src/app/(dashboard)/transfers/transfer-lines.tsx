"use client";

import { useState } from "react";
import { inputClass, selectClass } from "@/components/shared/form";
import { BarcodeScanner } from "@/components/shared/barcode-scanner";
import { sortBatchesFefo } from "@/modules/inventory/fefo";
import type { CatalogOption } from "../stock/stock-line-fields";

type Line = { key: string; variantId: string; batchId: string; qty: string };

let counter = 0;
function makeLine(): Line {
  counter += 1;
  return { key: `tline-${counter}`, variantId: "", batchId: "", qty: "1" };
}

export function TransferLines({ catalog }: { catalog: CatalogOption[] }) {
  const [lines, setLines] = useState<Line[]>([makeLine()]);
  const [scanError, setScanError] = useState<string>();

  const payload = lines
    .filter((line) => line.variantId)
    .map((line) => ({
      variantId: line.variantId,
      batchId: line.batchId || undefined,
      qty: Number(line.qty) || 0,
    }));

  function update(key: string, patch: Partial<Line>) {
    setLines((current) =>
      current.map((line) => (line.key === key ? { ...line, ...patch } : line)),
    );
  }

  function handleScan(value: string) {
    const match = catalog.find((item) => item.barcodes.includes(value));
    if (!match) {
      setScanError(`No product found for barcode ${value}.`);
      return;
    }
    setScanError(undefined);
    setLines((current) => [
      ...current,
      { ...makeLine(), variantId: match.id, qty: "1" },
    ]);
  }

  return (
    <div className="space-y-3">
      <input type="hidden" name="lines" value={JSON.stringify(payload)} />
      <BarcodeScanner onScan={handleScan} />
      {scanError ? (
        <p role="alert" className="text-danger text-sm">
          {scanError}
        </p>
      ) : null}

      <div className="space-y-3">
        {lines.map((line) => {
          const selected = catalog.find((item) => item.id === line.variantId);
          return (
            <div
              key={line.key}
              className="grid gap-3 sm:grid-cols-[1fr_1fr_100px_auto]"
            >
              <select
                aria-label="Product"
                required
                className={selectClass}
                value={line.variantId}
                onChange={(event) =>
                  update(line.key, {
                    variantId: event.target.value,
                    batchId: "",
                  })
                }
              >
                <option value="">Select a product…</option>
                {catalog.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.sku} · {item.productName} · {item.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Batch"
                required={selected?.trackBatches}
                disabled={!selected}
                className={selectClass}
                value={line.batchId}
                onChange={(event) =>
                  update(line.key, { batchId: event.target.value })
                }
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
              <input
                aria-label="Quantity"
                type="number"
                min={1}
                step={1}
                required
                className={inputClass}
                value={line.qty}
                onChange={(event) =>
                  update(line.key, { qty: event.target.value })
                }
              />
              <button
                type="button"
                onClick={() =>
                  setLines((current) =>
                    current.length === 1
                      ? current
                      : current.filter((item) => item.key !== line.key),
                  )
                }
                className="border-border hover:bg-surface-muted h-9 rounded-md border px-3 text-sm"
              >
                Remove
              </button>
            </div>
          );
        })}
      </div>

      <button
        type="button"
        onClick={() => setLines((current) => [...current, makeLine()])}
        className="border-border bg-surface hover:bg-surface-muted h-9 rounded-md border px-3 text-sm font-medium"
      >
        Add line
      </button>
    </div>
  );
}
