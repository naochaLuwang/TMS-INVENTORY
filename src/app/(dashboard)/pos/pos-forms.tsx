"use client";

import { useActionState } from "react";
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

export function CloseShiftForm({
  shiftId,
  expectedCash,
}: {
  shiftId: string;
  expectedCash: number;
}) {
  const [state, action, pending] = useActionState(
    closeShiftAction,
    initialState,
  );

  return (
    <form action={action} className="space-y-4 px-4 py-4 sm:px-5">
      <input type="hidden" name="shiftId" value={shiftId} />
      <Field label="Cash counted in drawer" htmlFor="counted-cash">
        <input
          id="counted-cash"
          name="countedCash"
          type="number"
          min={0}
          step="0.01"
          required
          inputMode="decimal"
          defaultValue={expectedCash.toFixed(2)}
          className={inputClass}
        />
      </Field>
      <Field label="Notes (optional)" htmlFor="close-notes">
        <input
          id="close-notes"
          name="notes"
          maxLength={300}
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
