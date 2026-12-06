"use client";

import { useActionState, useState } from "react";
import {
  createPurchaseReturnAction,
  type FormState,
} from "@/modules/procurement/actions";
import {
  buttonClass,
  Field,
  FormError,
  inputClass,
  textareaClass,
} from "@/components/shared/form";

type ReturnLine = {
  grnItemId: string;
  sku: string;
  variantName: string;
  acceptedQty: number;
  unitCost: number;
};

const initialState: FormState = {};

export function ReturnForm({
  grnId,
  lines,
}: {
  grnId: string;
  lines: ReturnLine[];
}) {
  const [state, action, pending] = useActionState(
    createPurchaseReturnAction,
    initialState,
  );
  const [quantities, setQuantities] = useState<Record<string, string>>(() =>
    Object.fromEntries(lines.map((line) => [line.grnItemId, "0"])),
  );

  const payload = lines
    .map((line) => ({
      grnItemId: line.grnItemId,
      returnQty: Number(quantities[line.grnItemId]) || 0,
    }))
    .filter((line) => line.returnQty > 0);

  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="grnId" value={grnId} />
      <input type="hidden" name="lines" value={JSON.stringify(payload)} />

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Return date" htmlFor="return-date">
          <input
            id="return-date"
            name="returnDate"
            type="date"
            className={inputClass}
          />
        </Field>
        <Field label="Reason" htmlFor="return-reason">
          <input
            id="return-reason"
            name="reason"
            required
            maxLength={300}
            className={inputClass}
            placeholder="Damaged, wrong item, expired…"
          />
        </Field>
        <div className="sm:col-span-2">
          <Field label="Notes (optional)" htmlFor="return-notes">
            <textarea
              id="return-notes"
              name="notes"
              maxLength={300}
              className={textareaClass}
            />
          </Field>
        </div>
      </div>

      <div>
        <h2 className="mb-2 text-sm font-semibold">Return quantities</h2>
        <div className="space-y-2">
          {lines.map((line) => (
            <div
              key={line.grnItemId}
              className="border-border flex flex-wrap items-center justify-between gap-3 rounded-md border px-3 py-2"
            >
              <div className="text-sm">
                <span className="tabular-nums">{line.sku}</span>{" "}
                <span className="text-muted-foreground">
                  · {line.variantName} · accepted {line.acceptedQty}
                </span>
              </div>
              <input
                aria-label={`Return quantity for ${line.sku}`}
                type="number"
                min={0}
                max={line.acceptedQty}
                step={1}
                className={`${inputClass} w-28`}
                value={quantities[line.grnItemId]}
                onChange={(event) =>
                  setQuantities((current) => ({
                    ...current,
                    [line.grnItemId]: event.target.value,
                  }))
                }
              />
            </div>
          ))}
        </div>
      </div>

      <FormError error={state.error} correlationId={state.correlationId} />
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Creating..." : "Create draft return"}
      </button>
    </form>
  );
}
