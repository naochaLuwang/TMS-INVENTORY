"use client";

import { useActionState, useState } from "react";
import { Check, Pencil, X } from "lucide-react";
import {
  updateBatchPriceAction,
  type FormState,
} from "@/modules/catalog/actions";
import { formatMoney } from "@/lib/format";

const initialState: FormState = {};

export function BatchPriceEditor({
  batchId,
  variantId,
  batchNo,
  currentPrice,
  fallbackPrice = null,
}: {
  batchId: string;
  variantId?: string;
  batchNo?: string | null;
  currentPrice: number | null;
  fallbackPrice?: number | null;
}) {
  const [editing, setEditing] = useState(false);
  const [state, action, pending] = useActionState(
    async (prev: FormState, formData: FormData) => {
      const next = await updateBatchPriceAction(prev, formData);
      if (next.ok) setEditing(false);
      return next;
    },
    initialState,
  );

  const effectivePrice = currentPrice ?? fallbackPrice;
  const isOverride = currentPrice !== null;

  if (!editing) {
    return (
      <div className="inline-flex items-center justify-end gap-2">
        <div className="text-right tabular-nums">
          <p className="font-medium">
            {effectivePrice !== null ? formatMoney(effectivePrice) : "—"}
          </p>
          <p
            className={`text-[10.5px] ${
              isOverride ? "text-accent font-medium" : "text-muted-foreground"
            }`}
          >
            {isOverride ? "Batch price" : "Default"}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setEditing(true)}
          aria-label={`Edit selling price for ${batchNo ? `batch ${batchNo}` : "batch"}`}
          title="Edit batch selling price"
          className="border-border bg-surface text-muted-foreground hover:border-accent hover:text-foreground inline-flex size-10 shrink-0 items-center justify-center rounded border transition-colors sm:size-7"
        >
          <Pencil className="size-3.5" aria-hidden />
        </button>
      </div>
    );
  }

  return (
    <form action={action} className="inline-flex flex-col items-end gap-1">
      <input type="hidden" name="batchId" value={batchId} />
      {variantId ? (
        <input type="hidden" name="variantId" value={variantId} />
      ) : null}
      <div className="inline-flex items-center gap-1">
        <input
          name="sellingPrice"
          type="number"
          min={0}
          step="0.01"
          inputMode="decimal"
          autoFocus
          defaultValue={currentPrice ?? ""}
          placeholder={
            fallbackPrice !== null ? String(fallbackPrice) : "Default"
          }
          aria-label={`Selling price for ${batchNo ? `batch ${batchNo}` : "batch"}`}
          className="border-border bg-surface focus:border-accent h-10 w-28 rounded border px-2 text-right text-[13px] tabular-nums focus:outline-none sm:h-7 sm:w-24 sm:text-[12px]"
        />
        <button
          type="submit"
          disabled={pending}
          aria-label="Save selling price"
          className="bg-accent text-accent-foreground inline-flex size-10 shrink-0 items-center justify-center rounded transition-opacity disabled:opacity-50 sm:size-7"
        >
          <Check className="size-3.5" aria-hidden />
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => setEditing(false)}
          aria-label="Cancel editing selling price"
          className="border-border bg-surface text-muted-foreground hover:text-foreground inline-flex size-10 shrink-0 items-center justify-center rounded border sm:size-7"
        >
          <X className="size-3.5" aria-hidden />
        </button>
      </div>
      {state.error ? (
        <p role="alert" className="text-danger text-[10.5px]">
          {state.error}
        </p>
      ) : (
        <p className="text-muted-foreground text-[10px]">
          Leave blank for default
        </p>
      )}
    </form>
  );
}
