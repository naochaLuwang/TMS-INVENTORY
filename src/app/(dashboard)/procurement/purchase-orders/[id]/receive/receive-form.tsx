"use client";

import { useActionState, useState } from "react";
import {
  createGoodsReceiptAction,
  type FormState,
} from "@/modules/procurement/actions";
import {
  buttonClass,
  Field,
  FormError,
  inputClass,
  selectClass,
  textareaClass,
} from "@/components/shared/form";

type ReceiveLine = {
  poItemId: string;
  variantId: string;
  sku: string;
  variantName: string;
  outstanding: number;
  unitCost: number;
  trackBatches: boolean;
  trackExpiry: boolean;
};

type RowState = {
  accepted: string;
  damaged: string;
  rejected: string;
  unitCost: string;
  batchNo: string;
  expiryDate: string;
  manufacturedOn: string;
};

const initialState: FormState = {};

function todayInIst() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

export function ReceiveForm({
  poId,
  lines,
}: {
  poId: string;
  lines: ReceiveLine[];
}) {
  const [state, action, pending] = useActionState(
    createGoodsReceiptAction,
    initialState,
  );

  const [rows, setRows] = useState<Record<string, RowState>>(() =>
    Object.fromEntries(
      lines.map((line) => [
        line.poItemId,
        {
          accepted: String(line.outstanding),
          damaged: "0",
          rejected: "0",
          unitCost: String(line.unitCost),
          batchNo: "",
          expiryDate: "",
          manufacturedOn: "",
        },
      ]),
    ),
  );

  function update(poItemId: string, patch: Partial<RowState>) {
    setRows((current) => ({
      ...current,
      [poItemId]: { ...current[poItemId], ...patch },
    }));
  }

  const payload = lines
    .map((line) => {
      const row = rows[line.poItemId];
      const acceptedQty = Number(row.accepted) || 0;
      const damagedQty = Number(row.damaged) || 0;
      const rejectedQty = Number(row.rejected) || 0;
      return {
        poItemId: line.poItemId,
        variantId: line.variantId,
        qty: acceptedQty + damagedQty + rejectedQty,
        acceptedQty,
        damagedQty,
        rejectedQty,
        unitCost: Number(row.unitCost) || 0,
        batchNo: row.batchNo || undefined,
        expiryDate: row.expiryDate || undefined,
        manufacturedOn: row.manufacturedOn || undefined,
      };
    })
    .filter((line) => line.qty > 0);

  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="poId" value={poId} />
      <input type="hidden" name="lines" value={JSON.stringify(payload)} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Receipt date" htmlFor="grn-date">
          <input
            id="grn-date"
            name="receiptDate"
            type="date"
            defaultValue={todayInIst()}
            className={inputClass}
          />
        </Field>
        <Field label="Supplier invoice no. (optional)" htmlFor="grn-invoice">
          <input
            id="grn-invoice"
            name="supplierInvoiceNo"
            maxLength={80}
            className={inputClass}
          />
        </Field>
        <Field label="Invoice date (optional)" htmlFor="grn-invoice-date">
          <input
            id="grn-invoice-date"
            name="supplierInvoiceDate"
            type="date"
            className={inputClass}
          />
        </Field>
        <Field label="Freight cost" htmlFor="grn-freight">
          <input
            id="grn-freight"
            name="freightCost"
            type="number"
            min={0}
            step="0.01"
            defaultValue={0}
            className={inputClass}
          />
        </Field>
        <Field label="Duty cost" htmlFor="grn-duty">
          <input
            id="grn-duty"
            name="dutyCost"
            type="number"
            min={0}
            step="0.01"
            defaultValue={0}
            className={inputClass}
          />
        </Field>
        <Field label="Other charges" htmlFor="grn-other">
          <input
            id="grn-other"
            name="otherCharges"
            type="number"
            min={0}
            step="0.01"
            defaultValue={0}
            className={inputClass}
          />
        </Field>
        <Field
          label="Landed cost method"
          htmlFor="grn-method"
          hint="Allocated across accepted lines consistently."
        >
          <select
            id="grn-method"
            name="landedCostMethod"
            className={selectClass}
            defaultValue="by_value"
          >
            <option value="by_value">By value</option>
            <option value="by_qty">By quantity</option>
          </select>
        </Field>
        <div className="sm:col-span-2 lg:col-span-2">
          <Field label="Notes (optional)" htmlFor="grn-notes">
            <textarea
              id="grn-notes"
              name="notes"
              maxLength={300}
              className={textareaClass}
            />
          </Field>
        </div>
      </div>

      <div className="space-y-4">
        {lines.map((line) => {
          const row = rows[line.poItemId];
          const qty =
            (Number(row.accepted) || 0) +
            (Number(row.damaged) || 0) +
            (Number(row.rejected) || 0);
          return (
            <div
              key={line.poItemId}
              className="border-border rounded-md border p-3"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-sm font-medium">
                  {line.sku}{" "}
                  <span className="text-muted-foreground">
                    · {line.variantName}
                  </span>
                </p>
                <p className="text-muted-foreground text-xs">
                  Outstanding {line.outstanding} · receiving{" "}
                  <span className="text-foreground font-medium tabular-nums">
                    {qty}
                  </span>
                </p>
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Field label="Accepted" htmlFor={`acc-${line.poItemId}`}>
                  <input
                    id={`acc-${line.poItemId}`}
                    type="number"
                    min={0}
                    max={line.outstanding}
                    step={1}
                    className={inputClass}
                    value={row.accepted}
                    onChange={(event) =>
                      update(line.poItemId, { accepted: event.target.value })
                    }
                  />
                </Field>
                <Field label="Damaged" htmlFor={`dmg-${line.poItemId}`}>
                  <input
                    id={`dmg-${line.poItemId}`}
                    type="number"
                    min={0}
                    step={1}
                    className={inputClass}
                    value={row.damaged}
                    onChange={(event) =>
                      update(line.poItemId, { damaged: event.target.value })
                    }
                  />
                </Field>
                <Field label="Rejected" htmlFor={`rej-${line.poItemId}`}>
                  <input
                    id={`rej-${line.poItemId}`}
                    type="number"
                    min={0}
                    step={1}
                    className={inputClass}
                    value={row.rejected}
                    onChange={(event) =>
                      update(line.poItemId, { rejected: event.target.value })
                    }
                  />
                </Field>
                <Field label="Unit cost" htmlFor={`cost-${line.poItemId}`}>
                  <input
                    id={`cost-${line.poItemId}`}
                    type="number"
                    min={0}
                    step="0.0001"
                    className={inputClass}
                    value={row.unitCost}
                    onChange={(event) =>
                      update(line.poItemId, { unitCost: event.target.value })
                    }
                  />
                </Field>
                <Field
                  label={
                    line.trackBatches ? "Batch no." : "Batch no. (optional)"
                  }
                  htmlFor={`batch-${line.poItemId}`}
                >
                  <input
                    id={`batch-${line.poItemId}`}
                    maxLength={80}
                    required={line.trackBatches && qty > 0}
                    className={inputClass}
                    value={row.batchNo}
                    onChange={(event) =>
                      update(line.poItemId, { batchNo: event.target.value })
                    }
                  />
                </Field>
                <Field
                  label={line.trackExpiry ? "Expiry" : "Expiry (optional)"}
                  htmlFor={`exp-${line.poItemId}`}
                >
                  <input
                    id={`exp-${line.poItemId}`}
                    type="date"
                    required={line.trackExpiry && qty > 0}
                    className={inputClass}
                    value={row.expiryDate}
                    onChange={(event) =>
                      update(line.poItemId, { expiryDate: event.target.value })
                    }
                  />
                </Field>
                <Field
                  label="Manufactured (optional)"
                  htmlFor={`mfg-${line.poItemId}`}
                >
                  <input
                    id={`mfg-${line.poItemId}`}
                    type="date"
                    className={inputClass}
                    value={row.manufacturedOn}
                    onChange={(event) =>
                      update(line.poItemId, {
                        manufacturedOn: event.target.value,
                      })
                    }
                  />
                </Field>
              </div>
            </div>
          );
        })}
      </div>

      <FormError error={state.error} correlationId={state.correlationId} />

      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Creating..." : "Create draft receipt"}
      </button>
    </form>
  );
}
