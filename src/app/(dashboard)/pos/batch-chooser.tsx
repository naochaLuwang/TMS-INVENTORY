"use client";

import { useEffect } from "react";
import type { PosProduct } from "@/modules/pos/server";
import { formatDate, formatMoney } from "@/lib/format";

export function PosProductKey(
  product: Pick<PosProduct, "variantId" | "batchId">,
) {
  return `${product.variantId}-${product.batchId ?? "none"}`;
}

export function BatchChooser({
  products,
  onSelect,
  onCancel,
}: {
  products: PosProduct[];
  onSelect: (product: PosProduct) => void;
  onCancel: () => void;
}) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const inTextInput =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement;
      const inputEmpty =
        target instanceof HTMLInputElement && target.value.trim() === "";

      if (event.key === "Escape") {
        event.preventDefault();
        onCancel();
        return;
      }

      if (inTextInput && !inputEmpty) return;

      if (event.key >= "1" && event.key <= "9") {
        const chosen = products[Number(event.key) - 1];
        if (chosen && chosen.price !== null) {
          event.preventDefault();
          onSelect(chosen);
        }
        return;
      }

      if (event.key === "Enter") {
        const firstPriced = products.find((p) => p.price !== null);
        if (firstPriced) {
          event.preventDefault();
          onSelect(firstPriced);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onCancel, onSelect, products]);

  return (
    <div
      role="group"
      aria-label="Choose price or batch"
      className="border-accent/40 bg-accent-soft/40 rounded-md border p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[12.5px] font-semibold">
            Multiple prices for {products[0]?.productName}
          </p>
          <p className="text-muted-foreground text-[11px]">
            Press 1–{Math.min(products.length, 9)}, Enter for oldest stock, or
            Esc to cancel
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="text-muted-foreground hover:text-foreground text-[11.5px] font-medium"
        >
          Cancel
        </button>
      </div>
      <ul className="mt-2 grid gap-2 sm:grid-cols-2">
        {products.map((product, index) => (
          <li key={PosProductKey(product)}>
            <button
              type="button"
              onClick={() => onSelect(product)}
              disabled={product.price === null}
              className="border-border bg-surface hover:border-accent hover:bg-surface-muted flex w-full items-center justify-between gap-3 rounded-md border px-3 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span className="flex min-w-0 items-center gap-2.5">
                {index < 9 ? (
                  <kbd className="border-border bg-surface-muted text-muted-foreground inline-flex h-6 w-6 shrink-0 items-center justify-center rounded border font-mono text-[11px] font-semibold">
                    {index + 1}
                  </kbd>
                ) : null}
                <span className="min-w-0">
                  <span className="block truncate text-[12px] font-medium">
                    {index === 0 ? "Old stock (FEFO)" : "Newer stock"}
                    {product.batchNo ? ` · ${product.batchNo}` : ""}
                  </span>
                  <span className="text-muted-foreground block truncate text-[11px]">
                    {product.expiryDate
                      ? `Exp ${formatDate(product.expiryDate)}`
                      : "No expiry"}{" "}
                    · {product.available} avail
                  </span>
                </span>
              </span>
              <span className="shrink-0 text-right text-[15px] font-semibold tabular-nums">
                {product.price === null
                  ? "No price"
                  : formatMoney(product.price)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
