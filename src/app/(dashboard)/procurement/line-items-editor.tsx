"use client";

import { useState } from "react";
import { inputClass, selectClass } from "@/components/shared/form";
import type { VariantOption } from "@/modules/procurement/server";

type Line = { key: string; variantId: string; qty: string; unitCost: string };

let counter = 0;
function makeLine(): Line {
  counter += 1;
  return { key: `line-${counter}`, variantId: "", qty: "1", unitCost: "" };
}

export function LineItemsEditor({
  variants,
  qtyKey,
  costLabel = "Unit cost",
}: {
  variants: VariantOption[];
  qtyKey: "orderedQty" | "qty";
  costLabel?: string;
}) {
  const [lines, setLines] = useState<Line[]>([makeLine()]);

  const payload = lines
    .filter((line) => line.variantId)
    .map((line) => ({
      variantId: line.variantId,
      [qtyKey]: Number(line.qty) || 0,
      unitCost: line.unitCost === "" ? undefined : Number(line.unitCost),
    }));

  function update(key: string, patch: Partial<Line>) {
    setLines((current) =>
      current.map((line) => (line.key === key ? { ...line, ...patch } : line)),
    );
  }

  return (
    <div className="space-y-3">
      <input type="hidden" name="lines" value={JSON.stringify(payload)} />
      <div className="space-y-3">
        {lines.map((line) => (
          <div
            key={line.key}
            className="grid gap-3 sm:grid-cols-[1fr_120px_140px_auto]"
          >
            <select
              aria-label="Product"
              required
              className={selectClass}
              value={line.variantId}
              onChange={(event) => {
                const variant = variants.find(
                  (item) => item.id === event.target.value,
                );
                update(line.key, {
                  variantId: event.target.value,
                  unitCost:
                    variant?.defaultCost != null
                      ? String(variant.defaultCost)
                      : line.unitCost,
                });
              }}
            >
              <option value="">Select a product…</option>
              {variants.map((variant) => (
                <option key={variant.id} value={variant.id}>
                  {variant.sku} · {variant.productName} · {variant.name}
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
            <input
              aria-label={costLabel}
              type="number"
              min={0}
              step="0.0001"
              className={inputClass}
              placeholder={costLabel}
              value={line.unitCost}
              onChange={(event) =>
                update(line.key, { unitCost: event.target.value })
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
        ))}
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
