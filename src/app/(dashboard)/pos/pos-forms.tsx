"use client";

import { useActionState, useState } from "react";
import {
  cashMovementAction,
  closeShiftAction,
  openShiftAction,
  savePosSettingsAction,
  type FormState,
} from "@/modules/pos/actions";
import {
  Field,
  FormError,
  inputClass,
  primaryButtonClass,
  selectClass,
  textareaClass,
} from "@/components/shared/form";
import type { PosSettings } from "@/modules/pos/server";

const initialState: FormState = {};

export function OpenShiftForm({ centered = false }: { centered?: boolean }) {
  const [state, action, pending] = useActionState(
    openShiftAction,
    initialState,
  );

  return (
    <form
      action={action}
      className={centered ? "space-y-4" : "space-y-4 px-4 py-4 sm:px-5"}
    >
      <div className={centered ? "text-center" : undefined}>
        <label
          htmlFor="opening-float"
          className={`mb-1.5 block text-[12.5px] font-medium ${
            centered ? "text-center" : ""
          }`}
        >
          Cash already in drawer
        </label>
        <input
          id="opening-float"
          name="openingFloat"
          type="number"
          min={0}
          step="0.01"
          required
          inputMode="decimal"
          defaultValue="0"
          autoFocus={centered}
          className={
            centered
              ? `${inputClass} text-center text-[16px] font-semibold tabular-nums`
              : inputClass
          }
        />
      </div>
      <FormError error={state.error} correlationId={state.correlationId} />
      <button
        type="submit"
        disabled={pending}
        className={
          centered ? `${primaryButtonClass} w-full` : primaryButtonClass
        }
      >
        {pending ? "Opening…" : "Open shift"}
      </button>
    </form>
  );
}

export function CashMovementForm({ shiftId }: { shiftId: string }) {
  const [state, action, pending] = useActionState(
    cashMovementAction,
    initialState,
  );

  return (
    <form action={action} className="space-y-4 px-4 py-4 sm:px-5">
      <input type="hidden" name="shiftId" value={shiftId} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Type" htmlFor="cash-kind">
          <select
            id="cash-kind"
            name="kind"
            required
            className={selectClass}
            defaultValue="pay_in"
          >
            <option value="pay_in">Add cash (in)</option>
            <option value="pay_out">Remove cash (out)</option>
          </select>
        </Field>
        <Field label="Category" htmlFor="cash-category">
          <select
            id="cash-category"
            name="category"
            className={selectClass}
            defaultValue=""
          >
            <option value="">General</option>
            <option value="Change refill">Change refill</option>
            <option value="Courier">Courier</option>
            <option value="Tea & snacks">Tea &amp; snacks</option>
            <option value="Supplies">Supplies</option>
            <option value="Bank deposit">Bank deposit</option>
            <option value="Other">Other</option>
          </select>
        </Field>
        <Field label="Amount" htmlFor="cash-amount">
          <input
            id="cash-amount"
            name="amount"
            type="number"
            min="0.01"
            step="0.01"
            required
            inputMode="decimal"
            className={inputClass}
          />
        </Field>
        <Field label="Reason" htmlFor="cash-reason">
          <input
            id="cash-reason"
            name="reason"
            required
            minLength={3}
            maxLength={200}
            placeholder="e.g. change refill"
            className={inputClass}
          />
        </Field>
      </div>
      <FormError error={state.error} correlationId={state.correlationId} />
      <button type="submit" disabled={pending} className={primaryButtonClass}>
        {pending ? "Saving…" : "Save cash entry"}
      </button>
    </form>
  );
}

const DENOMINATIONS = [500, 200, 100, 50, 20, 10] as const;

export function CloseShiftForm({
  shiftId,
  expectedCash,
  locationCode,
  invoiceNo,
}: {
  shiftId: string;
  expectedCash: number;
  locationCode?: string;
  invoiceNo?: string | null;
}) {
  const [state, action, pending] = useActionState(
    closeShiftAction,
    initialState,
  );
  const [useDenoms, setUseDenoms] = useState(true);
  const [counts, setCounts] = useState<Record<number, number>>({});
  const [manualCash, setManualCash] = useState(expectedCash.toFixed(2));
  const [noteInput, setNoteInput] = useState("");

  const denomTotal = DENOMINATIONS.reduce(
    (sum, d) => sum + d * (counts[d] ?? 0),
    0,
  );
  const countedCash = useDenoms ? denomTotal : Number(manualCash) || 0;
  const variance = Math.round((countedCash - expectedCash) * 100) / 100;

  const denomSummary = DENOMINATIONS.filter((d) => (counts[d] ?? 0) > 0)
    .map((d) => `${d}x${counts[d]}`)
    .join(", ");
  const finalNotes =
    useDenoms && denomSummary
      ? noteInput.trim()
        ? `${noteInput.trim()} [Cash: ${denomSummary}]`.slice(0, 300)
        : `[Cash: ${denomSummary}]`.slice(0, 300)
      : noteInput.trim();

  return (
    <form action={action} className="space-y-4 px-4 py-4 sm:px-5">
      <input type="hidden" name="shiftId" value={shiftId} />
      <input type="hidden" name="countedCash" value={countedCash.toFixed(2)} />
      <input type="hidden" name="notes" value={finalNotes} />

      {locationCode || invoiceNo ? (
        <div className="border-border bg-surface-muted/50 text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-md border px-2.5 py-1.5 font-mono text-[11.5px]">
          {locationCode ? (
            <span className="text-foreground font-semibold">
              {locationCode}
            </span>
          ) : null}
          {locationCode && invoiceNo ? <span aria-hidden>·</span> : null}
          {invoiceNo ? <span>{invoiceNo}</span> : null}
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-2">
        <span className="text-[12.5px] font-medium">Counting mode</span>
        <div className="border-border bg-surface-muted inline-flex rounded-md border p-0.5 text-[11.5px] font-medium">
          <button
            type="button"
            onClick={() => setUseDenoms(true)}
            className={`rounded px-2.5 py-1 ${
              useDenoms
                ? "bg-surface text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Notes &amp; coins
          </button>
          <button
            type="button"
            onClick={() => setUseDenoms(false)}
            className={`rounded px-2.5 py-1 ${
              !useDenoms
                ? "bg-surface text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Total amount
          </button>
        </div>
      </div>

      {useDenoms ? (
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {DENOMINATIONS.map((denom) => {
              const qty = counts[denom] ?? 0;
              return (
                <div
                  key={denom}
                  className="border-border bg-muted/20 rounded-md border p-2"
                >
                  <div className="flex items-center justify-between gap-1 text-[11.5px]">
                    <span className="shrink-0 font-semibold">₹{denom}</span>
                    {qty > 0 ? (
                      <span className="text-muted-foreground min-w-0 truncate tabular-nums">
                        ₹{(denom * qty).toLocaleString("en-IN")}
                      </span>
                    ) : null}
                  </div>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    inputMode="numeric"
                    value={qty === 0 ? "" : qty}
                    placeholder="0"
                    aria-label={`Count of ₹${denom}`}
                    onChange={(e) => {
                      const val = Math.max(
                        0,
                        Math.trunc(Number(e.target.value) || 0),
                      );
                      setCounts((prev) => ({ ...prev, [denom]: val }));
                    }}
                    className={`${inputClass} mt-1 h-8 text-right text-[12.5px] tabular-nums`}
                  />
                </div>
              );
            })}
          </div>

          <div className="border-border bg-surface-muted/50 flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-[12.5px]">
            <span>
              Counted:{" "}
              <strong className="tabular-nums">
                ₹
                {countedCash.toLocaleString("en-IN", {
                  minimumFractionDigits: 2,
                })}
              </strong>
            </span>
            <span
              className={
                Math.abs(variance) < 0.01
                  ? "text-success font-medium"
                  : variance < 0
                    ? "text-danger font-medium"
                    : "text-warning font-medium"
              }
            >
              {Math.abs(variance) < 0.01
                ? "Exact match"
                : variance < 0
                  ? `Short by ₹${Math.abs(variance).toFixed(2)}`
                  : `Over by ₹${variance.toFixed(2)}`}
            </span>
          </div>
        </div>
      ) : (
        <Field label="Cash counted in drawer" htmlFor="counted-cash">
          <input
            id="counted-cash"
            type="number"
            min={0}
            step="0.01"
            required
            inputMode="decimal"
            value={manualCash}
            onChange={(e) => setManualCash(e.target.value)}
            className={inputClass}
          />
        </Field>
      )}

      <Field label="Notes (optional)" htmlFor="close-notes">
        <input
          id="close-notes"
          maxLength={220}
          value={noteInput}
          onChange={(e) => setNoteInput(e.target.value)}
          placeholder="Explain any variance"
          className={inputClass}
        />
      </Field>
      <FormError error={state.error} correlationId={state.correlationId} />
      <button
        type="submit"
        disabled={pending}
        className={`${primaryButtonClass} w-full`}
      >
        {pending ? "Closing…" : "Close shift"}
      </button>
    </form>
  );
}

export function PosSettingsForm({
  locationId,
  settings,
}: {
  locationId: string;
  settings: PosSettings | null;
}) {
  const [state, action, pending] = useActionState(
    savePosSettingsAction,
    initialState,
  );

  return (
    <form action={action} className="space-y-4 px-4 py-4 sm:px-5">
      <input type="hidden" name="locationId" value={locationId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Receipt header" htmlFor="receipt-header">
          <input
            id="receipt-header"
            name="receiptHeader"
            maxLength={120}
            defaultValue={settings?.receiptHeader ?? ""}
            placeholder="THE MAKEUP STORE"
            className={inputClass}
          />
        </Field>
        <Field label="GSTIN" htmlFor="receipt-gstin">
          <input
            id="receipt-gstin"
            name="gstin"
            maxLength={20}
            defaultValue={settings?.gstin ?? ""}
            className={inputClass}
          />
        </Field>
        <Field label="Phone" htmlFor="receipt-phone">
          <input
            id="receipt-phone"
            name="phone"
            maxLength={20}
            defaultValue={settings?.phone ?? ""}
            className={inputClass}
          />
        </Field>
        <Field label="Footer note" htmlFor="receipt-footer">
          <textarea
            id="receipt-footer"
            name="footerNote"
            maxLength={200}
            defaultValue={settings?.footerNote ?? ""}
            placeholder="Thank you for shopping"
            className={textareaClass}
          />
        </Field>
      </div>
      <FormError error={state.error} correlationId={state.correlationId} />
      <button type="submit" disabled={pending} className={primaryButtonClass}>
        {pending ? "Saving…" : "Save receipt settings"}
      </button>
    </form>
  );
}
