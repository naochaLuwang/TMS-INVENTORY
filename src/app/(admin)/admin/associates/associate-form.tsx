"use client";

import { useActionState } from "react";
import Link from "next/link";
import {
  createSalesAssociateAction,
  updateSalesAssociateAction,
  type FormState,
} from "@/modules/pos/actions";
import {
  Field,
  FormError,
  inputClass,
  primaryButtonClass,
  secondaryLinkClass,
  selectClass,
} from "@/components/shared/form";

const initialState: FormState = {};

export function SalesAssociateForm({
  locations,
  associate,
}: {
  locations: { id: string; code: string; name: string }[];
  associate?: {
    id: string;
    name: string;
    locationId: string;
    isActive: boolean;
    badgeCode?: string | null;
    hasPin?: boolean;
    monthlyTarget?: number;
    commissionRatePct?: number;
    bonusRatePct?: number;
  };
}) {
  const isEdit = Boolean(associate);
  const [state, action, pending] = useActionState(
    isEdit ? updateSalesAssociateAction : createSalesAssociateAction,
    initialState,
  );

  return (
    <form action={action} className="space-y-4">
      {associate ? (
        <input type="hidden" name="associateId" value={associate.id} />
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Location" htmlFor="assoc-location">
          <select
            id="assoc-location"
            name="locationId"
            required
            defaultValue={associate?.locationId ?? locations[0]?.id}
            className={selectClass}
          >
            {locations.map((location) => (
              <option key={location.id} value={location.id}>
                {location.code} · {location.name}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Associate name" htmlFor="assoc-name">
          <input
            id="assoc-name"
            name="name"
            required
            maxLength={80}
            defaultValue={associate?.name ?? ""}
            placeholder="e.g. Priya Sharma"
            className={inputClass}
          />
        </Field>

        <Field
          label={
            isEdit ? "New 4-digit Quick PIN (optional)" : "4-digit Quick PIN"
          }
          htmlFor="assoc-pin"
          hint={
            isEdit
              ? associate?.hasPin
                ? "PIN is set. Enter 4 digits to replace it, or leave blank to keep."
                : "Optional 4-digit PIN for fast staff switching at POS."
              : "Optional 4-digit PIN for fast staff switching at the counter."
          }
        >
          <input
            id="assoc-pin"
            name="pin"
            type="password"
            inputMode="numeric"
            pattern="\d{4}"
            maxLength={4}
            autoComplete="off"
            placeholder="e.g. 1234"
            className={inputClass}
          />
        </Field>

        <Field
          label="Badge barcode"
          htmlFor="assoc-badge"
          hint="Leave blank to auto-generate (EMP-XXXXXX). Scan at POS to select this associate."
        >
          <input
            id="assoc-badge"
            name="badgeCode"
            maxLength={32}
            defaultValue={associate?.badgeCode ?? ""}
            placeholder="Auto-generated if blank"
            className={inputClass}
          />
        </Field>

        <Field
          label="Monthly sales target (₹)"
          htmlFor="assoc-target"
          hint="Net sales target for the month (0 = no target)."
        >
          <input
            id="assoc-target"
            name="monthlyTarget"
            type="number"
            min="0"
            step="100"
            defaultValue={associate?.monthlyTarget ?? 0}
            className={inputClass}
          />
        </Field>

        <Field
          label="Base commission (%)"
          htmlFor="assoc-rate"
          hint="Earned on net sales (after discounts & returns)."
        >
          <input
            id="assoc-rate"
            name="commissionRatePct"
            type="number"
            min="0"
            max="100"
            step="0.1"
            defaultValue={associate?.commissionRatePct ?? 0}
            className={inputClass}
          />
        </Field>

        <Field
          label="Target-hit bonus (%)"
          htmlFor="assoc-bonus"
          hint="Extra % on net sales when monthly target is reached."
        >
          <input
            id="assoc-bonus"
            name="bonusRatePct"
            type="number"
            min="0"
            max="100"
            step="0.1"
            defaultValue={associate?.bonusRatePct ?? 0}
            className={inputClass}
          />
        </Field>
      </div>

      {isEdit ? (
        <div className="space-y-2">
          <label className="flex items-center gap-2 text-[13px]">
            <input
              type="checkbox"
              name="isActive"
              defaultChecked={associate?.isActive ?? true}
              className="border-border accent-accent size-4 rounded"
            />
            <span>Active (visible at POS checkout)</span>
          </label>
          {associate?.hasPin ? (
            <label className="flex items-center gap-2 text-[13px]">
              <input
                type="checkbox"
                name="clearPin"
                className="border-border accent-accent size-4 rounded"
              />
              <span>Clear Quick PIN</span>
            </label>
          ) : null}
        </div>
      ) : null}

      <FormError error={state.error} correlationId={state.correlationId} />

      <div className="flex items-center gap-2">
        <button type="submit" disabled={pending} className={primaryButtonClass}>
          {pending ? "Saving…" : isEdit ? "Save changes" : "Create associate"}
        </button>
        <Link href="/admin/associates" className={secondaryLinkClass}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
