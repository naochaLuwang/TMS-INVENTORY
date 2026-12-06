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
            <div key={line.id} className="border-border rounded-md border p-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-sm font-medium">
                  {line.sku}{" "}
                  <span className="text-muted-foreground">
                    · {line.variantName}
                    {line.batchNo ? ` · ${line.batchNo}` : ""}
                  </span>
                </p>
                <p className="text-muted-foreground text-xs">
                  Still in transit{" "}
                  <span className="text-foreground font-medium tabular-nums">
                    {line.outstanding}
                  </span>
                </p>
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <Field
                  label="Received (sellable)"
                  htmlFor={`rec-${line.id}`}
                  hint="Adds sellable stock at the destination."
                >
                  <input
                    id={`rec-${line.id}`}
                    type="number"
                    min={0}
                    step={1}
                    className={inputClass}
                    value={row.received}
                    onChange={(event) =>
                      update(line.id, { received: event.target.value })
                    }
                  />
                </Field>
                <Field
                  label="Damaged"
                  htmlFor={`dmg-${line.id}`}
                  hint="Stored as damaged, never sellable."
                >
                  <input
                    id={`dmg-${line.id}`}
                    type="number"
                    min={0}
                    step={1}
                    className={inputClass}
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

      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Receiving..." : "Receive goods"}
      </button>
    </form>
  );
}
