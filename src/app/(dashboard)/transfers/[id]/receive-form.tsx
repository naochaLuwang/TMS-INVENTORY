"use client";

import { useActionState, useState } from "react";
import {
  receiveTransferAction,
  type FormState,
} from "@/modules/transfers/actions";
import {
  buttonClass,
  Field,
  FormError,
  inputClass,
  textareaClass,
} from "@/components/shared/form";

type ReceiveLine = {
  id: string;
  sku: string;
  productName: string;
  variantName: string;
  batchNo: string | null;
  outstanding: number;
};

const initialState: FormState = {};

export function ReceiveForm({
  transferId,
  lines,
}: {
  transferId: string;
  lines: ReceiveLine[];
}) {
  const [state, action, pending] = useActionState(
    receiveTransferAction,
    initialState,
  );
  const [rows, setRows] = useState<
    Record<string, { received: string; damaged: string }>
  >(() =>
    Object.fromEntries(
      lines.map((line) => [
        line.id,
        { received: String(line.outstanding), damaged: "0" },
      ]),
    ),
  );

  function update(
    id: string,
    patch: Partial<{ received: string; damaged: string }>,
  ) {
    setRows((current) => ({ ...current, [id]: { ...current[id], ...patch } }));
  }

  const payload = lines
    .map((line) => {
      const row = rows[line.id];
      return {
        itemId: line.id,
        receivedQty: Number(row.received) || 0,
        damagedQty: Number(row.damaged) || 0,
      };
    })
    .filter((line) => line.receivedQty + line.damagedQty > 0);

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="transferId" value={transferId} />
      <input type="hidden" name="lines" value={JSON.stringify(payload)} />

      <div className="space-y-3">
        {lines.map((line) => {
          const row = rows[line.id];
          return (
            <div
              key={line.id}
              className="border-border rounded-md border p-3 sm:p-3.5"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[13px] font-medium break-words">
                    {line.productName || line.variantName}
                  </p>
                  <p className="text-muted-foreground mt-0.5 text-[11.5px] break-words">
                    <span className="font-mono">{line.sku}</span>
                    {line.variantName && line.variantName !== line.productName
                      ? ` · ${line.variantName}`
                      : ""}
                    {line.batchNo ? ` · Batch ${line.batchNo}` : ""}
                  </p>
                </div>
                <p className="text-muted-foreground shrink-0 text-right text-[11.5px]">
                  Outstanding{" "}
                  <span className="text-foreground font-medium tabular-nums">
                    {line.outstanding}
                  </span>
                </p>
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <Field label="Received (sellable)" htmlFor={`rec-${line.id}`}>
                  <input
                    id={`rec-${line.id}`}
                    type="number"
                    min={0}
                    step={1}
                    className={`${inputClass} min-h-11 sm:min-h-0`}
                    value={row.received}
                    onChange={(event) =>
                      update(line.id, { received: event.target.value })
                    }
                  />
                </Field>
                <Field label="Damaged" htmlFor={`dmg-${line.id}`}>
                  <input
                    id={`dmg-${line.id}`}
                    type="number"
                    min={0}
                    step={1}
                    className={`${inputClass} min-h-11 sm:min-h-0`}
                    value={row.damaged}
                    onChange={(event) =>
                      update(line.id, { damaged: event.target.value })
                    }
                  />
                </Field>
              </div>
            </div>
          );
        })}
      </div>

      <Field label="Notes (optional)" htmlFor="receive-notes">
        <textarea
          id="receive-notes"
          name="notes"
          maxLength={300}
          className={textareaClass}
        />
      </Field>

      <FormError error={state.error} correlationId={state.correlationId} />

      <button
        type="submit"
        disabled={pending}
        className={`${buttonClass} min-h-11 w-full sm:min-h-0 sm:w-auto`}
      >
        {pending ? "Receiving..." : "Receive goods"}
      </button>
    </form>
  );
}
